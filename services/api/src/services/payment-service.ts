import { createHash } from "node:crypto";

import { pool, withTransaction } from "../config/db";
import { paymentConfig } from "../config/payment";
import { AuthUser } from "../middleware/auth";
import { getPaymentProvider } from "../providers";
import { AppError } from "../utils/errors";
import { audit } from "../utils/audit";


export interface PaymentInput {
  walletId: string;
  amountMinor: number;
  idempotencyKey: string;
}


export function publicPayment(row: any) {
  return {
    id: row.id,

    walletId: row.wallet_id,

    amountMinor: Number(row.amount_minor),

    currency: row.currency,

    provider: row.provider,

    providerReference: row.provider_reference,

    status: row.status,

    expiresAt: row.expires_at,

    createdAt: row.created_at,

    updatedAt: row.updated_at,
  };
}


export async function createPaymentIntent(
  actor: AuthUser,
  input: PaymentInput
) {

  if (actor.role !== "customer") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Customer account required"
    );
  }

  if (
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor <= 0 ||
    input.amountMinor >
      paymentConfig.PAYMENT_MAX_AMOUNT_MINOR
  ) {
    throw new AppError(
      400,
      "INVALID_AMOUNT",
      "Invalid payment amount"
    );
  }

  const hash = createHash("sha256")
    .update(JSON.stringify([
      input.walletId,
      input.amountMinor,
    ]))
    .digest("hex");


  const reserved = await withTransaction(
    async client => {

      const lockKey = JSON.stringify([
        "payment-intent",
        actor.tenantId,
        actor.id,
        input.idempotencyKey,
      ]);

      await client.query(
        `SELECT pg_advisory_xact_lock(
          hashtextextended($1, 0)
        )`,
        [lockKey]
      );

      const existing = await client.query(`
        SELECT *
        FROM payment_intents
        WHERE tenant_id = $1
          AND user_id = $2
          AND idempotency_key = $3
      `, [
        actor.tenantId,
        actor.id,
        input.idempotencyKey,
      ]);

      if (existing.rowCount) {
        const row = existing.rows[0];

        if (row.request_hash !== hash) {
          throw new AppError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Payment key already used"
          );
        }

        return {
          row,
          replayed: true,
        };
      }

      const wallets = await client.query(`
        SELECT *
        FROM wallets
        WHERE id = $1
          AND tenant_id = $2
          AND user_id = $3
          AND kind = 'customer'
        FOR UPDATE
      `, [
        input.walletId,
        actor.tenantId,
        actor.id,
      ]);

      const wallet = wallets.rows[0];

      if (!wallet) {
        throw new AppError(
          404,
          "WALLET_NOT_FOUND",
          "Wallet not found"
        );
      }

      if (wallet.status !== "active") {
        throw new AppError(
          409,
          "WALLET_INACTIVE",
          "Wallet must be active"
        );
      }

      const result = await client.query(`
        INSERT INTO payment_intents (
          tenant_id,
          user_id,
          wallet_id,
          amount_minor,
          currency,
          provider,
          status,
          idempotency_key,
          request_hash,
          expires_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          'creating', $7, $8,
          NOW() + (
            $9::integer * INTERVAL '1 minute'
          )
        )
        RETURNING *
      `, [
        actor.tenantId,
        actor.id,
        input.walletId,
        input.amountMinor,
        wallet.currency,
        paymentConfig.PAYMENT_PROVIDER,
        input.idempotencyKey,
        hash,
        paymentConfig.PAYMENT_INTENT_TTL_MINUTES,
      ]);

      const row = result.rows[0];

      await audit(client, {
        tenantId: actor.tenantId,
        actorId: actor.id,
        action: "PAYMENT_INTENT_CREATED",
        resourceType: "payment_intent",
        resourceId: row.id,
        metadata: {
          amountMinor: input.amountMinor,
          currency: wallet.currency,
        },
      });

      return {
        row,
        replayed: false,
      };
    }
  );


  if (
    !["creating", "pending"]
      .includes(reserved.row.status)
  ) {
    return {
      payment: publicPayment(reserved.row),
      clientSecret: null,
      replayed: reserved.replayed,
    };
  }

  if (
    reserved.row.expires_at &&
    new Date(reserved.row.expires_at).getTime()
      <= Date.now()
  ) {
    throw new AppError(
      409,
      "PAYMENT_EXPIRED",
      "Payment intent has expired"
    );
  }


  let providerPayment;

  try {
    const provider = getPaymentProvider(
      reserved.row.provider
    );

    providerPayment = await provider.createPayment({
      paymentIntentId: reserved.row.id,

      amountMinor:
        Number(reserved.row.amount_minor),

      currency: reserved.row.currency,
    });

  } catch {
    // Preserve the reservation so that the same
    // idempotency key can safely resume creation.

    throw new AppError(
      503,
      "PAYMENT_PROVIDER_UNAVAILABLE",
      "Payment provider temporarily unavailable"
    );
  }


  const finalized = await withTransaction(
    async client => {

      const locked = await client.query(`
        SELECT *
        FROM payment_intents
        WHERE id = $1
        FOR UPDATE
      `, [reserved.row.id]);

      const current = locked.rows[0];

      if (
        current.provider_reference &&
        current.provider_reference !==
          providerPayment.providerReference
      ) {
        throw new AppError(
          409,
          "PROVIDER_REFERENCE_CONFLICT",
          "Payment provider reference conflict"
        );
      }

      if (current.status !== "creating") {
        return current;
      }

      const updated = await client.query(`
        UPDATE payment_intents
        SET provider_reference = $2,
            status = 'pending',
            updated_at = NOW()
        WHERE id = $1
        RETURNING *
      `, [
        current.id,
        providerPayment.providerReference,
      ]);

      await audit(client, {
        tenantId: actor.tenantId,
        actorId: actor.id,
        action: "PAYMENT_PROVIDER_CREATED",
        resourceType: "payment_intent",
        resourceId: current.id,
        metadata: {
          provider: providerPayment.provider,
        },
      });

      return updated.rows[0];
    }
  );


  return {
    payment: publicPayment(finalized),

    clientSecret:
      finalized.status === "pending"
        ? providerPayment.clientSecret
        : null,

    replayed: reserved.replayed,
  };
}


export async function getPaymentIntent(
  actor: AuthUser,
  paymentId: string
) {

  const result = await pool.query(`
    SELECT *
    FROM payment_intents
    WHERE id = $1
      AND tenant_id = $2
      AND user_id = $3
  `, [
    paymentId,
    actor.tenantId,
    actor.id,
  ]);

  if (!result.rowCount) {
    throw new AppError(
      404,
      "PAYMENT_NOT_FOUND",
      "Payment intent not found"
    );
  }

  return publicPayment(result.rows[0]);
}


export async function listPaymentIntents(
  actor: AuthUser,
  limit: number,
  offset: number
) {

  const result = await pool.query(`
    SELECT *
    FROM payment_intents
    WHERE tenant_id = $1
      AND user_id = $2
    ORDER BY created_at DESC, id DESC
    LIMIT $3 OFFSET $4
  `, [
    actor.tenantId,
    actor.id,
    limit,
    offset,
  ]);

  return result.rows.map(publicPayment);
}
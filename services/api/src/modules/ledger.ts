import { createHash } from "node:crypto";
import { PoolClient } from "pg";

import { withTransaction } from "../config/db";
import { AppError } from "../utils/errors";
import { audit } from "../utils/audit";
import { AuthUser } from "../middleware/auth";

export interface TransferInput {
  sourceWalletId: string;
  destinationWalletId: string;
  amountMinor: number;
  idempotencyKey: string;
}

type TransactionType =
  "transfer" | "funding" | "refund" | "reversal";

interface PostingInput extends TransferInput {
  type: TransactionType;
  originalTransactionId?: string;
}

function requestHash(input: PostingInput) {
  return createHash("sha256").update(JSON.stringify([
    input.sourceWalletId,
    input.destinationWalletId,
    input.amountMinor,
    input.type,
    input.originalTransactionId ?? null
  ])).digest("hex");
}

export async function postTransaction(
  client: PoolClient,
  actor: AuthUser,
  input: PostingInput
) {
  if (
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor <= 0
  ) {
    throw new AppError(
      400, "INVALID_AMOUNT", "Amount must be positive minor units"
    );
  }

  if (input.sourceWalletId === input.destinationWalletId) {
    throw new AppError(
      400, "SAME_WALLET", "Source and destination must differ"
    );
  }

  const hash = requestHash(input);

  const lockKey = JSON.stringify([
    actor.tenantId, actor.id, input.idempotencyKey
  ]);

  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
    [lockKey]
  );

  const existing = await client.query(`
    SELECT * FROM transactions
    WHERE tenant_id = $1
      AND actor_id = $2
      AND idempotency_key = $3
  `, [
    actor.tenantId,
    actor.id,
    input.idempotencyKey
  ]);

  if (existing.rowCount) {
    if (existing.rows[0].request_hash !== hash) {
      throw new AppError(
        409,
        "IDEMPOTENCY_CONFLICT",
        "Idempotency key already used with different input"
      );
    }

    return {
      transaction: existing.rows[0],
      replayed: true
    };
  }

  // Consistent lock order reduces transfer deadlock risk.
  const wallets = await client.query(`
    SELECT * FROM wallets
    WHERE tenant_id = $1
      AND id = ANY($2::uuid[])
    ORDER BY id
    FOR UPDATE
  `, [
    actor.tenantId,
    [input.sourceWalletId, input.destinationWalletId]
  ]);

  const source = wallets.rows.find(
    row => row.id === input.sourceWalletId
  );

  const destination = wallets.rows.find(
    row => row.id === input.destinationWalletId
  );

  if (!source || !destination) {
    throw new AppError(
      404, "WALLET_NOT_FOUND", "Wallet not found"
    );
  }

  if (input.type === "transfer") {
    if (
      source.user_id !== actor.id ||
      source.kind !== "customer" ||
      destination.kind !== "customer"
    ) {
      throw new AppError(
        403, "FORBIDDEN", "Transfer not permitted"
      );
    }

    const beneficiary = await client.query(`
      SELECT id FROM beneficiaries
      WHERE owner_id = $1
        AND wallet_id = $2
        AND tenant_id = $3
    `, [actor.id, destination.id, actor.tenantId]);

    if (
      destination.user_id !== actor.id &&
      !beneficiary.rowCount
    ) {
      throw new AppError(
        400, "BENEFICIARY_REQUIRED", "Add beneficiary first"
      );
    }
  } else if (
    !["finance_admin", "platform_admin"].includes(actor.role)
  ) {
    throw new AppError(
      403, "FORBIDDEN", "Financial administrator required"
    );
  }

  if (
    source.status !== "active" ||
    destination.status !== "active"
  ) {
    throw new AppError(
      409, "WALLET_INACTIVE", "Both wallets must be active"
    );
  }

  if (source.currency !== destination.currency) {
    throw new AppError(
      400, "CURRENCY_MISMATCH", "Wallet currencies must match"
    );
  }

  const holds = await client.query(`
    SELECT COALESCE(SUM(amount_minor), 0) AS total
    FROM holds
    WHERE wallet_id = $1 AND status = 'active'
  `, [source.id]);

  const amount = BigInt(input.amountMinor);

  const available =
    BigInt(source.balance_minor) -
    BigInt(holds.rows[0].total);

  if (source.kind !== "system" && available < amount) {
    throw new AppError(
      409, "INSUFFICIENT_FUNDS", "Insufficient available balance"
    );
  }

  const result = await client.query(`
    INSERT INTO transactions (
      tenant_id, actor_id, source_wallet_id,
      destination_wallet_id, amount_minor,
      currency, type, status, idempotency_key,
      request_hash, original_transaction_id
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, 'completed', $8, $9, $10
    )
    RETURNING *
  `, [
    actor.tenantId,
    actor.id,
    source.id,
    destination.id,
    input.amountMinor,
    source.currency,
    input.type,
    input.idempotencyKey,
    hash,
    input.originalTransactionId ?? null
  ]);

  const transaction = result.rows[0];

  await client.query(`
    UPDATE wallets
    SET balance_minor = balance_minor - $1
    WHERE id = $2
  `, [input.amountMinor, source.id]);

  await client.query(`
    UPDATE wallets
    SET balance_minor = balance_minor + $1
    WHERE id = $2
  `, [input.amountMinor, destination.id]);

  await client.query(`
    INSERT INTO ledger_entries (
      transaction_id, wallet_id, direction,
      amount_minor, currency
    )
    VALUES
      ($1, $2, 'debit', $4, $5),
      ($1, $3, 'credit', $4, $5)
  `, [
    transaction.id,
    source.id,
    destination.id,
    input.amountMinor,
    source.currency
  ]);

  await audit(client, {
    tenantId: actor.tenantId,
    actorId: actor.id,
    action: input.type.toUpperCase() + "_COMPLETED",
    resourceType: "transaction",
    resourceId: transaction.id,
    metadata: {
      amountMinor: input.amountMinor,
      currency: source.currency
    }
  });

  return { transaction, replayed: false };
}

export function transfer(
  actor: AuthUser,
  input: TransferInput
) {
  return withTransaction(client =>
    postTransaction(client, actor, {
      ...input,
      type: "transfer"
    })
  );
}

export function reverseTransaction(
  actor: AuthUser,
  transactionId: string,
  idempotencyKey: string,
  type: "reversal" | "refund" = "reversal"
) {
  return withTransaction(async client => {
    if (
      !["finance_admin", "platform_admin"].includes(actor.role)
    ) {
      throw new AppError(
        403, "FORBIDDEN", "Financial administrator required"
      );
    }

    const result = await client.query(`
      SELECT * FROM transactions
      WHERE id = $1 AND tenant_id = $2
      FOR UPDATE
    `, [transactionId, actor.tenantId]);

    const original = result.rows[0];

    if (!original) {
      throw new AppError(
        404, "TRANSACTION_NOT_FOUND", "Transaction not found"
      );
    }

    if (
      !["transfer", "funding"].includes(original.type) ||
      !["completed", "reversed"].includes(original.status)
    ) {
      throw new AppError(
        409, "INVALID_REVERSAL", "Transaction cannot be reversed"
      );
    }

    const previous = await client.query(`
      SELECT * FROM transactions
      WHERE original_transaction_id = $1
        AND type IN ('reversal', 'refund')
    `, [original.id]);

    if (
      previous.rowCount &&
      (
        previous.rows[0].actor_id !== actor.id ||
        previous.rows[0].idempotency_key !== idempotencyKey ||
        previous.rows[0].type !== type
      )
    ) {
      throw new AppError(
        409, "ALREADY_REVERSED", "Transaction already reversed"
      );
    }

    const posting = await postTransaction(client, actor, {
      sourceWalletId: original.destination_wallet_id,
      destinationWalletId: original.source_wallet_id,
      amountMinor: Number(original.amount_minor),
      idempotencyKey,
      originalTransactionId: original.id,
      type
    });

    await client.query(`
      UPDATE transactions SET status = 'reversed'
      WHERE id = $1
    `, [original.id]);

    return posting;
  });
}
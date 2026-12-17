import { withTransaction } from "../config/db";

import {
  paymentEventSchema,
} from "../providers/payment-provider";

import { postTransaction } from "../modules/ledger";

import { AppError } from "../utils/errors";
import { audit } from "../utils/audit";

import {
  enqueuePaymentNotification,
} from "./notification-service";


export async function processPaymentEvent(
  providerEventId: string
) {

  return withTransaction(async client => {

    const stored = await client.query(`
      SELECT *
      FROM provider_events
      WHERE id = $1
      FOR UPDATE
    `, [providerEventId]);

    const record = stored.rows[0];

    if (!record) {
      throw new AppError(
        404,
        "EVENT_NOT_FOUND",
        "Provider event not found"
      );
    }

    if (
      ["processed", "ignored", "review_required"]
        .includes(record.status)
    ) {
      return {
        status: record.status,
        replayed: true,
      };
    }

    const event = paymentEventSchema.parse(
      record.payload
    );

    const result = await client.query(`
      SELECT *
      FROM payment_intents
      WHERE id = $1
      FOR UPDATE
    `, [record.payment_intent_id]);

    const payment = result.rows[0];

    if (!payment) {
      throw new Error(
        "Missing payment intent"
      );
    }

    if (!payment.provider_reference) {
      throw new AppError(
        503,
        "PAYMENT_NOT_READY",
        "Provider reference not finalized"
      );
    }

    const expected = Number(
      payment.amount_minor
    );

    const actorResult = await client.query(`
      SELECT id, tenant_id, role
      FROM users
      WHERE tenant_id = $1
        AND active = TRUE
        AND role IN (
          'finance_admin',
          'platform_admin'
        )
      ORDER BY
        CASE WHEN role = 'finance_admin'
          THEN 0 ELSE 1 END,
        id
      LIMIT 1
    `, [payment.tenant_id]);

    const authority = actorResult.rows[0];

    if (!authority) {
      throw new AppError(
        503,
        "SETTLEMENT_AUTHORITY_UNAVAILABLE",
        "Settlement authority unavailable"
      );
    }

    const actor = {
      id: authority.id,
      tenantId: authority.tenant_id,
      role: authority.role,
      sessionId: "payment-settlement-worker",
    };


    async function finish(
      status: string,
      reason: string | null = null
    ) {
      await client.query(`
        UPDATE provider_events
        SET status = $2,
            processed_at = NOW(),
            attempts = attempts + 1,
            last_error = $3
        WHERE id = $1
      `, [
        providerEventId,
        status,
        reason,
      ]);

      if (status === "review_required") {

  await enqueuePaymentNotification(
    client,
    payment.id,
    "review_required"
  );

} else if (status === "processed") {

  await enqueuePaymentNotification(
    client,
    payment.id,
    event.eventType === "payment.succeeded"
      ? "succeeded"
      : "failed"
  );
}

      return {
        status,
        replayed: false,
        reason,
      };
    }


    async function recordReview(
      reason: string
    ) {
      await client.query(`
        INSERT INTO settlements (
          payment_intent_id,
          expected_minor,
          received_minor,
          status,
          reconciliation_status,
          failure_reason
        )
        VALUES (
          $1, $2, $3,
          'failed', 'mismatch', $4
        )
        ON CONFLICT (payment_intent_id)
        DO NOTHING
      `, [
        payment.id,
        expected,
        event.amountMinor,
        reason,
      ]);

      await audit(client, {
        tenantId: payment.tenant_id,
        actorId: actor.id,
        action: "PAYMENT_REVIEW_REQUIRED",
        resourceType: "payment_intent",
        resourceId: payment.id,
        metadata: {
          providerEventId,
          reason,
          expectedMinor: expected,
          receivedMinor: event.amountMinor,
          initiatedBy: "settlement-worker",
        },
      });

      return finish(
        "review_required",
        reason
      );
    }


    if (
      event.paymentIntentId !== payment.id ||
      event.provider !== payment.provider ||
      event.providerReference !==
        payment.provider_reference
    ) {
      return recordReview(
        "PROVIDER_REFERENCE_MISMATCH"
      );
    }

    if (
      event.currency !== payment.currency ||
      event.amountMinor !== expected
    ) {
      return recordReview(
        "AMOUNT_OR_CURRENCY_MISMATCH"
      );
    }

    // Never allow later events to downgrade a
    // successfully settled payment.

    if (payment.status === "succeeded") {
      return finish("ignored");
    }

    if (event.eventType === "payment.failed") {

      await client.query(`
        UPDATE payment_intents
        SET status = 'failed',
            failure_reason = 'PROVIDER_FAILURE',
            updated_at = NOW()
        WHERE id = $1
          AND status IN (
            'pending',
            'processing',
            'failed'
          )
      `, [payment.id]);

      await audit(client, {
        tenantId: payment.tenant_id,
        actorId: actor.id,
        action: "PAYMENT_PROVIDER_FAILED",
        resourceType: "payment_intent",
        resourceId: payment.id,
        metadata: {
          providerEventId,
          initiatedBy: "settlement-worker",
        },
      });

      return finish("processed");
    }

    // Late or cancelled successful payments require
    // reconciliation rather than silent crediting.

    if (
      ["expired", "cancelled"]
        .includes(payment.status) ||
      (
        payment.expires_at &&
        new Date(event.occurredAt).getTime() >
          new Date(payment.expires_at).getTime()
      )
    ) {
      return recordReview(
        "LATE_OR_CANCELLED_PAYMENT"
      );
    }

    if (
      !["pending", "processing", "failed"]
        .includes(payment.status)
    ) {
      throw new AppError(
        503,
        "PAYMENT_NOT_READY",
        "Payment not ready for settlement"
      );
    }

    const previousSettlement =
      await client.query(`
        SELECT *
        FROM settlements
        WHERE payment_intent_id = $1
      `, [payment.id]);

    if (previousSettlement.rowCount) {
      return recordReview(
        "EXISTING_SETTLEMENT_REQUIRES_REVIEW"
      );
    }

    const walletResult = await client.query(`
      SELECT id, status, currency
      FROM wallets
      WHERE id = $1
        AND tenant_id = $2
        AND user_id = $3
        AND kind = 'customer'
    `, [
      payment.wallet_id,
      payment.tenant_id,
      payment.user_id,
    ]);

    const wallet = walletResult.rows[0];

    if (
      !wallet ||
      wallet.status !== "active" ||
      wallet.currency !== payment.currency
    ) {
      return recordReview(
        "DESTINATION_WALLET_UNAVAILABLE"
      );
    }

    // Serialize treasury creation per tenant/currency.

    await client.query(`
      SELECT pg_advisory_xact_lock(
        hashtextextended($1, 0)
      )
    `, [
      `payment-treasury-${payment.tenant_id}-${payment.currency}`,
    ]);

    await client.query(`
      INSERT INTO wallets (
        tenant_id,
        user_id,
        name,
        currency,
        balance_minor,
        kind
      )
      VALUES (
        $1,
        NULL,
        'Payment Settlement Treasury',
        $2,
        0,
        'system'
      )
      ON CONFLICT DO NOTHING
    `, [
      payment.tenant_id,
      payment.currency,
    ]);

    const treasuryResult = await client.query(`
      SELECT id
      FROM wallets
      WHERE tenant_id = $1
        AND currency = $2
        AND kind = 'system'
        AND name = 'Payment Settlement Treasury'
    `, [
      payment.tenant_id,
      payment.currency,
    ]);

    const treasury = treasuryResult.rows[0];

    if (!treasury) {
      throw new Error(
        "Settlement treasury unavailable"
      );
    }

    const posted = await postTransaction(
      client,
      actor,
      {
        sourceWalletId: treasury.id,

        destinationWalletId:
          payment.wallet_id,

        amountMinor: expected,

        idempotencyKey:
          `payment-settlement-${payment.id}`,

        type: "funding",
      }
    );

    await client.query(`
      INSERT INTO settlements (
        payment_intent_id,
        transaction_id,
        expected_minor,
        received_minor,
        status,
        reconciliation_status
      )
      VALUES (
        $1, $2, $3, $4,
        'completed', 'matched'
      )
    `, [
      payment.id,
      posted.transaction.id,
      expected,
      event.amountMinor,
    ]);

    await client.query(`
      UPDATE payment_intents
      SET status = 'succeeded',
          failure_reason = NULL,
          updated_at = NOW()
      WHERE id = $1
    `, [payment.id]);

    await audit(client, {
      tenantId: payment.tenant_id,
      actorId: actor.id,
      action: "PAYMENT_SETTLED",
      resourceType: "payment_intent",
      resourceId: payment.id,
      metadata: {
        providerEventId,
        transactionId: posted.transaction.id,
        amountMinor: expected,
        initiatedBy: "settlement-worker",
      },
    });

    return finish("processed");
  });
}
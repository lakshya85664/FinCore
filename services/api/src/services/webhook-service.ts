import { createHash } from "node:crypto";

import { withTransaction } from "../config/db";
import { PaymentEvent } from "../providers/payment-provider";
import { AppError } from "../utils/errors";


export async function persistPaymentEvent(
  event: PaymentEvent
) {
  const payloadHash = createHash("sha256")
    .update(JSON.stringify(event))
    .digest("hex");

  return withTransaction(async client => {

    const lockKey = JSON.stringify([
      "provider-event",
      event.provider,
      event.eventId,
    ]);

    await client.query(`
      SELECT pg_advisory_xact_lock(
        hashtextextended($1, 0)
      )
    `, [lockKey]);

    const existing = await client.query(`
      SELECT *
      FROM provider_events
      WHERE provider = $1
        AND event_id = $2
    `, [
      event.provider,
      event.eventId,
    ]);

    if (existing.rowCount) {
      const row = existing.rows[0];

      if (row.payload_hash !== payloadHash) {
        throw new AppError(
          409,
          "EVENT_PAYLOAD_CONFLICT",
          "Event identifier reused with different payload"
        );
      }

      return {
        eventId: row.id,
        duplicate: true,
        status: row.status,
      };
    }

    const payment = await client.query(`
      SELECT id, provider, provider_reference
      FROM payment_intents
      WHERE id = $1
    `, [event.paymentIntentId]);

    const intent = payment.rows[0];

    if (!intent) {
      throw new AppError(
        404,
        "PAYMENT_NOT_FOUND",
        "Payment intent not found"
      );
    }

    if (intent.provider !== event.provider) {
      throw new AppError(
        409,
        "PROVIDER_MISMATCH",
        "Payment provider mismatch"
      );
    }

    if (
      intent.provider_reference &&
      intent.provider_reference !==
        event.providerReference
    ) {
      throw new AppError(
        409,
        "REFERENCE_MISMATCH",
        "Payment reference mismatch"
      );
    }

    const inserted = await client.query(`
      INSERT INTO provider_events (
        provider,
        event_id,
        event_type,
        payload,
        payload_hash,
        payment_intent_id,
        status
      )
      VALUES (
        $1, $2, $3, $4::jsonb,
        $5, $6, 'received'
      )
      RETURNING id, status
    `, [
      event.provider,
      event.eventId,
      event.eventType,
      JSON.stringify(event),
      payloadHash,
      event.paymentIntentId,
    ]);

    const row = inserted.rows[0];

    await client.query(`
      INSERT INTO payment_outbox (
        topic,
        aggregate_id,
        payload,
        deduplication_key
      )
      VALUES (
        'payment.settlement',
        $1,
        $2::jsonb,
        $3
      )
      ON CONFLICT (deduplication_key)
      DO NOTHING
    `, [
      row.id,
      JSON.stringify({
        providerEventId: row.id,
      }),
      `settlement-${row.id}`,
    ]);

    return {
      eventId: row.id,
      duplicate: false,
      status: row.status,
    };
  });
}
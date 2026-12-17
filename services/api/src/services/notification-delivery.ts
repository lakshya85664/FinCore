import { pool, withTransaction } from "../config/db";

import {
  notificationConfig as config,
} from "../config/notification";

import {
  sendNotification,
  notificationMessageSchema,
} from "../providers/notification-provider";


export async function deliverNotification(
  notificationId: string
) {

  const claimed = await withTransaction(
    async client => {

      const result = await client.query(`
        UPDATE notification_events
        SET status = 'processing',
            attempts = attempts + 1,
            updated_at = NOW()
        WHERE id = $1
          AND status = 'pending'
          AND next_attempt_at <= NOW()
          AND attempts < $2
        RETURNING *
      `, [
        notificationId,
        config.NOTIFICATION_MAX_ATTEMPTS,
      ]);

      return result.rows[0];
    }
  );

  if (!claimed) {

    return {
      status: "skipped",
    };
  }

  try {

    const message = notificationMessageSchema.parse({

      channel: claimed.channel,

      recipient: claimed.recipient,

      subject: claimed.payload.subject,

      text: claimed.payload.text,

      idempotencyKey: claimed.idempotency_key,
    });

    const delivered =
      await sendNotification(message);

    await pool.query(`
      UPDATE notification_events
      SET status = 'sent',
          provider_reference = $2,
          sent_at = NOW(),
          updated_at = NOW(),
          last_error = NULL
      WHERE id = $1
        AND status = 'processing'
    `, [
      notificationId,
      delivered.reference,
    ]);

    return {
      status: "sent",
      simulated: delivered.simulated,
    };

  } catch {

    const exhausted =
      claimed.attempts >=
      config.NOTIFICATION_MAX_ATTEMPTS;

    const delay =
      config.NOTIFICATION_BACKOFF_MS *
      Math.pow(2, claimed.attempts - 1);

    await pool.query(`
      UPDATE notification_events
      SET status = $2,
          last_error = 'NOTIFICATION_DELIVERY_FAILED',
          updated_at = NOW(),
          next_attempt_at =
            NOW() + ($3 * INTERVAL '1 millisecond')
      WHERE id = $1
        AND status = 'processing'
    `, [
      notificationId,
      exhausted ? "failed" : "pending",
      delay,
    ]);

    return {
      status: exhausted
        ? "failed"
        : "retry_pending",
    };
  }
}
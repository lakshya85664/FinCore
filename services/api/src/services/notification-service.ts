import type { PoolClient } from "pg";

import {
  notificationConfig as config,
} from "../config/notification";


export type PaymentNotificationOutcome =
  | "succeeded"
  | "failed"
  | "review_required";


export async function enqueuePaymentNotification(

  client: PoolClient,

  paymentIntentId: string,

  outcome: PaymentNotificationOutcome

) {

  if (!config.NOTIFICATION_ENABLED) {
    return 0;
  }

  const result = await client.query(`
    SELECT
      p.id,
      p.tenant_id,
      p.user_id,
      p.amount_minor,
      p.currency,
      u.email,
      nc.phone_number,
      nc.sms_enabled
    FROM payment_intents p
    JOIN users u
      ON u.id = p.user_id
      AND u.tenant_id = p.tenant_id
    LEFT JOIN notification_contacts nc
      ON nc.user_id = u.id
    WHERE p.id = $1
      AND u.active = TRUE
  `, [paymentIntentId]);

  const payment = result.rows[0];

  if (!payment) {
    return 0;
  }

  const amount = (
    Number(payment.amount_minor) / 100
  ).toFixed(2);

  const messages = {

    succeeded: {
      subject: "Payment completed",
      text:
        `Your simulated payment of ${payment.currency} ${amount} was completed.`,
    },

    failed: {
      subject: "Payment unsuccessful",
      text:
        "Your simulated payment was unsuccessful. Check your payment history.",
    },

    review_required: {
      subject: "Payment under review",
      text:
        "Your simulated payment requires reconciliation. Please check its status later.",
    },
  };

  const message = messages[outcome];

  const recipients: Array<{
    channel: "email" | "sms";
    recipient: string;
  }> = [];

  if (config.NOTIFICATION_EMAIL_ENABLED) {

    recipients.push({
      channel: "email",
      recipient: payment.email,
    });
  }

  if (
    config.NOTIFICATION_SMS_ENABLED &&
    payment.sms_enabled &&
    payment.phone_number
  ) {

    recipients.push({
      channel: "sms",
      recipient: payment.phone_number,
    });
  }

  let inserted = 0;

  for (const target of recipients) {

    const key =
      `payment-${payment.id}-${outcome}-${target.channel}`;

    const created = await client.query(`
      INSERT INTO notification_events (
        tenant_id,
        user_id,
        payment_intent_id,
        channel,
        event_type,
        recipient,
        payload,
        idempotency_key,
        status
      )
      VALUES (
        $1, $2, $3, $4, $5,
        $6, $7::jsonb, $8, 'pending'
      )
      ON CONFLICT (idempotency_key)
      DO NOTHING
    `, [
      payment.tenant_id,
      payment.user_id,
      payment.id,
      target.channel,
      `payment.${outcome}`,
      target.recipient,
      JSON.stringify(message),
      key,
    ]);

    inserted += created.rowCount ?? 0;
  }

  return inserted;
}
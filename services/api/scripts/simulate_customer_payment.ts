
import assert from "node:assert/strict";

import { createHash } from "node:crypto";

import { z } from "zod";

import { pool } from "../src/config/db";
import { env } from "../src/config/env";
import { paymentConfig } from "../src/config/payment";

import {
  signMockWebhook,
} from "../src/providers/mock-payment";

async function main() {
  assert.equal(
    env.APP_ENV,
    "development",
    "Development environment required"
  );

  assert.equal(
    paymentConfig.PAYMENT_PROVIDER,
    "mock",
    "Mock payment provider required"
  );

  const paymentId = z.string().uuid().parse(
    process.argv[2]
  );

  const outcome = z.enum([
    "succeeded",
    "failed",
  ]).default("succeeded").parse(process.argv[3]);

  const result = await pool.query(`
    SELECT
      p.id,
      p.amount_minor,
      p.currency,
      p.provider,
      p.provider_reference,
      p.status,
      p.expires_at,
      u.email
    FROM payment_intents p
    JOIN users u
      ON u.id = p.user_id
      AND u.tenant_id = p.tenant_id
    WHERE p.id = $1
  `, [paymentId]);

  const payment = result.rows[0];

  assert.ok(payment, "Payment intent not found");

  assert.ok(
    payment.email.endsWith("@fincore.test"),
    "Only FinCore demo accounts are supported"
  );

  assert.equal(payment.provider, "mock");

  if (payment.status === outcome) {
    console.log(
      `Payment already ${outcome}. No new event sent.`
    );
    return;
  }

  assert.equal(
    payment.status,
    "pending",
    "Only pending payments can be simulated"
  );

  assert.ok(
    payment.provider_reference,
    "Provider reference is missing"
  );

  assert.ok(
    new Date(payment.expires_at).getTime() > Date.now(),
    "Payment intent has expired"
  );

  const amountMinor = Number(payment.amount_minor);

  assert.ok(
    Number.isSafeInteger(amountMinor) &&
    amountMinor > 0
  );

  const eventId = createHash("sha256")
    .update(`demo:${payment.id}:${outcome}`)
    .digest("hex");

  const event = {
    eventId,
    provider: "mock",
    eventType: `payment.${outcome}`,
    providerReference: payment.provider_reference,
    paymentIntentId: payment.id,
    amountMinor,
    currency: payment.currency,
    occurredAt: new Date().toISOString(),
  };

  const body = JSON.stringify(event);

  const signature = signMockWebhook(
    Buffer.from(body)
  );

  const response = await fetch(
    "http://127.0.0.1:4100/api/v1/webhooks/mock",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-FinCore-Signature": signature,
      },
      body,
      signal: AbortSignal.timeout(15000),
    }
  );

  const payload = await response.json();

  assert.ok(
    response.status === 200 ||
    response.status === 202,
    `Webhook rejected: ${response.status} ` +
      JSON.stringify(payload)
  );

  console.log("Signed mock webhook accepted.");
  console.log(`Payment ID: ${payment.id}`);
  console.log(`Requested outcome: ${outcome}`);

  const deadline = Date.now() + 30000;

  while (Date.now() < deadline) {
    const current = await pool.query(`
      SELECT status
      FROM payment_intents
      WHERE id = $1
    `, [payment.id]);

    const status = current.rows[0]?.status;

    if (status === outcome) {
      console.log(`Final payment status: ${status}`);
      console.log("SIMULATION COMPLETED");
      return;
    }

    if (
      ["failed", "succeeded", "expired", "cancelled"]
        .includes(status)
    ) {
      throw new Error(
        `Unexpected terminal payment status: ${status}`
      );
    }

    await new Promise(resolve =>
      setTimeout(resolve, 1000)
    );
  }

  throw new Error(
    "Settlement is not confirmed. Check the payment " +
    "worker and provider event records before retrying."
  );
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

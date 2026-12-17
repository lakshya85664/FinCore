import assert from "node:assert/strict";

import {
  randomUUID,
  randomBytes,
  createHash,
} from "node:crypto";

import {
  writeFileSync,
  mkdirSync,
} from "node:fs";

import path from "node:path";

import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import request from "supertest";

import { app } from "../src/app";
import { pool } from "../src/config/db";
import { env } from "../src/config/env";

import {
  paymentConfig,
} from "../src/config/payment";

import {
  signMockWebhook,
} from "../src/providers/mock-payment";

import {
  processPaymentEvent as processDirectly,
} from "../src/services/settlement-service";


const ASYNC_MODE =
  process.argv.includes("--async");


async function processPaymentEvent(
  providerEventId: string
) {

  if (!ASYNC_MODE) {

    return processDirectly(
      providerEventId
    );
  }

  const deadline = Date.now() + 30000;

  while (Date.now() < deadline) {

    const result = await pool.query(`
      SELECT status, last_error
      FROM provider_events
      WHERE id = $1
    `, [providerEventId]);

    const row = result.rows[0];

    if (
      row &&
      [
        "processed",
        "ignored",
        "review_required",
      ].includes(row.status)
    ) {

      return {
        status: row.status,
        replayed: false,
        reason: row.last_error,
      };
    }

    await new Promise(resolve =>
      setTimeout(resolve, 250)
    );
  }

  throw new Error(
    `Worker processing timed out: ${providerEventId}`
  );
}


const checks: string[] = [];
const sessions: string[] = [];


function pass(name: string) {
  checks.push(name);
  console.log(`PASS: ${name}`);
}


async function main() {

  assert.equal(env.APP_ENV, "development");
  assert.equal(
    paymentConfig.PAYMENT_PROVIDER,
    "mock"
  );

  const tenant = await pool.query(`
    INSERT INTO tenants (name)
    VALUES ($1)
    RETURNING id
  `, [`Payment Smoke ${randomUUID()}`]);

  const tenantId = tenant.rows[0].id;

  const passwordHash = await bcrypt.hash(
    randomBytes(32).toString("hex"),
    4
  );


  async function createUser(
    role: string
  ) {
    const result = await pool.query(`
      INSERT INTO users (
        tenant_id,
        email,
        password_hash,
        full_name,
        role
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
    `, [
      tenantId,
      `${randomUUID()}@payment-test.invalid`,
      passwordHash,
      `Synthetic ${role}`,
      role,
    ]);

    return result.rows[0].id as string;
  }


  async function createToken(
    userId: string,
    role: string
  ) {
    const sessionId = randomUUID();

    await pool.query(`
      INSERT INTO sessions (
        id,
        user_id,
        refresh_hash,
        expires_at
      )
      VALUES (
        $1, $2, $3,
        NOW() + INTERVAL '30 minutes'
      )
    `, [
      sessionId,
      userId,
      createHash("sha256")
        .update(randomBytes(48))
        .digest("hex"),
    ]);

    sessions.push(sessionId);

    return jwt.sign({
      id: userId,
      tenantId,
      role,
      sessionId,
    }, env.JWT_ACCESS_SECRET, {
      algorithm: "HS256",
      expiresIn: "15m",
    });
  }


  const customerId = await createUser(
    "customer"
  );

  await createUser("finance_admin");

  const otherCustomerId = await createUser(
    "customer"
  );

  const token = await createToken(
    customerId,
    "customer"
  );

  const otherToken = await createToken(
    otherCustomerId,
    "customer"
  );

  const wallet = await pool.query(`
    INSERT INTO wallets (
      tenant_id,
      user_id,
      name,
      currency,
      balance_minor,
      kind
    )
    VALUES (
      $1, $2,
      'Synthetic Payment Wallet',
      'INR', 0, 'customer'
    )
    RETURNING id
  `, [
    tenantId,
    customerId,
  ]);

  const walletId = wallet.rows[0].id;


  async function balance() {
    const result = await pool.query(`
      SELECT balance_minor
      FROM wallets
      WHERE id = $1
    `, [walletId]);

    return Number(
      result.rows[0].balance_minor
    );
  }


  async function createPayment(
    amountMinor: number,
    key = randomUUID(),
    accessToken = token
  ) {
    return request(app)
      .post("/api/v1/payments/intents")
      .set(
        "Authorization",
        `Bearer ${accessToken}`
      )
      .set("Idempotency-Key", key)
      .send({
        walletId,
        amountMinor,
      });
  }


  function makeEvent(
    payment: any,
    overrides: Record<string, unknown> = {}
  ) {
    return {
      eventId: randomUUID(),
      provider: "mock",
      eventType: "payment.succeeded",
      providerReference:
        payment.providerReference,
      paymentIntentId: payment.id,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      occurredAt: new Date().toISOString(),
      ...overrides,
    };
  }


  async function deliver(
    event: object,
    validSignature = true
  ) {
    const body = JSON.stringify(event);

    const signature = validSignature
      ? signMockWebhook(Buffer.from(body))
      : "invalid-signature";

    return request(app)
      .post("/api/v1/webhooks/mock")
      .set(
        "Content-Type",
        "application/json"
      )
      .set(
        "X-FinCore-Signature",
        signature
      )
      .send(body);
  }


  const key = randomUUID();

  const created = await createPayment(
    2500,
    key
  );

  assert.equal(
    created.status,
    201,
    JSON.stringify(created.body)
  );

  const payment =
    created.body.data.payment;

  assert.equal(payment.status, "pending");

  pass("authenticated_payment_creation");


  assert.equal(await balance(), 0);

  pass("intent_does_not_credit_wallet");


  const replay = await createPayment(
    2500,
    key
  );

  assert.equal(replay.status, 200);

  assert.equal(
    replay.body.data.payment.id,
    payment.id
  );

  pass("payment_creation_idempotency");


  const conflict = await createPayment(
    5000,
    key
  );

  assert.equal(conflict.status, 409);

  pass("payment_idempotency_conflict");


  const unauthorized = await createPayment(
    2500,
    randomUUID(),
    otherToken
  );

  assert.equal(unauthorized.status, 404);

  pass("wallet_ownership_enforced");


  const privatePayment = await request(app)
    .get(
      `/api/v1/payments/intents/${payment.id}`
    )
    .set(
      "Authorization",
      `Bearer ${otherToken}`
    );

  assert.equal(privatePayment.status, 404);

  pass("payment_resource_authorization");


  const event = makeEvent(payment);

  const invalid = await deliver(
    event,
    false
  );

  assert.equal(invalid.status, 400);

  pass("invalid_webhook_signature_rejected");


  const accepted = await deliver(event);

  assert.equal(
    accepted.status,
    202,
    JSON.stringify(accepted.body)
  );

  const providerEventId =
    accepted.body.data.eventId;

  if (!ASYNC_MODE) {

  assert.equal(await balance(), 0);

  pass("webhook_persisted_without_early_credit");

} else {

  const storedEvent = await pool.query(`
    SELECT id
    FROM provider_events
    WHERE id = $1
  `, [providerEventId]);

  assert.equal(storedEvent.rowCount, 1);

  pass("webhook_durably_persisted");
}


  const duplicate = await deliver(event);

  assert.equal(duplicate.status, 200);

  assert.equal(
    duplicate.body.data.duplicate,
    true
  );

  assert.equal(
    duplicate.body.data.eventId,
    providerEventId
  );

  pass("duplicate_webhook_detected");


  const changed = await deliver({
    ...event,
    amountMinor: 9000,
  });

  assert.equal(changed.status, 409);

  pass("conflicting_event_payload_rejected");


  const outbox = await pool.query(`
    SELECT COUNT(*) AS count
    FROM payment_outbox
    WHERE aggregate_id = $1
      AND topic = 'payment.settlement'
  `, [providerEventId]);

  assert.equal(
    Number(outbox.rows[0].count),
    1
  );

  pass("single_durable_outbox_record");


  const settled = await processPaymentEvent(
    providerEventId
  );

  assert.equal(settled.status, "processed");

  assert.equal(await balance(), 2500);

  pass("atomic_wallet_funding");


  if (!ASYNC_MODE) {

  await Promise.all([
    processPaymentEvent(providerEventId),
    processPaymentEvent(providerEventId),
  ]);

  assert.equal(await balance(), 2500);

  pass("concurrent_event_processing_idempotent");

} else {

  const deliveries = await Promise.all([
    deliver(event),
    deliver(event),
  ]);

  for (const delivery of deliveries) {

    assert.equal(delivery.status, 200);

    assert.equal(
      delivery.body.data.duplicate,
      true
    );
  }

  assert.equal(await balance(), 2500);

  pass("concurrent_webhook_replay_idempotent");
}


  const secondEvent = await deliver(
    makeEvent(payment)
  );

  assert.equal(secondEvent.status, 202);

  const secondOutcome =
    await processPaymentEvent(
      secondEvent.body.data.eventId
    );

  assert.equal(
    secondOutcome.status,
    "ignored"
  );

  assert.equal(await balance(), 2500);

  pass("multiple_success_events_no_double_credit");


  const failureAfterSuccess = await deliver(
    makeEvent(payment, {
      eventType: "payment.failed",
    })
  );

  assert.equal(
    failureAfterSuccess.status,
    202
  );

  await processPaymentEvent(
    failureAfterSuccess.body.data.eventId
  );

  const current = await request(app)
    .get(
      `/api/v1/payments/intents/${payment.id}`
    )
    .set(
      "Authorization",
      `Bearer ${token}`
    );

  assert.equal(
    current.body.data.status,
    "succeeded"
  );

  pass("late_failure_cannot_downgrade_success");


  const mismatchPayment =
    await createPayment(1000);

  assert.equal(mismatchPayment.status, 201);

  const mismatch = await deliver(
    makeEvent(
      mismatchPayment.body.data.payment,
      { amountMinor: 999 }
    )
  );

  assert.equal(mismatch.status, 202);

  const mismatchResult =
    await processPaymentEvent(
      mismatch.body.data.eventId
    );

  assert.equal(
    mismatchResult.status,
    "review_required"
  );

  assert.equal(await balance(), 2500);

  pass("amount_mismatch_requires_review");


  const failedPayment =
    await createPayment(1500);

  assert.equal(failedPayment.status, 201);

  const failure = await deliver(
    makeEvent(
      failedPayment.body.data.payment,
      { eventType: "payment.failed" }
    )
  );

  assert.equal(failure.status, 202);

  await processPaymentEvent(
    failure.body.data.eventId
  );

  const failedStatus = await pool.query(`
    SELECT status
    FROM payment_intents
    WHERE id = $1
  `, [
    failedPayment.body.data.payment.id,
  ]);

  assert.equal(
    failedStatus.rows[0].status,
    "failed"
  );

  assert.equal(await balance(), 2500);

  pass("provider_failure_no_wallet_credit");


  const settlementCount = await pool.query(`
    SELECT COUNT(*) AS count
    FROM settlements
    WHERE payment_intent_id = $1
      AND transaction_id IS NOT NULL
  `, [payment.id]);

  assert.equal(
    Number(settlementCount.rows[0].count),
    1
  );

  pass("single_successful_settlement");


  const ledger = await pool.query(`
    SELECT COALESCE(SUM(
      CASE
        WHEN le.direction = 'debit'
          THEN -le.amount_minor
        ELSE le.amount_minor
      END
    ), 0) AS difference
    FROM ledger_entries le
    JOIN transactions t
      ON t.id = le.transaction_id
    WHERE t.tenant_id = $1
  `, [tenantId]);

  assert.equal(
    Number(ledger.rows[0].difference),
    0
  );

  pass("balanced_payment_ledger");


  const funds = await pool.query(`
    SELECT COALESCE(
      SUM(balance_minor), 0
    ) AS total
    FROM wallets
    WHERE tenant_id = $1
  `, [tenantId]);

  assert.equal(
    Number(funds.rows[0].total),
    0
  );

  pass("simulated_funds_conserved");


  const evidenceDir = path.resolve(
    __dirname,
    "../../../evidence"
  );

  mkdirSync(evidenceDir, {
    recursive: true,
  });

  const evidencePath = path.join(
    evidenceDir,
    ASYNC_MODE
  ? "batch03_async_payment_lifecycle.json"
  : "batch03_payment_lifecycle.json"
  );

  writeFileSync(
    evidencePath,
    JSON.stringify({
      project: "FinCore",
      provider: "mock",
      simulation: true,
      passed: checks.length,
      failed: 0,
      checks,
      walletBalanceMinor: await balance(),
      ledgerDifferenceMinor: 0,
      generatedAt: new Date().toISOString(),
      executionMode: ASYNC_MODE
        ? "bullmq-worker"
        : "direct-settlement",
    }, null, 2)
  );

  console.log(
    "\n========================================"
  );

  console.log(
    `PAYMENT LIFECYCLE: ${checks.length} passed`
  );

  console.log(`Evidence: ${evidencePath}`);

  console.log(
    "========================================"
  );
}


main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (sessions.length) {
        await pool.query(`
          UPDATE sessions
          SET revoked_at = NOW()
          WHERE id = ANY($1::uuid[])
        `, [sessions]);
      }
    } finally {
      await pool.end();
    }
  });
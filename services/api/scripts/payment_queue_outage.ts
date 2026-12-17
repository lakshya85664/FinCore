import assert from "node:assert/strict";

import {
  randomUUID,
  randomBytes,
} from "node:crypto";

import {
  execFileSync,
} from "node:child_process";

import bcrypt from "bcryptjs";

import { pool } from "../src/config/db";
import { env } from "../src/config/env";

import {
  createPaymentIntent,
} from "../src/services/payment-service";

import {
  persistPaymentEvent,
} from "../src/services/webhook-service";

import {
  paymentEventSchema,
} from "../src/providers/payment-provider";

import {
  paymentConfig,
} from "../src/config/payment";


const checks: string[] = [];


function pass(name: string) {

  checks.push(name);

  console.log(`PASS: ${name}`);
}


function sleep(ms: number) {

  return new Promise(resolve =>
    setTimeout(resolve, ms)
  );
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
  `, [`Queue Outage ${randomUUID()}`]);

  const tenantId = tenant.rows[0].id;

  const passwordHash = await bcrypt.hash(
    randomBytes(32).toString("hex"),
    4
  );


  async function createUser(role: string) {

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
      `${randomUUID()}@queue-test.invalid`,
      passwordHash,
      `Synthetic ${role}`,
      role,
    ]);

    return result.rows[0].id as string;
  }


  const customerId =
    await createUser("customer");

  await createUser("finance_admin");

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
      'Queue Outage Wallet',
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


  const created = await createPaymentIntent(
    {
      id: customerId,
      tenantId,
      role: "customer",
      sessionId: "internal-outage-test",
    },
    {
      walletId,
      amountMinor: 4200,
      idempotencyKey: randomUUID(),
    }
  );

  const payment = created.payment;

  let eventId = "";

  let restartRequired = false;

  try {

    restartRequired = true;

    execFileSync(
      "docker",
      ["stop", "fincore-redis"],
      { stdio: "inherit" }
    );

    pass("redis_outage_simulated");

    const event = paymentEventSchema.parse({
      eventId: randomUUID(),
      provider: "mock",
      eventType: "payment.succeeded",
      providerReference:
        payment.providerReference,
      paymentIntentId: payment.id,
      amountMinor: 4200,
      currency: "INR",
      occurredAt: new Date().toISOString(),
    });

    const persisted =
      await persistPaymentEvent(event);

    eventId = persisted.eventId;

    assert.equal(
      persisted.duplicate,
      false
    );

    pass("event_persisted_during_redis_outage");

    await sleep(3000);

    const outbox = await pool.query(`
      SELECT status
      FROM payment_outbox
      WHERE aggregate_id = $1
    `, [eventId]);

    assert.equal(
      outbox.rows[0].status,
      "pending"
    );

    pass("outbox_preserved_during_outage");

    assert.equal(await balance(), 0);

    pass("no_unverified_wallet_credit");

  } finally {

    if (restartRequired) {

      execFileSync(
        "docker",
        ["start", "fincore-redis"],
        { stdio: "inherit" }
      );
    }
  }

  pass("redis_restarted");

  const deadline = Date.now() + 60000;

  let recovered = false;

  while (Date.now() < deadline) {

    const result = await pool.query(`
      SELECT
        pe.status AS event_status,
        po.status AS outbox_status
      FROM provider_events pe
      JOIN payment_outbox po
        ON po.aggregate_id = pe.id
      WHERE pe.id = $1
    `, [eventId]);

    const row = result.rows[0];

    if (
      row?.event_status === "processed" &&
      row?.outbox_status === "published"
    ) {

      recovered = true;

      break;
    }

    await sleep(500);
  }

  assert.equal(
    recovered,
    true,
    "Worker failed to recover after Redis restart"
  );

  pass("automatic_queue_recovery");

  assert.equal(await balance(), 4200);

  pass("recovered_payment_credited_once");

  const settlements = await pool.query(`
    SELECT COUNT(*) AS count
    FROM settlements
    WHERE payment_intent_id = $1
      AND transaction_id IS NOT NULL
  `, [payment.id]);

  assert.equal(
    Number(settlements.rows[0].count),
    1
  );

  pass("single_settlement_after_recovery");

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

  pass("balanced_ledger_after_recovery");

  console.log(
    `QUEUE OUTAGE RECOVERY: ${checks.length} passed`
  );
}


main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
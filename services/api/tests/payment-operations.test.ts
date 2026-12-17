import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
} from "vitest";

import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";

import { app } from "../src/app";
import { pool, withTransaction } from "../src/config/db";
import { env } from "../src/config/env";

import {
  notificationConfig,
} from "../src/config/notification";

import {
  enqueuePaymentNotification,
} from "../src/services/notification-service";

import {
  deliverNotification,
} from "../src/services/notification-delivery";

import {
  reconcileTenant,
} from "../src/services/reconciliation-service";


const tenantId = randomUUID();
const outsiderTenantId = randomUUID();

const customerId = randomUUID();
const analystId = randomUUID();
const outsiderId = randomUUID();

const walletId = randomUUID();
const paymentId = randomUUID();

let customerToken: string;
let analystToken: string;
let outsiderToken: string;

let reconciliationRunId: string;


async function createUser(
  id: string,
  tenant: string,
  role: string
) {

  await pool.query(`
    INSERT INTO users (
      id,
      tenant_id,
      email,
      password_hash,
      full_name,
      role
    )
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [
    id,
    tenant,
    `${id}@example.test`,
    "disabled-test-password",
    "Payment Operations Test",
    role,
  ]);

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
    id,
    randomUUID(),
  ]);

  return jwt.sign(
    {
      id,
      sessionId,
    },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    }
  );
}


async function notificationRows() {

  const result = await pool.query(`
    SELECT *
    FROM notification_events
    WHERE tenant_id = $1
      AND payment_intent_id = $2
    ORDER BY channel
  `, [
    tenantId,
    paymentId,
  ]);

  return result.rows;
}


async function enqueue(
  outcome:
    | "succeeded"
    | "failed"
    | "review_required"
) {

  return withTransaction(
    client => enqueuePaymentNotification(
      client,
      paymentId,
      outcome
    )
  );
}


describe("FinCore payment operations integration", () => {

  beforeAll(async () => {

    if (
      notificationConfig.NOTIFICATION_PROVIDER !== "mock"
    ) {
      throw new Error("Tests require mock notification mode");
    }

    await pool.query(`
      INSERT INTO tenants (id, name)
      VALUES ($1, $2), ($3, $4)
    `, [
      tenantId,
      `Payment Operations ${tenantId}`,
      outsiderTenantId,
      `External Tenant ${outsiderTenantId}`,
    ]);

    customerToken = await createUser(
      customerId,
      tenantId,
      "customer"
    );

    analystToken = await createUser(
      analystId,
      tenantId,
      "operations_analyst"
    );

    outsiderToken = await createUser(
      outsiderId,
      outsiderTenantId,
      "operations_analyst"
    );

    await pool.query(`
      INSERT INTO wallets (
        id,
        tenant_id,
        user_id,
        name,
        currency,
        balance_minor,
        kind
      )
      VALUES (
        $1, $2, $3,
        'Operations Test Wallet',
        'INR', 0, 'customer'
      )
    `, [
      walletId,
      tenantId,
      customerId,
    ]);

    await pool.query(`
      INSERT INTO payment_intents (
        id,
        tenant_id,
        user_id,
        wallet_id,
        amount_minor,
        currency,
        provider,
        provider_reference,
        status
      )
      VALUES (
        $1, $2, $3, $4,
        2500, 'INR', 'mock',
        $5, 'pending'
      )
    `, [
      paymentId,
      tenantId,
      customerId,
      walletId,
      `mock_pi_${paymentId}`,
    ]);

    await pool.query(`
      INSERT INTO notification_contacts (
        user_id,
        phone_number,
        sms_enabled
      )
      VALUES ($1, $2, TRUE)
    `, [
      customerId,
      "+15005550006",
    ]);
  });


  afterAll(async () => {

    await pool.query(`
      UPDATE sessions
      SET revoked_at = NOW()
      WHERE user_id IN ($1, $2, $3)
    `, [
      customerId,
      analystId,
      outsiderId,
    ]);

    await pool.end();
  });


  it("creates durable email and SMS notifications", async () => {

    expect(
      await enqueue("succeeded")
    ).toBe(2);

    const rows = await notificationRows();

    expect(rows).toHaveLength(2);

    expect(
      rows.map(row => row.channel)
    ).toEqual(["email", "sms"]);

    expect(
      rows.every(row => row.status === "pending")
    ).toBe(true);
  });


  it("prevents duplicate notification creation", async () => {

    await enqueue("succeeded");

    expect(
      await notificationRows()
    ).toHaveLength(2);
  });


  it("delivers email and SMS using mock providers", async () => {

    const rows = await notificationRows();

    for (const row of rows) {

      const result =
        await deliverNotification(row.id);

      expect(result.status).toBe("sent");
    }

    const updated = await notificationRows();

    expect(
      updated.every(row =>
        row.status === "sent" &&
        row.provider_reference.startsWith(
          "mock-notification-"
        )
      )
    ).toBe(true);
  });


  it("does not redeliver completed notifications", async () => {

    const rows = await notificationRows();

    const result =
      await deliverNotification(rows[0].id);

    expect(result.status).toBe("skipped");
  });


  it("prevents concurrent duplicate delivery", async () => {

    await enqueue("review_required");

    const rows = await notificationRows();

    const target = rows.find(row =>
      row.event_type === "payment.review_required"
    );

    expect(target).toBeDefined();

    const results = await Promise.all([
      deliverNotification(target.id),
      deliverNotification(target.id),
    ]);

    expect(
      results.map(result => result.status).sort()
    ).toEqual(["sent", "skipped"]);
  });


  it("persists retry state after a delivery failure", async () => {

    await enqueue("failed");

    const rows = await notificationRows();

    const target = rows.find(row =>
      row.event_type === "payment.failed" &&
      row.channel === "email"
    );

    await pool.query(`
      UPDATE notification_events
      SET payload = '{}'::jsonb
      WHERE id = $1
    `, [target.id]);

    const result =
      await deliverNotification(target.id);

    expect(result.status).toBe("retry_pending");

    const updated = await pool.query(`
      SELECT status, attempts, last_error
      FROM notification_events
      WHERE id = $1
    `, [target.id]);

    expect(updated.rows[0].status).toBe("pending");
    expect(updated.rows[0].attempts).toBe(1);

    expect(updated.rows[0].last_error)
      .toBe("NOTIFICATION_DELIVERY_FAILED");
  });


  it("enforces notification retry exhaustion", async () => {

    const rows = await notificationRows();

    const target = rows.find(row =>
      row.event_type === "payment.failed" &&
      row.channel === "email"
    );

    await pool.query(`
      UPDATE notification_events
      SET attempts = $2,
          next_attempt_at = NOW()
      WHERE id = $1
    `, [
      target.id,
      notificationConfig.NOTIFICATION_MAX_ATTEMPTS - 1,
    ]);

    const result =
      await deliverNotification(target.id);

    expect(result.status).toBe("failed");

    const updated = await pool.query(`
      SELECT status, attempts
      FROM notification_events
      WHERE id = $1
    `, [target.id]);

    expect(updated.rows[0].status).toBe("failed");

    expect(updated.rows[0].attempts).toBe(
      notificationConfig.NOTIFICATION_MAX_ATTEMPTS
    );
  });


  it("returns matched reconciliation for a clean pending payment", async () => {

    const result = await reconcileTenant(tenantId);

    expect(result.status).toBe("matched");
    expect(result.checkedCount).toBe(1);
    expect(result.exceptionCount).toBe(0);
  });


  it("detects a missing successful settlement", async () => {

    // Deliberately inconsistent synthetic fixture.
    // No ledger or wallet balances are modified.

    await pool.query(`
      UPDATE payment_intents
      SET status = 'succeeded'
      WHERE id = $1
    `, [paymentId]);

    const result = await reconcileTenant(tenantId);

    reconciliationRunId = result.runId;

    expect(result.status).toBe("review_required");

    expect(
      result.findings.some(finding =>
        finding.finding_type ===
          "MISSING_SUCCESSFUL_SETTLEMENT"
      )
    ).toBe(true);
  });


  it("does not modify balances during reconciliation", async () => {

    await reconcileTenant(tenantId);

    const result = await pool.query(`
      SELECT balance_minor
      FROM wallets
      WHERE id = $1
    `, [walletId]);

    expect(
      Number(result.rows[0].balance_minor)
    ).toBe(0);
  });


  it("rejects unauthenticated notification access", async () => {

    const response = await request(app)
      .get("/api/v1/notifications");

    expect(response.status).toBe(401);
  });


  it("returns customer-owned notifications", async () => {

    const response = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${customerToken}`);

    expect(response.status).toBe(200);

    expect(response.body.data).toHaveLength(6);

    expect(
      response.body.data.every(
        (row: any) =>
          row.payment_intent_id === paymentId
      )
    ).toBe(true);
  });


  it("blocks customer reconciliation access", async () => {

    const response = await request(app)
      .get("/api/v1/operations/payment-reconciliation")
      .set("Authorization", `Bearer ${customerToken}`);

    expect(response.status).toBe(403);
  });


  it("allows authorized operations reconciliation access", async () => {

    const response = await request(app)
      .get("/api/v1/operations/payment-reconciliation")
      .set("Authorization", `Bearer ${analystToken}`);

    expect(response.status).toBe(200);

    expect(response.body.data.length)
      .toBeGreaterThan(0);
  });


  it("returns authorized reconciliation findings", async () => {

    const response = await request(app)
      .get(
        `/api/v1/operations/payment-reconciliation/${reconciliationRunId}/findings`
      )
      .set("Authorization", `Bearer ${analystToken}`);

    expect(response.status).toBe(200);

    expect(response.body.data.length)
      .toBeGreaterThan(0);
  });


  it("prevents cross-tenant reconciliation disclosure", async () => {

    const response = await request(app)
      .get(
        `/api/v1/operations/payment-reconciliation/${reconciliationRunId}/findings`
      )
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(response.status).toBe(200);

    expect(response.body.data).toEqual([]);
  });


  it("allows authorized notification summaries", async () => {

    const response = await request(app)
      .get("/api/v1/operations/notification-summary")
      .set("Authorization", `Bearer ${analystToken}`);

    expect(response.status).toBe(200);

    expect(response.body.data.length)
      .toBeGreaterThan(0);
  });


  it("preserves the balanced ledger invariant", async () => {

    const result = await pool.query(`
      SELECT COALESCE(SUM(
        CASE
          WHEN direction = 'debit'
            THEN -amount_minor
          ELSE amount_minor
        END
      ), 0) AS difference
      FROM ledger_entries
    `);

    expect(
      Number(result.rows[0].difference)
    ).toBe(0);
  });

});
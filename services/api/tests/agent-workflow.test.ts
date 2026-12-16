import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  randomUUID,
  randomBytes,
  createHash,
} from "node:crypto";

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";

import { app } from "../src/app";
import { env } from "../src/config/env";

import {
  pool,
  withTransaction,
} from "../src/config/db";

import { AuthUser } from "../src/middleware/auth";
import { postTransaction } from "../src/modules/ledger";


const PASSWORD = `Test-${randomBytes(12).toString("hex")}!`;

const sessions: string[] = [];

const prefix = randomUUID();

let tenantId: string;
let customer: AuthUser;
let recipient: AuthUser;
let finance: AuthUser;
let outsider: AuthUser;

let sourceWallet: string;
let destinationWallet: string;
let treasuryWallet: string;


async function createTenant() {
  const result = await pool.query(`
    INSERT INTO tenants (name)
    VALUES ($1)
    RETURNING id
  `, [`Agent Test ${randomUUID()}`]);

  return result.rows[0].id as string;
}


async function createActor(
  tenant: string,
  role: string
): Promise<AuthUser> {

  const passwordHash = await bcrypt.hash(
    PASSWORD,
    4
  );

  const user = await pool.query(`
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
    tenant,
    `${randomUUID()}@agent-test.invalid`,
    passwordHash,
    `Synthetic ${role}`,
    role,
  ]);

  const id = user.rows[0].id;

  const sessionId = randomUUID();

  const refreshHash = createHash("sha256")
    .update(randomBytes(48))
    .digest("hex");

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
    refreshHash,
  ]);

  sessions.push(sessionId);

  return {
    id,
    tenantId: tenant,
    role,
    sessionId,
  };
}


function token(actor: AuthUser) {
  return jwt.sign(
    actor,
    env.JWT_ACCESS_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    }
  );
}


function authorization(actor: AuthUser) {
  return `Bearer ${token(actor)}`;
}


async function createWallet(
  owner: string | null,
  kind: "customer" | "system",
  name: string
) {
  const result = await pool.query(`
    INSERT INTO wallets (
      tenant_id,
      user_id,
      name,
      currency,
      balance_minor,
      kind
    )
    VALUES (
      $1, $2, $3, 'INR', 0, $4
    )
    RETURNING id
  `, [
    tenantId,
    owner,
    name,
    kind,
  ]);

  return result.rows[0].id as string;
}


async function createTransfer(
  amountMinor = 1000
) {
  return withTransaction(async client => {
    const result = await postTransaction(
      client,
      customer,
      {
        sourceWalletId: sourceWallet,
        destinationWalletId: destinationWallet,
        amountMinor,
        idempotencyKey: randomUUID(),
        type: "transfer",
      }
    );

    return result.transaction.id as string;
  });
}


async function balance(walletId: string) {
  const result = await pool.query(`
    SELECT balance_minor
    FROM wallets
    WHERE id = $1
  `, [walletId]);

  return Number(
    result.rows[0].balance_minor
  );
}


async function start(
  transactionId: string,
  actor = customer,
  key = randomUUID(),
  maxSteps = 5
) {
  return request(app)
    .post("/api/v1/agents/runs")
    .set(
      "Authorization",
      authorization(actor)
    )
    .set("Idempotency-Key", key)
    .send({
      transactionId,
      maxSteps,
    });
}


async function getRun(
  runId: string,
  actor = customer
) {
  return request(app)
    .get(`/api/v1/agents/runs/${runId}`)
    .set(
      "Authorization",
      authorization(actor)
    );
}


async function review(
  runId: string,
  decision: "approved" | "rejected",
  actor = finance,
  password = PASSWORD
) {
  return request(app)
    .post(
      `/api/v1/agents/runs/${runId}/review`
    )
    .set(
      "Authorization",
      authorization(actor)
    )
    .send({
      decision,
      confirmationPassword: password,
    });
}


async function execute(
  runId: string,
  actor = finance,
  password = PASSWORD
) {
  return request(app)
    .post(
      `/api/v1/agents/runs/${runId}/execute`
    )
    .set(
      "Authorization",
      authorization(actor)
    )
    .send({
      confirmationPassword: password,
    });
}


async function createRun(
  amountMinor = 1000
) {
  const transactionId = await createTransfer(
    amountMinor
  );

  const response = await start(transactionId);

  expect(
    response.status,
    JSON.stringify(response.body)
  ).toBe(200);

  expect(response.body.data.state)
    .toBe("awaiting_approval");

  return {
    transactionId,
    runId: response.body.data.id as string,
  };
}


async function refundCount(
  transactionId: string
) {
  const result = await pool.query(`
    SELECT COUNT(*) AS count
    FROM transactions
    WHERE original_transaction_id = $1
      AND type IN ('refund', 'reversal')
  `, [transactionId]);

  return Number(result.rows[0].count);
}


beforeAll(async () => {
  if (env.APP_ENV !== "development") {
    throw new Error(
      "Agent tests require a development environment"
    );
  }

  tenantId = await createTenant();

  customer = await createActor(
    tenantId,
    "customer"
  );

  recipient = await createActor(
    tenantId,
    "customer"
  );

  finance = await createActor(
    tenantId,
    "finance_admin"
  );

  outsider = await createActor(
    await createTenant(),
    "customer"
  );

  sourceWallet = await createWallet(
    customer.id,
    "customer",
    "Synthetic source"
  );

  destinationWallet = await createWallet(
    recipient.id,
    "customer",
    "Synthetic destination"
  );

  treasuryWallet = await createWallet(
    null,
    "system",
    "Synthetic treasury"
  );

  await pool.query(`
    INSERT INTO beneficiaries (
      tenant_id,
      owner_id,
      wallet_id,
      nickname
    )
    VALUES ($1, $2, $3, $4)
  `, [
    tenantId,
    customer.id,
    destinationWallet,
    "Synthetic recipient",
  ]);

  await withTransaction(async client => {
    await postTransaction(
      client,
      finance,
      {
        sourceWalletId: treasuryWallet,
        destinationWalletId: sourceWallet,
        amountMinor: 1000000,
        idempotencyKey: `${prefix}-funding`,
        type: "funding",
      }
    );
  });
}, 30000);


afterAll(async () => {
  vi.restoreAllMocks();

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


describe("FinCore persistent financial agents", () => {

  it("creates a persistent approval checkpoint", async () => {
    const { runId } = await createRun();

    const response = await getRun(runId);

    expect(response.status).toBe(200);

    expect(response.body.data.state)
      .toBe("awaiting_approval");

    expect(response.body.data.step_count)
      .toBe(2);

    expect(response.body.data.approval.status)
      .toBe("pending");
  });


  it("replays workflow creation idempotently", async () => {
    const transactionId = await createTransfer();

    const key = randomUUID();

    const first = await start(
      transactionId, customer, key
    );

    const second = await start(
      transactionId, customer, key
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    expect(first.body.data.id)
      .toBe(second.body.data.id);
  });


  it("rejects conflicting workflow idempotency keys", async () => {
    const firstId = await createTransfer();
    const secondId = await createTransfer();

    const key = randomUUID();

    expect(
      (await start(firstId, customer, key)).status
    ).toBe(200);

    expect(
      (await start(secondId, customer, key)).status
    ).toBe(409);
  });


  it("prevents cross-tenant transaction inspection", async () => {
    const transactionId = await createTransfer();

    const response = await start(
      transactionId,
      outsider
    );

    expect(response.status).toBe(404);
  });


  it("prevents cross-tenant workflow access", async () => {
    const { runId } = await createRun();

    expect(
      (await getRun(runId, outsider)).status
    ).toBe(404);
  });


  it("prevents unrelated customer workflow access", async () => {
    const { runId } = await createRun();

    expect(
      (await getRun(runId, recipient)).status
    ).toBe(404);
  });


  it("prevents customer approval", async () => {
    const { runId } = await createRun();

    const response = await review(
      runId,
      "approved",
      customer
    );

    expect(response.status).toBe(403);
  });


  it("prevents financial execution before approval", async () => {
    const { runId, transactionId } =
      await createRun();

    expect(
      (await execute(runId)).status
    ).toBe(403);

    expect(
      await refundCount(transactionId)
    ).toBe(0);
  });


  it("rejects incorrect reviewer password", async () => {
    const { runId } = await createRun();

    const response = await review(
      runId,
      "approved",
      finance,
      "incorrect-password"
    );

    expect(response.status).toBe(403);
  });


  it("prevents reviewer self-approval", async () => {
    const transactionId = await createTransfer();

    const created = await start(
      transactionId,
      finance
    );

    expect(created.status).toBe(200);

    const response = await review(
      created.body.data.id,
      "approved"
    );

    expect(response.status).toBe(403);
  });


  it("persists rejection without refund", async () => {
    const { runId, transactionId } =
      await createRun();

    const response = await review(
      runId,
      "rejected"
    );

    expect(response.status).toBe(200);

    expect(response.body.data.state)
      .toBe("rejected");

    expect(
      (await execute(runId)).status
    ).toBe(403);

    expect(
      await refundCount(transactionId)
    ).toBe(0);
  });


  it("persists human approval without immediate execution", async () => {
    const { runId, transactionId } =
      await createRun();

    const response = await review(
      runId,
      "approved"
    );

    expect(response.status).toBe(200);

    expect(response.body.data.state)
      .toBe("approved");

    expect(
      await refundCount(transactionId)
    ).toBe(0);
  });


  it("executes an approved atomic refund", async () => {
    const amount = 2500;

    const { runId, transactionId } =
      await createRun(amount);

    const beforeSource = await balance(
      sourceWallet
    );

    const beforeDestination = await balance(
      destinationWallet
    );

    expect(
      (await review(runId, "approved")).status
    ).toBe(200);

    const response = await execute(runId);

    expect(
      response.status,
      JSON.stringify(response.body)
    ).toBe(200);

    expect(response.body.data.state)
      .toBe("completed");

    expect(response.body.data.step_count)
      .toBe(3);

    expect(await balance(sourceWallet))
      .toBe(beforeSource + amount);

    expect(await balance(destinationWallet))
      .toBe(beforeDestination - amount);

    expect(await refundCount(transactionId))
      .toBe(1);
  });


  it("replays completed execution without double refund", async () => {
    const { runId, transactionId } =
      await createRun();

    await review(runId, "approved");

    expect(
      (await execute(runId)).status
    ).toBe(200);

    const previousBalance = await balance(
      sourceWallet
    );

    expect(
      (await execute(runId)).status
    ).toBe(200);

    expect(await balance(sourceWallet))
      .toBe(previousBalance);

    expect(await refundCount(transactionId))
      .toBe(1);
  });


  it("prevents concurrent duplicate execution", async () => {
    const { runId, transactionId } =
      await createRun();

    await review(runId, "approved");

    const responses = await Promise.all([
      execute(runId),
      execute(runId),
    ]);

    expect(
      responses.map(item => item.status)
    ).toEqual([200, 200]);

    expect(await refundCount(transactionId))
      .toBe(1);
  });


  it("prevents duplicate refunds across separate workflows", async () => {
    const transactionId = await createTransfer();

    const first = await start(transactionId);
    const second = await start(transactionId);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const firstRun = first.body.data.id;
    const secondRun = second.body.data.id;

    await review(firstRun, "approved");
    await review(secondRun, "approved");

    const results = await Promise.all([
      execute(firstRun),
      execute(secondRun),
    ]);

    expect(
      results.map(item => item.status).sort()
    ).toEqual([200, 409]);

    expect(await refundCount(transactionId))
      .toBe(1);
  });


  it("enforces the maximum step budget", async () => {
    const transactionId = await createTransfer();

    const response = await start(
      transactionId,
      customer,
      randomUUID(),
      2
    );

    expect(response.status).toBe(200);

    expect(response.body.data.state)
      .toBe("failed");

    expect(response.body.data.approval)
      .toBeNull();
  });


  it("recovers after a planner outage", async () => {
    const transactionId = await createTransfer();

    const key = randomUUID();

    const fetchMock = vi.spyOn(
      globalThis,
      "fetch"
    ).mockRejectedValueOnce(
      new Error("Simulated planner outage")
    );

    try {
      const failed = await start(
        transactionId,
        customer,
        key
      );

      expect(failed.status).toBe(503);
    } finally {
      fetchMock.mockRestore();
    }

    const stored = await pool.query(`
      SELECT id, state
      FROM agent_runs
      WHERE tenant_id = $1
        AND user_id = $2
        AND idempotency_key = $3
    `, [
      tenantId,
      customer.id,
      key,
    ]);

    expect(stored.rowCount).toBe(1);

    expect(stored.rows[0].state)
      .toBe("created");

    const runId = stored.rows[0].id;

    const resumed = await request(app)
      .post(`/api/v1/agents/runs/${runId}/resume`)
      .set(
        "Authorization",
        authorization(customer)
      );

    expect(resumed.status).toBe(200);

    expect(resumed.body.data.state)
      .toBe("awaiting_approval");

    expect(resumed.body.data.id)
      .toBe(runId);
  });


  it("rolls back a refund when destination funds are insufficient", async () => {
    const { runId, transactionId } =
      await createRun(5000);

    const available = await balance(
      destinationWallet
    );

    // Drain the synthetic recipient wallet
    // through the existing ledger engine.

    await withTransaction(async client => {
      await postTransaction(
        client,
        finance,
        {
          sourceWalletId: destinationWallet,
          destinationWalletId: treasuryWallet,
          amountMinor: available,
          idempotencyKey: randomUUID(),
          type: "funding",
        }
      );
    });

    await review(runId, "approved");

    const beforeSource = await balance(
      sourceWallet
    );

    const failed = await execute(runId);

    expect(failed.status).toBe(409);

    expect(await refundCount(transactionId))
      .toBe(0);

    expect(await balance(sourceWallet))
      .toBe(beforeSource);

    const persisted = await getRun(runId);

    expect(persisted.body.data.state)
      .toBe("approved");

    expect(persisted.body.data.step_count)
      .toBe(2);
  });


  it("persists financial workflow audit events", async () => {
    const { runId } = await createRun();

    await review(runId, "approved");

    expect(
      (await execute(runId)).status
    ).toBe(200);

    const result = await pool.query(`
      SELECT action
      FROM audit_events
      WHERE tenant_id = $1
        AND resource_type = 'agent_run'
        AND resource_id = $2
    `, [
      tenantId,
      runId,
    ]);

    const actions = result.rows.map(
      row => row.action
    );

    expect(actions).toContain(
      "AGENT_RUN_CREATED"
    );

    expect(actions).toContain(
      "AGENT_PLAN_PERSISTED"
    );

    expect(actions).toContain(
      "AGENT_REVIEW_APPROVED"
    );

    expect(actions).toContain(
      "AGENT_REFUND_COMPLETED"
    );
  });


  it("preserves tenant-wide ledger balance", async () => {
    const result = await pool.query(`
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

    expect(
      Number(result.rows[0].difference)
    ).toBe(0);
  });


  it("preserves total simulated wallet funds", async () => {
    const result = await pool.query(`
      SELECT COALESCE(
        SUM(balance_minor), 0
      ) AS total
      FROM wallets
      WHERE tenant_id = $1
    `, [tenantId]);

    expect(
      Number(result.rows[0].total)
    ).toBe(0);
  });
});
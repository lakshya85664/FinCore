import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll
} from "vitest";

import request from "supertest";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

import { app } from "../src/app";
import { pool, withTransaction } from "../src/config/db";
import {
  postTransaction,
  transfer,
  reverseTransaction
} from "../src/modules/ledger";
import { AuthUser } from "../src/middleware/auth";

let alice: AuthUser;
let finance: AuthUser;
let source: string;
let destination: string;
let treasury: string;

async function balance(id: string): Promise<bigint> {
  const result = await pool.query(
    "SELECT balance_minor FROM wallets WHERE id = $1",
    [id]
  );

  return BigInt(result.rows[0].balance_minor);
}

beforeAll(async () => {
  await withTransaction(async client => {
    const tenant = await client.query(`
      INSERT INTO tenants(name)
      VALUES ($1) RETURNING id
    `, [`Integration Test ${randomUUID()}`]);

    const tenantId = tenant.rows[0].id;

    const passwordHash = await bcrypt.hash(
      randomUUID(), 4
    );

    async function user(role: string): Promise<AuthUser> {
      const result = await client.query(`
        INSERT INTO users (
          tenant_id, email, password_hash, full_name, role
        )
        VALUES ($1, $2, $3, 'Test User', $4)
        RETURNING id
      `, [
        tenantId,
        `${randomUUID()}@test.invalid`,
        passwordHash,
        role
      ]);

      return {
        id: result.rows[0].id,
        tenantId,
        role,
        sessionId: "integration-test"
      };
    }

    alice = await user("customer");
    const bob = await user("customer");
    finance = await user("finance_admin");

    async function wallet(owner: string | null, kind: string) {
      const result = await client.query(`
        INSERT INTO wallets (
          tenant_id, user_id, name, kind
        )
        VALUES ($1, $2, 'Test Wallet', $3)
        RETURNING id
      `, [tenantId, owner, kind]);

      return result.rows[0].id;
    }

    source = await wallet(alice.id, "customer");
    destination = await wallet(bob.id, "customer");
    treasury = await wallet(null, "system");

    await client.query(`
      INSERT INTO beneficiaries (
        tenant_id, owner_id, wallet_id, nickname
      )
      VALUES ($1, $2, $3, 'Test Beneficiary')
    `, [tenantId, alice.id, destination]);

    await postTransaction(client, finance, {
      sourceWalletId: treasury,
      destinationWalletId: source,
      amountMinor: 100000,
      idempotencyKey: randomUUID(),
      type: "funding"
    });
  });
});

afterAll(async () => {
  await pool.end();
});

describe("FinCore financial integration", () => {
  it("returns healthy status", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.simulation).toBe(true);
  });

  it("verifies database readiness", async () => {
    const response = await request(app).get("/ready");

    expect(response.status).toBe(200);
  });

  it("rejects unauthenticated wallet access", async () => {
    const response = await request(app)
      .get("/api/v1/wallets");

    expect(response.status).toBe(401);
  });

  it("rejects invalid JWT", async () => {
    const response = await request(app)
      .get("/api/v1/wallets")
      .set("Authorization", "Bearer invalid");

    expect(response.status).toBe(401);
  });

  it("rejects invalid registration input", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "invalid" });

    expect(response.status).toBe(400);
  });

  it("posts balanced transfer entries", async () => {
    const result = await transfer(alice, {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: 10000,
      idempotencyKey: randomUUID()
    });

    expect(result.replayed).toBe(false);

    const entries = await pool.query(`
      SELECT * FROM ledger_entries
      WHERE transaction_id = $1
    `, [result.transaction.id]);

    expect(entries.rowCount).toBe(2);
    expect(await balance(source)).toBe(90000n);
    expect(await balance(destination)).toBe(10000n);
  });

  it("replays duplicate requests without double debit", async () => {
    const input = {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: 5000,
      idempotencyKey: randomUUID()
    };

    const first = await transfer(alice, input);
    const second = await transfer(alice, input);

    expect(second.replayed).toBe(true);
    expect(second.transaction.id).toBe(first.transaction.id);
    expect(await balance(source)).toBe(85000n);
  });

  it("rejects idempotency key reuse with different input", async () => {
    const input = {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: 1000,
      idempotencyKey: randomUUID()
    };

    await transfer(alice, input);

    await expect(transfer(alice, {
      ...input,
      amountMinor: 2000
    })).rejects.toMatchObject({
      code: "IDEMPOTENCY_CONFLICT"
    });
  });

  it("rejects insufficient funds", async () => {
    const before = await balance(source);

    await expect(transfer(alice, {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: 999999999,
      idempotencyKey: randomUUID()
    })).rejects.toMatchObject({
      code: "INSUFFICIENT_FUNDS"
    });

    expect(await balance(source)).toBe(before);
  });

  it("rejects negative transfer amount", async () => {
    await expect(transfer(alice, {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: -100,
      idempotencyKey: randomUUID()
    })).rejects.toMatchObject({
      code: "INVALID_AMOUNT"
    });
  });

  it("rejects transfer from another user's wallet", async () => {
    await expect(transfer(alice, {
      sourceWalletId: destination,
      destinationWalletId: source,
      amountMinor: 100,
      idempotencyKey: randomUUID()
    })).rejects.toMatchObject({
      code: "FORBIDDEN"
    });
  });

  it("prevents concurrent overspending", async () => {
    const before = await balance(source);

    const input = {
      sourceWalletId: source,
      destinationWalletId: destination,
      amountMinor: Number(before)
    };

    const results = await Promise.allSettled([
      transfer(alice, {
        ...input,
        idempotencyKey: randomUUID()
      }),
      transfer(alice, {
        ...input,
        idempotencyKey: randomUUID()
      })
    ]);

    expect(results.filter(
      item => item.status === "fulfilled"
    )).toHaveLength(1);

    expect(results.filter(
      item => item.status === "rejected"
    )).toHaveLength(1);

    expect(await balance(source)).toBe(0n);
  });

  it("reverses using compensating ledger entries", async () => {
    const result = await pool.query(`
      SELECT id FROM transactions
      WHERE tenant_id = $1 AND type = 'transfer'
      ORDER BY amount_minor DESC
      LIMIT 1
    `, [alice.tenantId]);

    const transactionId = result.rows[0].id;
    const key = randomUUID();

    const reversal = await reverseTransaction(
      finance, transactionId, key
    );

    const replay = await reverseTransaction(
      finance, transactionId, key
    );

    expect(reversal.transaction.type).toBe("reversal");
    expect(replay.replayed).toBe(true);
    expect(await balance(source)).toBeGreaterThan(0n);

    await expect(reverseTransaction(
      finance, transactionId, randomUUID()
    )).rejects.toMatchObject({
      code: "ALREADY_REVERSED"
    });
  });

  it("prevents ledger entry mutation", async () => {
    await expect(pool.query(`
      UPDATE ledger_entries
      SET amount_minor = amount_minor + 1
      WHERE transaction_id IN (
        SELECT id FROM transactions
        WHERE tenant_id = $1
      )
    `, [alice.tenantId])).rejects.toThrow(
      "Ledger entries are immutable"
    );
  });

  it("rejects completed transaction without ledger entries", async () => {
    await expect(withTransaction(async client => {
      await client.query(`
        INSERT INTO transactions (
          tenant_id, actor_id, source_wallet_id,
          destination_wallet_id, amount_minor,
          currency, type, status,
          idempotency_key, request_hash
        )
        VALUES (
          $1, $2, $3, $4, 100,
          'INR', 'transfer', 'completed',
          $5, 'invalid-test'
        )
      `, [
        alice.tenantId,
        alice.id,
        source,
        destination,
        randomUUID()
      ]);
    })).rejects.toThrow(
      "Unbalanced or invalid ledger transaction"
    );
  });

  it("preserves tenant-wide ledger balance", async () => {
    const result = await pool.query(`
      SELECT COALESCE(SUM(
        CASE WHEN l.direction = 'credit'
          THEN l.amount_minor
          ELSE -l.amount_minor
        END
      ), 0) AS difference
      FROM ledger_entries l
      JOIN transactions t ON t.id = l.transaction_id
      WHERE t.tenant_id = $1
    `, [alice.tenantId]);

    expect(BigInt(result.rows[0].difference)).toBe(0n);
  });

  it("preserves total simulated funds", async () => {
    const result = await pool.query(`
      SELECT SUM(balance_minor) AS total
      FROM wallets WHERE tenant_id = $1
    `, [alice.tenantId]);

    expect(BigInt(result.rows[0].total)).toBe(0n);
  });
});
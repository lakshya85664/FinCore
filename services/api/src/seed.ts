import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

import { pool, withTransaction } from "./config/db";
import { env } from "./config/env";
import { postTransaction } from "./modules/ledger";

async function seed() {
  if (env.APP_ENV !== "development") {
    throw new Error(
      "Demo seeding is restricted to development"
    );
  }

  const password =
    process.env.DEMO_PASSWORD ??
    `Demo-${randomBytes(8).toString("hex")}!`;

  const passwordHash = await bcrypt.hash(password, 12);

  const result = await withTransaction(async client => {
    await client.query(
      "SELECT pg_advisory_xact_lock(902002)"
    );

    let tenantResult = await client.query(`
      SELECT id FROM tenants
      WHERE name = 'FinCore Demo'
      LIMIT 1
    `);

    if (!tenantResult.rowCount) {
      tenantResult = await client.query(`
        INSERT INTO tenants(name)
        VALUES ('FinCore Demo')
        RETURNING id
      `);
    }

    const tenantId = tenantResult.rows[0].id;

    const definitions = [
      ["alice", "Alice Demo", "customer"],
      ["bob", "Bob Demo", "customer"],
      ["support", "Support Agent", "support_agent"],
      ["operations", "Operations Analyst", "operations_analyst"],
      ["finance", "Finance Administrator", "finance_admin"],
      ["admin", "Platform Administrator", "platform_admin"]
    ];

    const users: Record<string, any> = {};

    for (const [name, fullName, role] of definitions) {
      const user = await client.query(`
        INSERT INTO users (
          tenant_id, email, password_hash, full_name, role
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (email) DO UPDATE
        SET password_hash = EXCLUDED.password_hash
        RETURNING id, tenant_id, email, role
      `, [
        tenantId,
        `${name}@fincore.test`,
        passwordHash,
        fullName,
        role
      ]);

      users[name] = user.rows[0];
    }

    let system = await client.query(`
      SELECT id FROM wallets
      WHERE tenant_id = $1
        AND kind = 'system'
        AND name = 'Simulation Treasury'
    `, [tenantId]);

    if (!system.rowCount) {
      system = await client.query(`
        INSERT INTO wallets (
          tenant_id, name, kind
        )
        VALUES ($1, 'Simulation Treasury', 'system')
        RETURNING id
      `, [tenantId]);
    }

    const systemWalletId = system.rows[0].id;

    const walletIds: Record<string, string> = {};

    for (const name of ["alice", "bob"]) {
      let wallet = await client.query(`
        SELECT id FROM wallets
        WHERE user_id = $1 AND name = 'Primary Wallet'
      `, [users[name].id]);

      if (!wallet.rowCount) {
        wallet = await client.query(`
          INSERT INTO wallets (
            tenant_id, user_id, name
          )
          VALUES ($1, $2, 'Primary Wallet')
          RETURNING id
        `, [tenantId, users[name].id]);
      }

      walletIds[name] = wallet.rows[0].id;

      await postTransaction(client, {
        id: users.finance.id,
        tenantId,
        role: "finance_admin",
        sessionId: "seed"
      }, {
        sourceWalletId: systemWalletId,
        destinationWalletId: walletIds[name],
        amountMinor: name === "alice" ? 500000 : 200000,
        idempotencyKey: `initial-funding-${name}`,
        type: "funding"
      });
    }

    await client.query(`
      INSERT INTO beneficiaries (
        tenant_id, owner_id, wallet_id, nickname
      )
      VALUES ($1, $2, $3, 'Bob')
      ON CONFLICT (owner_id, wallet_id) DO NOTHING
    `, [tenantId, users.alice.id, walletIds.bob]);

    return { tenantId, walletIds };
  });

  console.log("FinCore synthetic seed completed.");
  console.log(JSON.stringify(result, null, 2));
  console.log("Local demo accounts:");
  console.log("alice@fincore.test");
  console.log("bob@fincore.test");
  console.log("support@fincore.test");
  console.log("operations@fincore.test");
  console.log("finance@fincore.test");
  console.log("admin@fincore.test");
  console.log(`Local demo password: ${password}`);
  console.log("Do not commit or share this password.");
}

seed()
  .catch(error => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
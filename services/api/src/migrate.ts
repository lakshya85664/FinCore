import fs from "node:fs";
import path from "node:path";
import { pool, withTransaction } from "./config/db";

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const directory = path.resolve(__dirname, "../migrations");

  const files = fs.readdirSync(directory)
    .filter(file => file.endsWith(".sql"))
    .sort();

  for (const filename of files) {
    await withTransaction(async client => {
      await client.query(
        "SELECT pg_advisory_xact_lock(902001)"
      );

      const existing = await client.query(
        "SELECT filename FROM schema_migrations WHERE filename = $1",
        [filename]
      );

      if (existing.rowCount) {
        console.log(`Skipped: ${filename}`);
        return;
      }

      const sql = fs.readFileSync(
        path.join(directory, filename),
        "utf8"
      );

      await client.query(sql);

      await client.query(
        "INSERT INTO schema_migrations(filename) VALUES ($1)",
        [filename]
      );

      console.log(`Applied: ${filename}`);
    });
  }

  console.log("FinCore migrations completed.");
}

migrate()
  .catch(error => {
    console.error("Migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
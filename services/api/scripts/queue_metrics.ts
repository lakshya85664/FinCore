import { pool } from "../src/config/db";

import {
  createPaymentQueue,
} from "../src/queues/payment-queue";


async function main() {

  const { queue, connection } =
    createPaymentQueue();

  connection.on("error", () => {});

  try {

    await queue.waitUntilReady();

    const queueCounts =
      await queue.getJobCounts(
        "waiting",
        "active",
        "completed",
        "failed",
        "delayed",
        "paused"
      );

    const outbox = await pool.query(`
      SELECT
        status,
        COUNT(*)::integer AS count
      FROM payment_outbox
      GROUP BY status
      ORDER BY status
    `);

    const events = await pool.query(`
      SELECT
        status,
        COUNT(*)::integer AS count
      FROM provider_events
      GROUP BY status
      ORDER BY status
    `);

    const unresolved = await pool.query(`
      SELECT COUNT(*)::integer AS count
      FROM provider_events
      WHERE status = 'received'
    `);

    const ledger = await pool.query(`
      SELECT COALESCE(SUM(
        CASE
          WHEN direction = 'debit'
            THEN -amount_minor
          ELSE amount_minor
        END
      ), 0) AS difference
      FROM ledger_entries
    `);

    const duplicates = await pool.query(`
      SELECT payment_intent_id
      FROM settlements
      GROUP BY payment_intent_id
      HAVING COUNT(*) > 1
    `);

    console.log(JSON.stringify({

      project: "FinCore",

      queue: queue.name,

      queueCounts,

      outbox: outbox.rows,

      providerEvents: events.rows,

      unresolvedEvents:
        unresolved.rows[0].count,

      duplicateSettlements:
        duplicates.rowCount,

      ledgerDifferenceMinor:
        Number(ledger.rows[0].difference),

      generatedAt:
        new Date().toISOString(),

    }, null, 2));

  } finally {

    await queue.close();

    connection.disconnect();
  }
}


main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
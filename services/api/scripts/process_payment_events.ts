import { pool } from "../src/config/db";
import { env } from "../src/config/env";

import {
  processPaymentEvent,
} from "../src/services/settlement-service";


async function main() {

  if (env.APP_ENV !== "development") {
    throw new Error(
      "Manual processing requires development mode"
    );
  }

  const result = await pool.query(`
    SELECT id
    FROM provider_events
    WHERE status = 'received'
    ORDER BY created_at, id
    LIMIT 100
  `);

  let processed = 0;
  let failed = 0;

  for (const row of result.rows) {
    try {
      const outcome =
        await processPaymentEvent(row.id);

      console.log(JSON.stringify({
        providerEventId: row.id,
        ...outcome,
      }));

      processed++;

    } catch (error) {

      console.error(JSON.stringify({
        providerEventId: row.id,
        status: "retry_required",
        errorType:
          error instanceof Error
            ? error.name
            : "UnknownError",
      }));

      failed++;
    }
  }

  console.log(JSON.stringify({
    total: result.rows.length,
    processed,
    failed,
  }, null, 2));

  if (failed > 0) {
    process.exitCode = 1;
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
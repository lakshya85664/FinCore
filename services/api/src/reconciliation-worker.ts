import { pool } from "./config/db";

import {
  notificationConfig as config,
} from "./config/notification";

import {
  reconcileTenant,
} from "./services/reconciliation-service";


async function main() {

  if (!config.RECONCILIATION_ENABLED) {

    console.log("Reconciliation disabled");

    await pool.end();

    return;
  }

  const once = process.argv.includes("--once");

  let stopping = false;

  let timer: ReturnType<typeof setTimeout>;

  let currentRun: Promise<void> = Promise.resolve();


  async function run() {

    try {

      const tenants = await pool.query(`
        SELECT DISTINCT tenant_id
        FROM payment_intents
        ORDER BY tenant_id
      `);

      for (const tenant of tenants.rows) {

        if (stopping) {
          break;
        }

        const result = await reconcileTenant(
          tenant.tenant_id
        );

        console.log(JSON.stringify({

          event: "RECONCILIATION_COMPLETED",

          runId: result.runId,

          tenantId: result.tenantId,

          status: result.status,

          checkedCount: result.checkedCount,

          exceptionCount: result.exceptionCount,
        }));
      }

    } catch {

      console.error("RECONCILIATION_RUN_FAILED");

      if (once) {
        process.exitCode = 1;
      }

    } finally {

      if (!stopping && !once) {

        timer = setTimeout(
          startRun,
          config.RECONCILIATION_INTERVAL_MS
        );
      }
    }
  }


  function startRun() {

    currentRun = run();
  }


  async function shutdown() {

    if (stopping) {
      return;
    }

    stopping = true;

    clearTimeout(timer);

    await currentRun;

    await pool.end();

    console.log("Reconciliation worker stopped");
  }

  process.once("SIGINT", () => {
    void shutdown();
  });

  process.once("SIGTERM", () => {
    void shutdown();
  });

  startRun();

  if (once) {

    await currentRun;

    await pool.end();
  }
}


main().catch(error => {

  console.error(error);

  process.exitCode = 1;
});
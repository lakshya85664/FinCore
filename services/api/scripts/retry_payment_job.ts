import { z } from "zod";

import { env } from "../src/config/env";
import { pool } from "../src/config/db";

import {
  createPaymentQueue,
  paymentJobId,
} from "../src/queues/payment-queue";


async function main() {

  if (env.APP_ENV !== "development") {
    throw new Error(
      "Manual retry requires development mode"
    );
  }

  const providerEventId =
    z.string().uuid().parse(
      process.argv[2]
    );

  const { queue, connection } =
    createPaymentQueue();

  connection.on("error", () => {});

  try {

    await queue.waitUntilReady();

    const result = await pool.query(`
      SELECT status
      FROM provider_events
      WHERE id = $1
    `, [providerEventId]);

    if (
      result.rows[0]?.status !== "received"
    ) {
      throw new Error(
        "Only unresolved events may be retried"
      );
    }

    const job = await queue.getJob(
      paymentJobId(providerEventId)
    );

    if (!job) {

      await pool.query(`
        UPDATE payment_outbox
        SET status = 'pending',
            published_at = NULL
        WHERE aggregate_id = $1
          AND topic = 'payment.settlement'
      `, [providerEventId]);

      console.log(JSON.stringify({
        providerEventId,
        status: "publication_requeued",
      }));

      return;
    }

    if (await job.getState() !== "failed") {
      throw new Error(
        "Only failed jobs may be manually retried"
      );
    }

    await job.retry("failed");

    console.log(JSON.stringify({
      providerEventId,
      status: "job_retried",
    }));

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
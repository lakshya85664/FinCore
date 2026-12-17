import { Queue } from "bullmq";

import { withTransaction } from "../config/db";
import { workerConfig } from "../config/worker";

import {
  PaymentJobData,
  paymentJobSchema,
  paymentJobId,
} from "./payment-queue";


export async function dispatchPaymentOutbox(
  queue: Queue<PaymentJobData>
) {

  let published = 0;
  let failed = 0;

  for (
    let index = 0;
    index < workerConfig.PAYMENT_OUTBOX_BATCH_SIZE;
    index++
  ) {

    const result = await withTransaction(
      async client => {

        const selected = await client.query(`
          SELECT *
          FROM payment_outbox
          WHERE status = 'pending'
            AND topic = 'payment.settlement'
          ORDER BY created_at, id
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `);

        const row = selected.rows[0];

        if (!row) {
          return "empty";
        }

        try {

          const data = paymentJobSchema.parse(
            row.payload
          );

          if (
            data.providerEventId !==
            row.aggregate_id
          ) {
            throw new Error(
              "Outbox aggregate mismatch"
            );
          }

          await queue.add(
            "settle-payment",
            data,
            {
              jobId: paymentJobId(
                data.providerEventId
              ),
            }
          );

        } catch (error) {

          await client.query(`
            UPDATE payment_outbox
            SET attempts = attempts + 1
            WHERE id = $1
          `, [row.id]);

          console.error(JSON.stringify({
            level: "error",
            event: "OUTBOX_PUBLISH_FAILED",
            outboxId: row.id,
            errorType:
              error instanceof Error
                ? error.name
                : "UnknownError",
          }));

          return "failed";
        }

        await client.query(`
          UPDATE payment_outbox
          SET status = 'published',
              attempts = attempts + 1,
              published_at = NOW()
          WHERE id = $1
        `, [row.id]);

        return "published";
      }
    );

    if (result === "empty") {
      break;
    }

    if (result === "failed") {
      failed++;
      break;
    }

    published++;
  }

  return {
    published,
    failed,
  };
}
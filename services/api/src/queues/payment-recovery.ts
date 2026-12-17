import { Queue } from "bullmq";

import { pool } from "../config/db";

import {
  PaymentJobData,
  paymentJobId,
} from "./payment-queue";


export async function recoverMissingPaymentJobs(
  queue: Queue<PaymentJobData>
) {

  const result = await pool.query(`
    SELECT
      po.id AS outbox_id,
      pe.id AS provider_event_id
    FROM payment_outbox po
    JOIN provider_events pe
      ON pe.id = po.aggregate_id
    WHERE po.topic = 'payment.settlement'
      AND po.status = 'published'
      AND pe.status = 'received'
      AND po.published_at <
          NOW() - INTERVAL '30 seconds'
    ORDER BY po.published_at
    LIMIT 100
  `);

  let recovered = 0;
  let failedJobs = 0;

  for (const row of result.rows) {

    const job = await queue.getJob(
      paymentJobId(
        row.provider_event_id
      )
    );

    if (!job) {

      const updated = await pool.query(`
        UPDATE payment_outbox po
        SET status = 'pending',
            published_at = NULL
        WHERE po.id = $1
          AND po.status = 'published'
          AND EXISTS (
            SELECT 1
            FROM provider_events pe
            WHERE pe.id = po.aggregate_id
              AND pe.status = 'received'
          )
      `, [row.outbox_id]);

      recovered += updated.rowCount ?? 0;

      continue;
    }

    if (await job.getState() === "failed") {
      failedJobs++;
    }
  }

  return {
    recovered,
    failedJobs,
  };
}
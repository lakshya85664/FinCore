import { Worker } from "bullmq";

import { pool } from "../config/db";
import { workerConfig } from "../config/worker";

import {
  PAYMENT_QUEUE_NAME,
  PaymentJobData,
  paymentJobSchema,
} from "../queues/payment-queue";

import {
  createWorkerConnection,
} from "../queues/connection";

import {
  processPaymentEvent,
} from "../services/settlement-service";


export function createPaymentWorker() {

  const connection =
    createWorkerConnection();

  const worker = new Worker<PaymentJobData>(
    PAYMENT_QUEUE_NAME,

    async job => {

      const data = paymentJobSchema.parse(
        job.data
      );

      const startedAt = Date.now();

      try {

        const result =
          await processPaymentEvent(
            data.providerEventId
          );

        console.log(JSON.stringify({
          level: "info",
          event: "PAYMENT_JOB_PROCESSED",
          jobId: job.id,
          providerEventId:
            data.providerEventId,
          status: result.status,
          replayed: result.replayed,
          latencyMs:
            Date.now() - startedAt,
        }));

        return result;

      } catch (error) {

        await pool.query(`
          UPDATE provider_events
          SET attempts = attempts + 1,
              last_error = $2
          WHERE id = $1
            AND status = 'received'
        `, [
          data.providerEventId,
          "SETTLEMENT_PROCESSING_FAILED",
        ]);

        throw error;
      }
    },

    {
      connection,

      concurrency:
        workerConfig.PAYMENT_WORKER_CONCURRENCY,
    }
  );


  worker.on("completed", job => {

    console.log(JSON.stringify({
      level: "info",
      event: "PAYMENT_JOB_COMPLETED",
      jobId: job.id,
      attemptsMade: job.attemptsMade,
    }));
  });


  worker.on("failed", (job, error) => {

    const exhausted = job
      ? job.attemptsMade >=
        (job.opts.attempts ?? 1)
      : false;

    console.error(JSON.stringify({
      level: "error",

      event: exhausted
        ? "PAYMENT_JOB_RETRIES_EXHAUSTED"
        : "PAYMENT_JOB_FAILED",

      jobId: job?.id,

      attemptsMade:
        job?.attemptsMade,

      errorType: error.name,
    }));
  });


  worker.on("error", error => {

    console.error(JSON.stringify({
      level: "error",
      event: "PAYMENT_WORKER_ERROR",
      errorType: error.name,
    }));
  });


  connection.on("error", error => {

    console.error(JSON.stringify({
      level: "error",
      event: "WORKER_REDIS_ERROR",
      errorType: error.name,
    }));
  });


  return {
    worker,
    connection,
  };
}
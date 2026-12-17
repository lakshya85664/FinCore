import { pool } from "./config/db";

import {
  workerConfig,
} from "./config/worker";

import {
  createPaymentQueue,
} from "./queues/payment-queue";

import {
  dispatchPaymentOutbox,
} from "./queues/outbox-dispatcher";

import {
  recoverMissingPaymentJobs,
} from "./queues/payment-recovery";

import {
  createPaymentWorker,
} from "./workers/payment-worker";


async function main() {

  if (!workerConfig.PAYMENT_WORKER_ENABLED) {

    console.log(
      "FinCore payment worker disabled"
    );

    await pool.end();

    return;
  }

  const producer = createPaymentQueue();

  producer.connection.on("error", error => {

    console.error(JSON.stringify({
      level: "error",
      event: "PRODUCER_REDIS_ERROR",
      errorType: error.name,
    }));
  });

  producer.queue.on("error", error => {

    console.error(JSON.stringify({
      level: "error",
      event: "PAYMENT_QUEUE_ERROR",
      errorType: error.name,
    }));
  });

  const consumer = createPaymentWorker();

  let stopping = false;

  let timer:
    ReturnType<typeof setTimeout>
    | undefined;

  let currentPoll:
    Promise<void> | undefined;

  let lastRecovery = 0;


  async function poll() {

    if (stopping) {
      return;
    }

    try {

      if (
        producer.connection.status === "ready"
      ) {

        const result =
          await dispatchPaymentOutbox(
            producer.queue
          );

        if (
          result.published ||
          result.failed
        ) {

          console.log(JSON.stringify({
            level: "info",
            event: "OUTBOX_DISPATCH",
            ...result,
          }));
        }

        if (
          Date.now() - lastRecovery >= 30000
        ) {

          const recovery =
            await recoverMissingPaymentJobs(
              producer.queue
            );

          lastRecovery = Date.now();

          if (
            recovery.recovered ||
            recovery.failedJobs
          ) {

            console.log(JSON.stringify({
              level: "info",
              event: "PAYMENT_JOB_RECOVERY",
              ...recovery,
            }));
          }
        }
      }

    } catch (error) {

      console.error(JSON.stringify({
        level: "error",
        event: "OUTBOX_POLL_FAILED",
        errorType:
          error instanceof Error
            ? error.name
            : "UnknownError",
      }));

    } finally {

      if (!stopping) {

        timer = setTimeout(
          startPoll,
          workerConfig.PAYMENT_OUTBOX_POLL_MS
        );
      }
    }
  }


  function startPoll() {

    currentPoll = poll();
  }


  async function shutdown(
    signal: string
  ) {

    if (stopping) {
      return;
    }

    stopping = true;

    if (timer) {
      clearTimeout(timer);
    }

    console.log(JSON.stringify({
      event: "WORKER_SHUTDOWN",
      signal,
    }));

    try {

      await currentPoll;

      await consumer.worker.close();

      await producer.queue.close();

    } finally {

      consumer.connection.disconnect();

      producer.connection.disconnect();

      await pool.end();
    }

    console.log(
      "FinCore payment worker stopped"
    );
  }


  process.once("SIGINT", () => {

    void shutdown("SIGINT").catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
  });


  process.once("SIGTERM", () => {

    void shutdown("SIGTERM").catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
  });


  console.log(JSON.stringify({
    level: "info",
    event: "PAYMENT_WORKER_STARTED",

    concurrency:
      workerConfig.PAYMENT_WORKER_CONCURRENCY,

    pollIntervalMs:
      workerConfig.PAYMENT_OUTBOX_POLL_MS,

    maxAttempts:
      workerConfig.PAYMENT_JOB_MAX_ATTEMPTS,
  }));

  startPoll();
}


main().catch(error => {

  console.error(error);

  process.exitCode = 1;
});
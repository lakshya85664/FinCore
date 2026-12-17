import { Queue, Worker } from "bullmq";
import { z } from "zod";

import { pool } from "./config/db";

import {
  notificationConfig as config,
} from "./config/notification";

import {
  createProducerConnection,
  createWorkerConnection,
} from "./queues/connection";

import {
  deliverNotification,
} from "./services/notification-delivery";


const QUEUE_NAME = "fincore-notifications";

const jobSchema = z.object({
  notificationId: z.string().uuid(),
}).strict();

type NotificationJob = z.infer<typeof jobSchema>;


async function main() {

  if (!config.NOTIFICATION_ENABLED) {

    console.log("Notification worker disabled");

    await pool.end();

    return;
  }

  const producer = createProducerConnection();
  const consumer = createWorkerConnection();

  producer.on("error", () => {});
  consumer.on("error", () => {});

  const queue = new Queue<NotificationJob>(
    QUEUE_NAME,
    {
      connection: producer,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: {
          age: 86400,
          count: 1000,
        },
      },
    }
  );

  const worker = new Worker<NotificationJob>(

    QUEUE_NAME,

    async job => {

      const data = jobSchema.parse(job.data);

      const result = await deliverNotification(
        data.notificationId
      );

      console.log(JSON.stringify({
        event: "NOTIFICATION_JOB",
        notificationId: data.notificationId,
        ...result,
      }));

      return result;
    },

    {
      connection: consumer,

      concurrency:
        config.NOTIFICATION_WORKER_CONCURRENCY,
    }
  );

  queue.on("error", () => {
    console.error("NOTIFICATION_QUEUE_ERROR");
  });

  worker.on("error", () => {
    console.error("NOTIFICATION_WORKER_ERROR");
  });

  let stopping = false;

  let timer: ReturnType<typeof setTimeout>;

  let currentPoll: Promise<void>;


  async function poll() {

    if (stopping) {
      return;
    }

    try {

      if (producer.status !== "ready") {
        return;
      }

      // Recover interrupted mock deliveries.
      // External delivery outcomes may be ambiguous.

      await pool.query(`
        UPDATE notification_events
        SET status = CASE
              WHEN $1 = 'mock'
                AND attempts < $2
                THEN 'pending'
              ELSE 'failed'
            END,
            last_error = 'INTERRUPTED_DELIVERY',
            updated_at = NOW()
        WHERE status = 'processing'
          AND updated_at <
              NOW() - INTERVAL '5 minutes'
      `, [
        config.NOTIFICATION_PROVIDER,
        config.NOTIFICATION_MAX_ATTEMPTS,
      ]);

      const result = await pool.query(`
        SELECT id, attempts
        FROM notification_events
        WHERE status = 'pending'
          AND next_attempt_at <= NOW()
          AND attempts < $1
        ORDER BY created_at
        LIMIT $2
      `, [
        config.NOTIFICATION_MAX_ATTEMPTS,
        config.NOTIFICATION_BATCH_SIZE,
      ]);

      for (const row of result.rows) {

        await queue.add(
          "deliver-notification",
          {
            notificationId: row.id,
          },
          {
            jobId:
              `notification-${row.id}-${row.attempts}`,
          }
        );
      }

    } catch {

      console.error("NOTIFICATION_POLL_FAILED");

    } finally {

      if (!stopping) {

        timer = setTimeout(
          startPoll,
          config.NOTIFICATION_POLL_MS
        );
      }
    }
  }


  function startPoll() {

    currentPoll = poll();
  }


  async function shutdown() {

    if (stopping) {
      return;
    }

    stopping = true;

    clearTimeout(timer);

    try {

      await currentPoll;
      await worker.close();
      await queue.close();

    } finally {

      producer.disconnect();
      consumer.disconnect();

      await pool.end();
    }

    console.log("Notification worker stopped");
  }

  process.once("SIGINT", () => {
    void shutdown();
  });

  process.once("SIGTERM", () => {
    void shutdown();
  });

  console.log(JSON.stringify({

    event: "NOTIFICATION_WORKER_STARTED",

    provider: config.NOTIFICATION_PROVIDER,

    concurrency:
      config.NOTIFICATION_WORKER_CONCURRENCY,
  }));

  startPoll();
}


main().catch(error => {

  console.error(error);

  process.exitCode = 1;
});
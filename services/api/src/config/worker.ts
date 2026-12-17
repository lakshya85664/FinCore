import { z } from "zod";

import { env } from "./env";


const workerSchema = z.object({

  PAYMENT_WORKER_ENABLED: z.enum([
    "true",
    "false",
  ]).default("true")
    .transform(value => value === "true"),

  PAYMENT_WORKER_CONCURRENCY:
    z.coerce.number()
      .int()
      .min(1)
      .max(20)
      .default(4),

  PAYMENT_JOB_MAX_ATTEMPTS:
    z.coerce.number()
      .int()
      .min(1)
      .max(10)
      .default(5),

  PAYMENT_JOB_BACKOFF_MS:
    z.coerce.number()
      .int()
      .min(500)
      .max(60000)
      .default(2000),

  PAYMENT_OUTBOX_POLL_MS:
    z.coerce.number()
      .int()
      .min(500)
      .max(60000)
      .default(2000),

  PAYMENT_OUTBOX_BATCH_SIZE:
    z.coerce.number()
      .int()
      .min(1)
      .max(500)
      .default(50),

});


export const workerConfig = workerSchema.parse(
  process.env
);


export const workerRedisUrl = env.REDIS_URL;
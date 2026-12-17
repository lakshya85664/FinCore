import { Queue } from "bullmq";

import { z } from "zod";

import {
  workerConfig,
} from "../config/worker";

import {
  createProducerConnection,
} from "./connection";


export const PAYMENT_QUEUE_NAME =
  "fincore-payment-settlement";


export const paymentJobSchema = z.object({

  providerEventId: z.string().uuid(),

}).strict();


export type PaymentJobData =
  z.infer<typeof paymentJobSchema>;


export function createPaymentQueue() {

  const connection =
    createProducerConnection();

  const queue = new Queue<PaymentJobData>(
    PAYMENT_QUEUE_NAME,
    {
      connection,

      defaultJobOptions: {

        attempts:
          workerConfig.PAYMENT_JOB_MAX_ATTEMPTS,

        backoff: {
          type: "exponential",

          delay:
            workerConfig.PAYMENT_JOB_BACKOFF_MS,
        },

        removeOnComplete: {
          age: 86400,
          count: 10000,
        },

        removeOnFail: {
          age: 604800,
          count: 10000,
        },
      },
    }
  );

  return {
    queue,
    connection,
  };
}


export function paymentJobId(
  providerEventId: string
) {

  return `settlement-${providerEventId}`;
}
import "./env";
import { z } from "zod";

const schema = z.object({
  SIMULATION_MODE: z.literal("true"),

  PAYMENT_PROVIDER: z.enum([
    "mock",
    "stripe",
  ]).default("mock"),

  PAYMENT_WEBHOOK_SECRET:
    z.string().min(32),

  STRIPE_SECRET_KEY:
    z.string().default(""),

  STRIPE_WEBHOOK_SECRET:
    z.string().default(""),

  PAYMENT_INTENT_TTL_MINUTES:
    z.coerce.number().int().min(5).max(120)
      .default(30),

  PAYMENT_MAX_AMOUNT_MINOR:
    z.coerce.number().int().positive()
      .max(100000000)
      .default(10000000),

  PAYMENT_WEBHOOK_TOLERANCE_SECONDS:
    z.coerce.number().int().min(30).max(600)
      .default(300),

  QUEUE_PREFIX:
    z.string().regex(/^[a-zA-Z0-9_-]+$/)
      .default("fincore"),

  QUEUE_MAX_ATTEMPTS:
    z.coerce.number().int().min(1).max(10)
      .default(3),

  QUEUE_BACKOFF_MS:
    z.coerce.number().int().min(100)
      .default(1000),

  QUEUE_WORKER_CONCURRENCY:
    z.coerce.number().int().min(1).max(20)
      .default(4),

  NOTIFICATION_PROVIDER:
    z.enum(["mock", "sandbox"])
      .default("mock"),

  NOTIFICATION_FROM:
    z.string().default("no-reply@fincore.test"),

  NOTIFICATION_ENABLED:
    z.enum(["true", "false"]).default("true"),

  RECONCILIATION_ENABLED:
    z.enum(["true", "false"]).default("true"),
});

export const paymentConfig = schema.parse({
  ...process.env,

  SIMULATION_MODE:
    process.env.SIMULATION_MODE || "true",
});

if (paymentConfig.PAYMENT_PROVIDER === "stripe") {
  if (
    !/^(sk|rk)_test_/.test(
      paymentConfig.STRIPE_SECRET_KEY
    )
  ) {
    throw new Error(
      "FinCore requires Stripe test-mode credentials"
    );
  }

  if (
    !paymentConfig.STRIPE_WEBHOOK_SECRET
      .startsWith("whsec_")
  ) {
    throw new Error(
      "Stripe webhook secret is required"
    );
  }
}
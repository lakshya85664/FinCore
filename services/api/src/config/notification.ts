import { z } from "zod";

import "./env";


const booleanSetting = (
  defaultValue: "true" | "false"
) =>
  z.enum(["true", "false"])
    .default(defaultValue)
    .transform(value => value === "true");


const notificationSchema = z.object({

  NOTIFICATION_ENABLED:
    booleanSetting("true"),

  NOTIFICATION_PROVIDER:
    z.enum(["mock", "sandbox"])
      .default("mock"),

  NOTIFICATION_FROM:
    z.string()
      .email()
      .default("no-reply@fincore.test"),

  NOTIFICATION_EMAIL_ENABLED:
    booleanSetting("true"),

  NOTIFICATION_SMS_ENABLED:
    booleanSetting("true"),

  NOTIFICATION_WORKER_CONCURRENCY:
    z.coerce.number()
      .int()
      .min(1)
      .max(10)
      .default(2),

  NOTIFICATION_MAX_ATTEMPTS:
    z.coerce.number()
      .int()
      .min(1)
      .max(5)
      .default(3),

  NOTIFICATION_BACKOFF_MS:
    z.coerce.number()
      .int()
      .min(500)
      .max(60000)
      .default(2000),

  NOTIFICATION_POLL_MS:
    z.coerce.number()
      .int()
      .min(1000)
      .max(60000)
      .default(3000),

  NOTIFICATION_BATCH_SIZE:
    z.coerce.number()
      .int()
      .min(1)
      .max(200)
      .default(50),

  NOTIFICATION_TIMEOUT_MS:
    z.coerce.number()
      .int()
      .min(1000)
      .max(30000)
      .default(10000),

  SMTP_HOST:
    z.string().default(""),

  SMTP_PORT:
    z.coerce.number()
      .int()
      .min(1)
      .max(65535)
      .default(587),

  SMTP_USER:
    z.string().default(""),

  SMTP_PASSWORD:
    z.string().default(""),

  TWILIO_ACCOUNT_SID:
    z.string().default(""),

  TWILIO_AUTH_TOKEN:
    z.string().default(""),

  TWILIO_FROM_NUMBER:
    z.string().default(""),

  RECONCILIATION_ENABLED:
    booleanSetting("true"),

  RECONCILIATION_INTERVAL_MS:
    z.coerce.number()
      .int()
      .min(10000)
      .max(3600000)
      .default(60000),

  RECONCILIATION_STALE_EVENT_MINUTES:
    z.coerce.number()
      .int()
      .min(1)
      .max(1440)
      .default(5),

});


export const notificationConfig =
  notificationSchema.parse(process.env);
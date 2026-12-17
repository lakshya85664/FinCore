import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import twilio from "twilio";
import { z } from "zod";

import {
  notificationConfig as config,
} from "../config/notification";


export const notificationMessageSchema = z.object({

  channel: z.enum(["email", "sms"]),

  recipient: z.string().min(1).max(255),

  subject: z.string().min(1).max(150),

  text: z.string().min(1).max(2000),

  idempotencyKey: z.string().min(1).max(150),

}).strict();


export type NotificationMessage =
  z.infer<typeof notificationMessageSchema>;


export interface NotificationResult {

  provider: string;

  reference: string;

  simulated: boolean;
}


export async function sendMockNotification(
  input: NotificationMessage
): Promise<NotificationResult> {

  const message =
    notificationMessageSchema.parse(input);

  const reference = createHash("sha256")
    .update(message.idempotencyKey)
    .digest("hex")
    .slice(0, 32);

  return {
    provider: "mock",
    reference: `mock-notification-${reference}`,
    simulated: true,
  };
}


export async function sendNotification(
  input: NotificationMessage
): Promise<NotificationResult> {

  const message =
    notificationMessageSchema.parse(input);

  if (!config.NOTIFICATION_ENABLED) {
    throw new Error("NOTIFICATIONS_DISABLED");
  }

  if (
    message.channel === "email" &&
    !config.NOTIFICATION_EMAIL_ENABLED
  ) {
    throw new Error("EMAIL_DISABLED");
  }

  if (
    message.channel === "sms" &&
    !config.NOTIFICATION_SMS_ENABLED
  ) {
    throw new Error("SMS_DISABLED");
  }

  if (config.NOTIFICATION_PROVIDER === "mock") {

    return sendMockNotification(message);
  }

  if (message.channel === "email") {

    const recipient = z.string().email().parse(
      process.env.SANDBOX_EMAIL_RECIPIENT
    );

    if (
      !config.SMTP_HOST ||
      !config.SMTP_USER ||
      !config.SMTP_PASSWORD
    ) {
      throw new Error("SMTP_SANDBOX_NOT_CONFIGURED");
    }

    const transport = nodemailer.createTransport({

      host: config.SMTP_HOST,

      port: config.SMTP_PORT,

      secure: config.SMTP_PORT === 465,

      requireTLS: config.SMTP_PORT !== 465,

      auth: {
        user: config.SMTP_USER,
        pass: config.SMTP_PASSWORD,
      },

      connectionTimeout:
        config.NOTIFICATION_TIMEOUT_MS,

      greetingTimeout:
        config.NOTIFICATION_TIMEOUT_MS,

      socketTimeout:
        config.NOTIFICATION_TIMEOUT_MS,
    });

    const result = await transport.sendMail({

      from: config.NOTIFICATION_FROM,

      to: recipient,

      subject: `[FinCore Sandbox] ${message.subject}`,

      text: message.text,
    });

    if (!result.accepted.length) {
      throw new Error("SMTP_RECIPIENT_NOT_ACCEPTED");
    }

    return {
      provider: "smtp-sandbox",
      reference: result.messageId,
      simulated: false,
    };
  }

  const recipient = z.string()
    .regex(/^\+[1-9]\d{7,14}$/)
    .parse(process.env.SANDBOX_SMS_RECIPIENT);

  if (
    !config.TWILIO_ACCOUNT_SID ||
    !config.TWILIO_AUTH_TOKEN ||
    !config.TWILIO_FROM_NUMBER
  ) {
    throw new Error("SMS_SANDBOX_NOT_CONFIGURED");
  }

  const client = twilio(
    config.TWILIO_ACCOUNT_SID,
    config.TWILIO_AUTH_TOKEN,
    {
      timeout: config.NOTIFICATION_TIMEOUT_MS,
      autoRetry: false,
    }
  );

  const result = await client.messages.create({

    from: config.TWILIO_FROM_NUMBER,

    to: recipient,

    body: `[FinCore Sandbox] ${message.text}`,
  });

  return {
    provider: "twilio-sandbox",
    reference: result.sid,
    simulated: false,
  };
}
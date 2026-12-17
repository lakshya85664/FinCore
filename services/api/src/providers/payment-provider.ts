import { z } from "zod";

export interface CreatePaymentInput {
  paymentIntentId: string;
  amountMinor: number;
  currency: string;
}

export interface ProviderPayment {
  provider: "mock" | "stripe";
  providerReference: string;
  clientSecret: string | null;
}

export const paymentEventSchema = z.object({
  eventId: z.string().min(1).max(200),

  provider: z.enum([
    "mock",
    "stripe",
  ]),

  eventType: z.enum([
    "payment.succeeded",
    "payment.failed",
  ]),

  providerReference:
    z.string().min(1).max(200),

  paymentIntentId:
    z.string().uuid(),

  amountMinor:
    z.number().int().nonnegative().safe(),

  currency:
    z.string().regex(/^[A-Z]{3}$/),

  occurredAt:
    z.string().datetime(),
}).strict();

export type PaymentEvent =
  z.infer<typeof paymentEventSchema>;

export interface PaymentProvider {
  readonly name: "mock" | "stripe";

  createPayment(
    input: CreatePaymentInput
  ): Promise<ProviderPayment>;

  verifyWebhook(
    rawBody: Buffer,
    signature: string
  ): PaymentEvent | null;
}
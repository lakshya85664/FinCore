
import { z } from "zod";

const uuid = z.string().uuid();

const minorAmount = z.union([
  z.number().int().safe(),
  z.string().regex(/^-?\d+$/),
]).transform(Number).refine(
  Number.isSafeInteger,
  "Invalid monetary amount"
);

export const serviceWalletSchema = z.object({
  id: uuid,
  name: z.string(),
  currency: z.string(),
  balance_minor: minorAmount,
  status: z.string(),
});

export const paymentStatusSchema = z.enum([
  "creating",
  "pending",
  "processing",
  "succeeded",
  "failed",
  "expired",
  "cancelled",
]);

export const paymentSchema = z.object({
  id: uuid,
  walletId: uuid,
  amountMinor: minorAmount,
  currency: z.string(),
  provider: z.string(),
  providerReference: z.string().nullable(),
  status: paymentStatusSchema,
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const paymentCreationSchema = z.object({
  payment: paymentSchema,
  clientSecret: z.string().nullable(),
  replayed: z.boolean(),
});

export const statementEntrySchema = z.object({
  transaction_id: uuid,
  direction: z.enum(["debit", "credit"]),
  amount_minor: minorAmount,
  currency: z.string(),
  created_at: z.string(),
});

export const statementSchema = z.object({
  wallet: z.object({
    id: uuid,
    name: z.string(),
    balance_minor: minorAmount,
    currency: z.string(),
  }),
  entries: z.array(statementEntrySchema),
});

export const disputeSchema = z.object({
  id: uuid,
  transaction_id: uuid,
  reason: z.string(),
  status: z.enum([
    "open",
    "investigating",
    "resolved",
    "rejected",
  ]),
  resolution: z.string().nullable(),
  created_at: z.string(),
});

export const notificationSchema = z.object({
  id: uuid,
  payment_intent_id: uuid.nullable(),
  channel: z.enum(["email", "sms"]),
  event_type: z.string(),
  status: z.enum([
    "pending",
    "processing",
    "sent",
    "failed",
  ]),
  created_at: z.string(),
  sent_at: z.string().nullable(),
});

export const serviceTransactionSchema = z.object({
  id: uuid,
  amount_minor: minorAmount,
  currency: z.string(),
  type: z.string(),
  status: z.string(),
  created_at: z.string(),
});

export type Payment = z.infer<typeof paymentSchema>;

export type Statement = z.infer<typeof statementSchema>;

export type Dispute = z.infer<typeof disputeSchema>;

export type Notification = z.infer<
  typeof notificationSchema
>;

export type ServiceWallet = z.infer<
  typeof serviceWalletSchema
>;

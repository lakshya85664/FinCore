
import { z } from "zod";

const id = z.string().uuid();

const minor = z.union([
  z.string().regex(/^\d+$/),
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
]).transform(String);

export const walletSchema = z.object({
  id,
  name: z.string(),
  currency: z.string().length(3),
  balance_minor: minor,
  status: z.enum(["active", "frozen", "closed"]),
  created_at: z.string(),
});

export const beneficiaryCreatedSchema = z.object({
  id,
  nickname: z.string(),
  wallet_id: id,
  created_at: z.string(),
});

export const beneficiarySchema =
  beneficiaryCreatedSchema.extend({
    currency: z.string().length(3),
  });

export const transactionSchema = z.object({
  id,
  source_wallet_id: id,
  destination_wallet_id: id,
  amount_minor: minor,
  currency: z.string().length(3),

  type: z.enum([
    "transfer",
    "funding",
    "refund",
    "reversal",
  ]),

  status: z.enum([
    "pending",
    "completed",
    "failed",
    "reversed",
  ]),

  created_at: z.string(),
});

export const transferResultSchema = z.object({
  transaction: transactionSchema,
  replayed: z.boolean(),
});

export type Wallet = z.infer<typeof walletSchema>;

export type Beneficiary =
  z.infer<typeof beneficiarySchema>;

export type Transaction =
  z.infer<typeof transactionSchema>;

export type TransferResult =
  z.infer<typeof transferResultSchema>;

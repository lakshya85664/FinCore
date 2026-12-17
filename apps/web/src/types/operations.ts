
import { z } from "zod";
import { disputeSchema } from "@/types/services";
import type { Role } from "@/types/auth";

const uuid = z.string().uuid();

export const integerSchema = z.union([
  z.number().int().safe(),
  z.string().regex(/^-?\d+$/),
]).transform(Number).refine(Number.isSafeInteger);

export const countSchema = integerSchema.refine(
  value => value >= 0
);

export const operationsSummarySchema = z.object({
  wallets: countSchema,
  transactions: countSchema,
  open_disputes: countSchema,
  risk_alerts: countSchema,
  ledger_difference_minor: integerSchema,
});

export const notificationSummarySchema = z.object({
  channel: z.enum(["email", "sms"]),
  status: z.enum([
    "pending",
    "processing",
    "sent",
    "failed",
  ]),
  count: countSchema,
});

export const reconciliationRunSchema = z.object({
  id: uuid,
  status: z.enum(["matched", "review_required"]),
  checked_count: countSchema,
  exception_count: countSchema,
  created_at: z.string(),
});

export const findingTypeSchema = z.enum([
  "SETTLEMENT_MISMATCH",
  "MISSING_SUCCESSFUL_SETTLEMENT",
  "INVALID_SETTLEMENT_LEDGER",
  "STALE_PROVIDER_EVENT",
  "PROVIDER_EVENT_REVIEW_REQUIRED",
]);

export const reconciliationFindingSchema = z.object({
  id: uuid,
  payment_intent_id: uuid,
  finding_type: findingTypeSchema,
  expected_minor: integerSchema.nullable(),
  received_minor: integerSchema.nullable(),
  created_at: z.string(),
});

export const auditEventSchema = z.object({
  id: uuid,
  tenant_id: uuid.nullable(),
  actor_id: uuid.nullable(),
  action: z.string(),
  resource_type: z.string(),
  resource_id: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});

export const supportDisputeSchema = disputeSchema.extend({
  user_id: uuid,
  tenant_id: uuid,
});

export const updateDisputeSchema = z.object({
  status: z.enum([
    "investigating",
    "resolved",
    "rejected",
  ]),
  resolution: z.string().trim().min(5).max(1000),
}).strict();

export const OPERATIONS_ROLES: Role[] = [
  "operations_analyst",
  "finance_admin",
  "platform_admin",
];

export const SUPPORT_ROLES: Role[] = [
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin",
];

export const AUDIT_ROLES: Role[] = [
  "finance_admin",
  "platform_admin",
];

export function canUpdateDispute(
  role: Role,
  status: string
) {
  return (
    ["support_agent", "platform_admin"].includes(role) &&
    ["open", "investigating"].includes(status)
  );
}

export type OperationsSummary = z.infer<
  typeof operationsSummarySchema
>;

export type ReconciliationRun = z.infer<
  typeof reconciliationRunSchema
>;

export type ReconciliationFinding = z.infer<
  typeof reconciliationFindingSchema
>;

export type AuditEvent = z.infer<
  typeof auditEventSchema
>;

export type SupportDispute = z.infer<
  typeof supportDisputeSchema
>;

export type UpdateDisputeInput = z.infer<
  typeof updateDisputeSchema
>;

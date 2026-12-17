import { z } from "zod";

export const agentStateSchema = z.enum([
  "created",
  "investigating",
  "awaiting_approval",
  "approved",
  "rejected",
  "completed",
  "failed",
]);

export const toolNameSchema = z.enum([
  "inspect_transaction",
  "evaluate_refund",
  "execute_refund",
]);

export const transactionSnapshotSchema = z.object({
  transaction_id: z.string().uuid(),
  amount_minor: z.number().int().positive(),
  currency: z.string().length(3),
  transaction_type: z.string(),
  status: z.string(),
  already_reversed: z.boolean(),
});

export const refundEvaluationSchema = z.object({
  eligible: z.boolean(),
  reason: z.string(),
  requires_human_approval: z.literal(true),
});

export const proposedActionSchema = z.object({
  tool: z.literal("execute_refund"),
  transaction_id: z.string().uuid(),
  amount_minor: z.number().int().positive(),
  currency: z.string().length(3),
  requires_human_approval: z.literal(true),
});

export const approvalSchema = z.object({
  id: z.string().uuid(),
  agent_run_id: z.string().uuid(),
  proposed_action: proposedActionSchema,
  status: z.enum([
    "pending",
    "approved",
    "rejected",
  ]),
  reviewer_id: z.string().uuid().nullable(),
  reviewed_at: z.string().nullable(),
  created_at: z.string(),
});

export const checkpointSchema = z.object({
  transactionId: z.string().uuid(),
  maxSteps: z.number().int().min(1).max(10),
  transaction: transactionSnapshotSchema,
  steps: z.array(toolNameSchema).max(10),
  evaluation: refundEvaluationSchema.optional(),
  proposedAction: proposedActionSchema
    .nullable()
    .optional(),
  refundTransactionId: z.string().uuid().optional(),
  executedBy: z.string().uuid().optional(),
  executedAt: z.string().optional(),
});

export const agentRunSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  user_id: z.string().uuid(),
  workflow: z.literal("financial_refund_v1"),
  state: agentStateSchema,
  checkpoint: checkpointSchema,
  step_count: z.number().int().min(0).max(10),
  idempotency_key: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  approval: approvalSchema.nullable(),
});

export const startAgentSchema = z.object({
  transactionId: z.string().uuid(),
  maxSteps: z.number().int().min(1).max(10),
}).strict();

export const reviewAgentSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  confirmationPassword: z.string().min(1).max(72),
}).strict();

export const executeAgentSchema = z.object({
  confirmationPassword: z.string().min(1).max(72),
}).strict();

export type AgentRun = z.infer<typeof agentRunSchema>;

export type AgentState = z.infer<
  typeof agentStateSchema
>;

export type StartAgentInput = z.infer<
  typeof startAgentSchema
>;

export type ReviewAgentInput = z.infer<
  typeof reviewAgentSchema
>;

export const agentStateLabels: Record<
  AgentState,
  string
> = {
  created: "Created",
  investigating: "Investigating",
  awaiting_approval: "Awaiting human approval",
  approved: "Approved",
  rejected: "Rejected",
  completed: "Completed",
  failed: "Failed",
};

export const toolLabels: Record<
  z.infer<typeof toolNameSchema>,
  string
> = {
  inspect_transaction: "Inspect transaction",
  evaluate_refund: "Evaluate refund eligibility",
  execute_refund: "Execute approved refund",
};
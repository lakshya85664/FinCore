import { z } from "zod";

export const assistantQuestionSchema = z.object({
  question: z.string().trim().min(3).max(2000),
}).strict();

export const assistantStatusSchema = z.enum([
  "answered",
  "insufficient_context",
  "refused",
  "fallback",
  "disabled",
]);

export const citationSchema = z.object({
  document_id: z.string().uuid(),
  chunk_id: z.string().uuid(),
  title: z.string(),
  source_reference: z.string(),
  similarity_score: z.number(),
});

export const tokenUsageSchema = z.object({
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative(),
  estimated: z.boolean(),
});

export const assistantResponseSchema = z.object({
  correlation_id: z.string().uuid(),
  answer: z.string().min(1).max(6000),
  status: assistantStatusSchema,
  citations: z.array(citationSchema).max(5),
  provider: z.string(),
  model: z.string(),
  prompt_version: z.string(),
  latency_ms: z.number().int().nonnegative(),
  token_usage: tokenUsageSchema,
  requires_human_review: z.boolean(),
  fallback_used: z.boolean(),
  simulation: z.boolean(),
  disclaimer: z.string(),
});

export type AssistantResponse = z.infer<
  typeof assistantResponseSchema
>;

export type AssistantStatus = z.infer<
  typeof assistantStatusSchema
>;

export type AssistantFeedback =
  | "helpful"
  | "unhelpful";

export type ChatExchange = {
  id: string;
  question: string;
  createdAt: string;
  response?: AssistantResponse;
  error?: string;
  cancelled?: boolean;
  feedback?: AssistantFeedback;
};

export const assistantStatusLabels: Record<
  AssistantStatus,
  string
> = {
  answered: "Answered",
  insufficient_context: "Insufficient context",
  refused: "Request refused",
  fallback: "Fallback response",
  disabled: "Assistant disabled",
};
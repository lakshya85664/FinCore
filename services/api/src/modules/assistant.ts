import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { env } from "../config/env";
import { authenticate } from "../middleware/auth";

import {
  AppError,
  asyncHandler,
} from "../utils/errors";


export const assistantRouter = Router();


const questionSchema = z.object({
  question: z.string()
    .trim()
    .min(3)
    .max(2000),
}).strict();


const responseSchema = z.object({
  correlation_id: z.string().uuid(),

  answer: z.string().min(1).max(6000),

  status: z.enum([
    "answered",
    "insufficient_context",
    "refused",
    "fallback",
    "disabled",
  ]),

  citations: z.array(
    z.object({
      document_id: z.string().uuid(),
      chunk_id: z.string().uuid(),
      title: z.string(),
      source_reference: z.string(),
      similarity_score: z.number(),
    })
  ).max(5),

  provider: z.string(),
  model: z.string(),
  prompt_version: z.string(),

  latency_ms: z.number().int().nonnegative(),

  token_usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
    total_tokens: z.number().int().nonnegative(),
    estimated: z.boolean(),
  }),

  requires_human_review: z.boolean(),
  fallback_used: z.boolean(),
  simulation: z.boolean(),
  disclaimer: z.string(),
});


const assistantLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.id,
});


function analyticsUrl(): string {
  const configured =
    process.env.ANALYTICS_URL
    || "http://analytics:8000";

  if (process.env.RUNNING_IN_DOCKER === "true") {
    return configured.replace(/\/+$/, "");
  }

  return configured
    .replace(
      "http://analytics:8000",
      `http://127.0.0.1:${
        process.env.ANALYTICS_PORT || "8100"
      }`
    )
    .replace(/\/+$/, "");
}


assistantRouter.post(
  "/assistant/chat",

  authenticate,

  assistantLimiter,

  asyncHandler(async (req, res) => {
    const input = questionSchema.parse(req.body);

    const user = req.user!;

    const correlationId = randomUUID();

    let response: Response;

    try {
      response = await fetch(
        `${analyticsUrl()}/v1/assistant/chat`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
            "X-Internal-Token":
              env.INTERNAL_SERVICE_TOKEN,
          },

          body: JSON.stringify({
            tenant_id: user.tenantId,
            user_id: user.id,
            role: user.role,
            question: input.question,
            correlation_id: correlationId,
          }),

          signal: AbortSignal.timeout(30_000),

          redirect: "error",
        }
      );

    } catch {
      throw new AppError(
        503,
        "AI_UNAVAILABLE",
        "Financial assistant is temporarily unavailable"
      );
    }

    if (response.status === 403) {
      throw new AppError(
        403,
        "AI_ACCESS_DENIED",
        "Assistant access denied"
      );
    }

    if (!response.ok) {
      throw new AppError(
        503,
        "AI_UNAVAILABLE",
        "Financial assistant is temporarily unavailable"
      );
    }

    let parsed: z.infer<typeof responseSchema>;

    try {
      parsed = responseSchema.parse(
        await response.json()
      );

      if (
        parsed.correlation_id !== correlationId
      ) {
        throw new Error("Correlation mismatch");
      }

    } catch {
      throw new AppError(
        502,
        "INVALID_AI_RESPONSE",
        "Invalid financial assistant response"
      );
    }

    res.json({
      success: true,
      data: parsed,
    });
  })
);
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { pool } from "../config/db";

import {
  authenticate,
  requireRoles,
} from "../middleware/auth";

import {
  AppError,
  asyncHandler,
} from "../utils/errors";

import {
  startAgentRun,
  getAgentRun,
  resumePlanning,
  reviewAgentRun,
  executeAgentRun,
} from "./agent-workflow";


export const agentsRouter = Router();


const uuidSchema = z.string().uuid();

const startSchema = z.object({
  transactionId: uuidSchema,

  maxSteps: z.number()
    .int()
    .min(1)
    .max(10)
    .default(5),
}).strict();


const reviewSchema = z.object({
  decision: z.enum([
    "approved",
    "rejected",
  ]),

  confirmationPassword: z.string()
    .min(1)
    .max(72),
}).strict();


const executeSchema = z.object({
  confirmationPassword: z.string()
    .min(1)
    .max(72),
}).strict();


async function confirmPassword(
  userId: string,
  password: string
) {
  const result = await pool.query(`
    SELECT password_hash
    FROM users
    WHERE id = $1
      AND active = TRUE
  `, [userId]);

  if (
    !result.rowCount ||
    !await bcrypt.compare(
      password,
      result.rows[0].password_hash
    )
  ) {
    throw new AppError(
      403,
      "CONFIRMATION_FAILED",
      "Password confirmation failed"
    );
  }
}


agentsRouter.post(
  "/agents/runs",

  authenticate,

  asyncHandler(async (req, res) => {
    const input = startSchema.parse(req.body);

    const idempotencyKey = z.string()
      .min(8)
      .max(150)
      .parse(req.get("Idempotency-Key"));

    const data = await startAgentRun(
      req.user!,
      {
        ...input,
        idempotencyKey,
      }
    );

    res.json({
      success: true,
      data,
    });
  })
);


agentsRouter.get(
  "/agents/runs/:id",

  authenticate,

  asyncHandler(async (req, res) => {
    const data = await getAgentRun(
      req.user!,
      uuidSchema.parse(req.params.id)
    );

    res.json({
      success: true,
      data,
    });
  })
);


agentsRouter.post(
  "/agents/runs/:id/resume",

  authenticate,

  asyncHandler(async (req, res) => {
    const data = await resumePlanning(
      req.user!,
      uuidSchema.parse(req.params.id)
    );

    res.json({
      success: true,
      data,
    });
  })
);


agentsRouter.post(
  "/agents/runs/:id/review",

  authenticate,

  requireRoles(
    "finance_admin",
    "platform_admin"
  ),

  asyncHandler(async (req, res) => {
    const input = reviewSchema.parse(req.body);

    await confirmPassword(
      req.user!.id,
      input.confirmationPassword
    );

    const data = await reviewAgentRun(
      req.user!,
      uuidSchema.parse(req.params.id),
      input.decision
    );

    res.json({
      success: true,
      data,
    });
  })
);


agentsRouter.post(
  "/agents/runs/:id/execute",

  authenticate,

  requireRoles(
    "finance_admin",
    "platform_admin"
  ),

  asyncHandler(async (req, res) => {
    const input = executeSchema.parse(req.body);

    await confirmPassword(
      req.user!.id,
      input.confirmationPassword
    );

    const data = await executeAgentRun(
      req.user!,
      uuidSchema.parse(req.params.id)
    );

    res.json({
      success: true,
      data,
    });
  })
);
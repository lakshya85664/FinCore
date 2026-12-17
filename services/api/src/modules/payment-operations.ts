import { Router } from "express";
import { z } from "zod";

import { pool } from "../config/db";

import {
  authenticate,
  requireRoles,
} from "../middleware/auth";

import {
  asyncHandler,
} from "../utils/errors";


export const paymentOperationsRouter = Router();


const paginationSchema = z.object({

  limit: z.coerce.number()
    .int()
    .min(1)
    .max(100)
    .default(20),

  offset: z.coerce.number()
    .int()
    .min(0)
    .max(100000)
    .default(0),
});


paymentOperationsRouter.get(

  "/notifications",

  authenticate,

  asyncHandler(async (req, res) => {

    const pagination =
      paginationSchema.parse(req.query);

    const result = await pool.query(`
      SELECT
        id,
        payment_intent_id,
        channel,
        event_type,
        status,
        created_at,
        sent_at
      FROM notification_events
      WHERE tenant_id = $1
        AND user_id = $2
      ORDER BY created_at DESC, id
      LIMIT $3 OFFSET $4
    `, [
      req.user!.tenantId,
      req.user!.id,
      pagination.limit,
      pagination.offset,
    ]);

    res.json({
      success: true,
      data: result.rows,
    });
  })
);


paymentOperationsRouter.get(

  "/operations/payment-reconciliation",

  authenticate,

  requireRoles(
    "operations_analyst",
    "finance_admin",
    "platform_admin"
  ),

  asyncHandler(async (req, res) => {

    const pagination =
      paginationSchema.parse(req.query);

    const result = await pool.query(`
      SELECT
        id,
        status,
        checked_count,
        exception_count,
        created_at
      FROM reconciliation_runs
      WHERE tenant_id = $1
      ORDER BY created_at DESC, id
      LIMIT $2 OFFSET $3
    `, [
      req.user!.tenantId,
      pagination.limit,
      pagination.offset,
    ]);

    res.json({
      success: true,
      data: result.rows,
    });
  })
);


paymentOperationsRouter.get(

  "/operations/payment-reconciliation/:id/findings",

  authenticate,

  requireRoles(
    "operations_analyst",
    "finance_admin",
    "platform_admin"
  ),

  asyncHandler(async (req, res) => {

    const runId =
      z.string().uuid().parse(req.params.id);

    const pagination =
      paginationSchema.parse(req.query);

    const result = await pool.query(`
      SELECT
        f.id,
        f.payment_intent_id,
        f.finding_type,
        f.expected_minor,
        f.received_minor,
        f.created_at
      FROM reconciliation_findings f
      JOIN reconciliation_runs r
        ON r.id = f.run_id
      WHERE r.tenant_id = $1
        AND r.id = $2
      ORDER BY f.created_at DESC, f.id
      LIMIT $3 OFFSET $4
    `, [
      req.user!.tenantId,
      runId,
      pagination.limit,
      pagination.offset,
    ]);

    res.json({
      success: true,
      data: result.rows,
    });
  })
);


paymentOperationsRouter.get(

  "/operations/notification-summary",

  authenticate,

  requireRoles(
    "operations_analyst",
    "finance_admin",
    "platform_admin"
  ),

  asyncHandler(async (req, res) => {

    const result = await pool.query(`
      SELECT
        channel,
        status,
        COUNT(*)::integer AS count
      FROM notification_events
      WHERE tenant_id = $1
      GROUP BY channel, status
      ORDER BY channel, status
    `, [req.user!.tenantId]);

    res.json({
      success: true,
      data: result.rows,
    });
  })
);
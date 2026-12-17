import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";

import { paymentConfig } from "../config/payment";

import {
  authenticate,
  requireRoles,
} from "../middleware/auth";

import { asyncHandler } from "../utils/errors";

import {
  createPaymentIntent,
  getPaymentIntent,
  listPaymentIntents,
} from "../services/payment-service";


export const paymentsRouter = Router();


const paymentSchema = z.object({
  walletId: z.string().uuid(),

  amountMinor:
    z.number()
      .int()
      .positive()
      .max(paymentConfig.PAYMENT_MAX_AMOUNT_MINOR),
}).strict();


const idempotencySchema =
  z.string().trim().min(8).max(150);


const paginationSchema = z.object({
  limit:
    z.coerce.number()
      .int().min(1).max(100).default(20),

  offset:
    z.coerce.number()
      .int().min(0).max(100000).default(0),
});


const paymentLimiter = rateLimit({
  windowMs: 60000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => req.user!.id,
});


paymentsRouter.post(
  "/payments/intents",

  authenticate,

  requireRoles("customer"),

  paymentLimiter,

  asyncHandler(async (req, res) => {

    const input = paymentSchema.parse(
      req.body
    );

    const idempotencyKey =
      idempotencySchema.parse(
        req.get("Idempotency-Key")
      );

    const result = await createPaymentIntent(
      req.user!,
      {
        ...input,
        idempotencyKey,
      }
    );

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.status(
      result.replayed ? 200 : 201
    ).json({
      success: true,
      data: result,
    });
  })
);


paymentsRouter.get(
  "/payments/intents",

  authenticate,

  requireRoles("customer"),

  asyncHandler(async (req, res) => {

    const pagination =
      paginationSchema.parse(req.query);

    const payments = await listPaymentIntents(
      req.user!,
      pagination.limit,
      pagination.offset
    );

    res.json({
      success: true,
      data: payments,
      pagination,
    });
  })
);


paymentsRouter.get(
  "/payments/intents/:id",

  authenticate,

  requireRoles("customer"),

  asyncHandler(async (req, res) => {

    const paymentId =
      z.string().uuid().parse(req.params.id);

    const payment = await getPaymentIntent(
      req.user!,
      paymentId
    );

    res.json({
      success: true,
      data: payment,
    });
  })
);
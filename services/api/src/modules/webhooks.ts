import express, { Router } from "express";

import { z } from "zod";

import { paymentConfig } from "../config/payment";
import { getPaymentProvider } from "../providers";

import {
  AppError,
  asyncHandler,
} from "../utils/errors";

import {
  persistPaymentEvent,
} from "../services/webhook-service";


export const webhooksRouter = Router();


webhooksRouter.post(
  "/webhooks/:provider",

  express.raw({
    type: "application/json",
    limit: "100kb",
    inflate: false,
  }),

  asyncHandler(async (req, res) => {

    const providerName = z.enum([
      "mock",
      "stripe",
    ]).parse(req.params.provider);

    if (
      providerName !==
      paymentConfig.PAYMENT_PROVIDER
    ) {
      throw new AppError(
        404,
        "PROVIDER_DISABLED",
        "Payment provider is not enabled"
      );
    }

    if (!Buffer.isBuffer(req.body)) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_BODY",
        "Raw JSON webhook body required"
      );
    }

    const signature = req.get(
      providerName === "stripe"
        ? "Stripe-Signature"
        : "X-FinCore-Signature"
    );

    if (!signature) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Webhook signature required"
      );
    }

    const provider = getPaymentProvider(
      providerName
    );

    const event = provider.verifyWebhook(
      req.body,
      signature
    );

    if (!event) {
      res.status(200).json({
        success: true,
        data: {
          ignored: true,
        },
      });

      return;
    }

    const result = await persistPaymentEvent(
      event
    );

    res.status(
      result.duplicate ? 200 : 202
    ).json({
      success: true,
      data: result,
    });
  })
);
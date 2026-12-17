import Stripe from "stripe";

import { paymentConfig } from "../config/payment";
import { AppError } from "../utils/errors";

import {
  CreatePaymentInput,
  PaymentProvider,
  ProviderPayment,
  PaymentEvent,
  paymentEventSchema,
} from "./payment-provider";


export class StripePaymentProvider
  implements PaymentProvider {

  readonly name = "stripe" as const;

  private readonly stripe: Stripe;

  constructor() {
    if (
      !/^(sk|rk)_test_/.test(
        paymentConfig.STRIPE_SECRET_KEY
      )
    ) {
      throw new Error(
        "Stripe test-mode credentials required"
      );
    }

    this.stripe = new Stripe(
      paymentConfig.STRIPE_SECRET_KEY,
      {
        timeout: 10000,
        maxNetworkRetries: 2,
      }
    );
  }


  async createPayment(
    input: CreatePaymentInput
  ): Promise<ProviderPayment> {

    const payment =
      await this.stripe.paymentIntents.create(
        {
          amount: input.amountMinor,

          currency:
            input.currency.toLowerCase(),

          metadata: {
            fincore_payment_intent_id:
              input.paymentIntentId,

            simulation: "true",
          },

          description:
            "FinCore simulated wallet funding",
        },
        {
          idempotencyKey:
            `fincore-${input.paymentIntentId}`,
        }
      );

    if (payment.livemode) {
      throw new Error(
        "Live payment mode is prohibited"
      );
    }

    return {
      provider: this.name,

      providerReference: payment.id,

      clientSecret: payment.client_secret,
    };
  }


  verifyWebhook(
    rawBody: Buffer,
    signature: string
  ): PaymentEvent | null {

    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,

        signature,

        paymentConfig.STRIPE_WEBHOOK_SECRET,

        paymentConfig
          .PAYMENT_WEBHOOK_TOLERANCE_SECONDS
      );

    } catch {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Invalid Stripe webhook signature"
      );
    }

    if (event.livemode) {
      throw new AppError(
        400,
        "LIVE_MODE_PROHIBITED",
        "Live payment events are prohibited"
      );
    }

    if (
      event.type !== "payment_intent.succeeded" &&
      event.type !== "payment_intent.payment_failed"
    ) {
      return null;
    }

    const payment =
      event.data.object as Stripe.PaymentIntent;

    const succeeded =
      event.type === "payment_intent.succeeded";

    const parsed = paymentEventSchema.safeParse({
      eventId: event.id,

      provider: this.name,

      eventType: succeeded
        ? "payment.succeeded"
        : "payment.failed",

      providerReference: payment.id,

      paymentIntentId:
        payment.metadata.fincore_payment_intent_id,

      amountMinor: succeeded
        ? payment.amount_received
        : payment.amount,

      currency:
        payment.currency.toUpperCase(),

      occurredAt:
        new Date(
          event.created * 1000
        ).toISOString(),
    });

    if (!parsed.success) {
      throw new AppError(
        400,
        "INVALID_PAYMENT_EVENT",
        "Invalid Stripe payment event"
      );
    }

    return parsed.data;
  }
}
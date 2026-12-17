import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import { paymentConfig } from "../config/payment";

import {
  CreatePaymentInput,
  PaymentProvider,
  ProviderPayment,
  PaymentEvent,
  paymentEventSchema,
} from "./payment-provider";

import { AppError } from "../utils/errors";


export function signMockWebhook(
  rawBody: Buffer,
  timestamp = Math.floor(Date.now() / 1000)
): string {

  const signature = createHmac(
    "sha256",
    paymentConfig.PAYMENT_WEBHOOK_SECRET
  )
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}


export class MockPaymentProvider
  implements PaymentProvider {

  readonly name = "mock" as const;

  async createPayment(
    input: CreatePaymentInput
  ): Promise<ProviderPayment> {

    return {
      provider: this.name,

      providerReference:
        `mock_pi_${input.paymentIntentId}`,

      clientSecret: null,
    };
  }


  verifyWebhook(
    rawBody: Buffer,
    signature: string
  ): PaymentEvent {

    const invalidSignature = () =>
      new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Invalid or expired webhook signature"
      );

    const match =
      /^t=(\d+),v1=([a-f0-9]{64})$/
        .exec(signature);

    if (!match) {
      throw invalidSignature();
    }

    const timestamp = Number(match[1]);

    if (!Number.isSafeInteger(timestamp)) {
      throw invalidSignature();
    }

    const currentTime =
      Math.floor(Date.now() / 1000);

    if (
      Math.abs(currentTime - timestamp) >
      paymentConfig
        .PAYMENT_WEBHOOK_TOLERANCE_SECONDS
    ) {
      throw invalidSignature();
    }

    const expected = createHmac(
      "sha256",
      paymentConfig.PAYMENT_WEBHOOK_SECRET
    )
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();

    const received = Buffer.from(
      match[2],
      "hex"
    );

    if (
      received.length !== expected.length ||
      !timingSafeEqual(expected, received)
    ) {
      throw invalidSignature();
    }

    let event: PaymentEvent;

    try {
      event = paymentEventSchema.parse(
        JSON.parse(rawBody.toString("utf8"))
      );
    } catch {
      throw new AppError(
        400,
        "INVALID_PAYMENT_EVENT",
        "Invalid payment event payload"
      );
    }

    if (event.provider !== this.name) {
      throw new AppError(
        400,
        "PROVIDER_MISMATCH",
        "Payment provider mismatch"
      );
    }

    return event;
  }
}
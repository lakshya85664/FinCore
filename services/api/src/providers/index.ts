import { paymentConfig } from "../config/payment";

import { PaymentProvider } from "./payment-provider";
import { MockPaymentProvider } from "./mock-payment";
import { StripePaymentProvider } from "./stripe-payment";

export function getPaymentProvider(
  name: "mock" | "stripe" =
    paymentConfig.PAYMENT_PROVIDER
): PaymentProvider {

  if (name === "stripe") {
    return new StripePaymentProvider();
  }

  return new MockPaymentProvider();
}
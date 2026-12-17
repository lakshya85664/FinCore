import {
  describe,
  expect,
  it,
} from "vitest";

import { randomUUID } from "node:crypto";

import {
  MockPaymentProvider,
  signMockWebhook,
} from "../src/providers/mock-payment";

import {
  paymentEventSchema,
} from "../src/providers/payment-provider";

import {
  getPaymentProvider,
} from "../src/providers";


const provider = new MockPaymentProvider();


function makeEvent(
  overrides: Record<string, unknown> = {}
) {
  const paymentId = randomUUID();

  return {
    eventId: randomUUID(),

    provider: "mock",

    eventType: "payment.succeeded",

    providerReference:
      `mock_pi_${paymentId}`,

    paymentIntentId: paymentId,

    amountMinor: 2500,

    currency: "INR",

    occurredAt: new Date().toISOString(),

    ...overrides,
  };
}


function encode(
  overrides: Record<string, unknown> = {}
) {
  return Buffer.from(
    JSON.stringify(makeEvent(overrides))
  );
}


describe("FinCore payment providers", () => {

  it("selects the mock provider", () => {
    expect(
      getPaymentProvider("mock").name
    ).toBe("mock");
  });


  it("creates deterministic payment references", async () => {
    const input = {
      paymentIntentId: randomUUID(),
      amountMinor: 2500,
      currency: "INR",
    };

    const first =
      await provider.createPayment(input);

    const second =
      await provider.createPayment(input);

    expect(first).toEqual(second);

    expect(first.providerReference)
      .toBe(`mock_pi_${input.paymentIntentId}`);
  });


  it("does not create mock client secrets", async () => {
    const result =
      await provider.createPayment({
        paymentIntentId: randomUUID(),
        amountMinor: 2500,
        currency: "INR",
      });

    expect(result.clientSecret).toBeNull();
  });


  it("accepts correctly signed payment events", () => {
    const body = encode();

    const event = provider.verifyWebhook(
      body,
      signMockWebhook(body)
    );

    expect(event.eventType)
      .toBe("payment.succeeded");

    expect(event.amountMinor).toBe(2500);
  });


  it("accepts signed payment failure events", () => {
    const body = encode({
      eventType: "payment.failed",
    });

    expect(
      provider.verifyWebhook(
        body,
        signMockWebhook(body)
      ).eventType
    ).toBe("payment.failed");
  });


  it("rejects missing signatures", () => {
    expect(() =>
      provider.verifyWebhook(encode(), "")
    ).toThrow();
  });


  it("rejects malformed signatures", () => {
    expect(() =>
      provider.verifyWebhook(
        encode(),
        "invalid"
      )
    ).toThrow();
  });


  it("rejects tampered webhook bodies", () => {
    const original = encode();

    const signature =
      signMockWebhook(original);

    const tampered = Buffer.from(
      original.toString()
        .replace("2500", "9000")
    );

    expect(() =>
      provider.verifyWebhook(
        tampered,
        signature
      )
    ).toThrow();
  });


  it("rejects expired signatures", () => {
    const body = encode();

    const timestamp =
      Math.floor(Date.now() / 1000) - 3600;

    expect(() =>
      provider.verifyWebhook(
        body,
        signMockWebhook(body, timestamp)
      )
    ).toThrow();
  });


  it("rejects future signatures", () => {
    const body = encode();

    const timestamp =
      Math.floor(Date.now() / 1000) + 3600;

    expect(() =>
      provider.verifyWebhook(
        body,
        signMockWebhook(body, timestamp)
      )
    ).toThrow();
  });


  it("rejects invalid JSON despite valid signature", () => {
    const body = Buffer.from("{invalid");

    expect(() =>
      provider.verifyWebhook(
        body,
        signMockWebhook(body)
      )
    ).toThrow();
  });


  it("rejects provider mismatch", () => {
    const body = encode({
      provider: "stripe",
    });

    expect(() =>
      provider.verifyWebhook(
        body,
        signMockWebhook(body)
      )
    ).toThrow();
  });


  it("rejects negative event amounts", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({ amountMinor: -100 })
      ).success
    ).toBe(false);
  });


  it("rejects fractional minor units", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({ amountMinor: 10.5 })
      ).success
    ).toBe(false);
  });


  it("rejects invalid currency formats", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({ currency: "invalid" })
      ).success
    ).toBe(false);
  });


  it("rejects unsupported event types", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({
          eventType: "payment.unknown",
        })
      ).success
    ).toBe(false);
  });


  it("rejects invalid payment identifiers", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({
          paymentIntentId: "invalid-id",
        })
      ).success
    ).toBe(false);
  });


  it("rejects unexpected event properties", () => {
    expect(
      paymentEventSchema.safeParse(
        makeEvent({
          administrator: true,
        })
      ).success
    ).toBe(false);
  });
});
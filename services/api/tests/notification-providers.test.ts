import {
  describe,
  it,
  expect,
} from "vitest";

import {
  notificationMessageSchema,
  sendMockNotification,
} from "../src/providers/notification-provider";


const message = {

  channel: "email" as const,

  recipient: "customer@example.test",

  subject: "Payment completed",

  text: "Simulated payment completed.",

  idempotencyKey: "notification-test-001",
};


describe("FinCore notification providers", () => {

  it("accepts a valid email message", () => {

    expect(
      notificationMessageSchema.safeParse(message)
        .success
    ).toBe(true);
  });

  it("accepts a valid SMS message", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        channel: "sms",
        recipient: "+15005550006",
      }).success
    ).toBe(true);
  });

  it("rejects unsupported channels", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        channel: "whatsapp",
      }).success
    ).toBe(false);
  });

  it("rejects an empty recipient", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        recipient: "",
      }).success
    ).toBe(false);
  });

  it("rejects an empty message", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        text: "",
      }).success
    ).toBe(false);
  });

  it("rejects oversized messages", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        text: "a".repeat(2001),
      }).success
    ).toBe(false);
  });

  it("rejects missing idempotency keys", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        idempotencyKey: "",
      }).success
    ).toBe(false);
  });

  it("rejects unexpected properties", () => {

    expect(
      notificationMessageSchema.safeParse({
        ...message,
        apiKey: "unexpected",
      }).success
    ).toBe(false);
  });

  it("returns a simulated delivery result", async () => {

    const result =
      await sendMockNotification(message);

    expect(result.provider).toBe("mock");

    expect(result.simulated).toBe(true);
  });

  it("generates deterministic references", async () => {

    const first =
      await sendMockNotification(message);

    const second =
      await sendMockNotification(message);

    expect(first.reference)
      .toBe(second.reference);
  });

  it("generates different references for different keys",
    async () => {

      const first =
        await sendMockNotification(message);

      const second =
        await sendMockNotification({
          ...message,
          idempotencyKey: "notification-test-002",
        });

      expect(first.reference)
        .not.toBe(second.reference);
    }
  );

  it("supports simulated SMS delivery", async () => {

    const result =
      await sendMockNotification({
        ...message,
        channel: "sms",
        recipient: "+15005550006",
      });

    expect(result.simulated).toBe(true);

    expect(result.reference)
      .toMatch(/^mock-notification-/);
  });
});
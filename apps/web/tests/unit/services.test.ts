
import {
  describe,
  expect,
  it,
} from "vitest";

import {
  paymentAmountMinor,
  csvCell,
  statementCsv,
  statusLabel,
  displayDate,
  displayMoney,
} from "@/lib/customer-services";

import {
  paymentSchema,
  statementSchema,
  disputeSchema,
  notificationSchema,
} from "@/types/services";

import {
  navigationForRole,
} from "@/lib/navigation";

const id = "a0e9ba42-6487-480f-bda5-3ed43a701127";

const date = "2026-12-17T06:00:00.000Z";

const payment = {
  id,
  walletId: id,
  amountMinor: 50000,
  currency: "INR",
  provider: "mock",
  providerReference: "mock_payment",
  status: "pending",
  expiresAt: date,
  createdAt: date,
  updatedAt: date,
};

const statement = {
  wallet: {
    id,
    name: "Primary Wallet",
    balance_minor: "500000",
    currency: "INR",
  },
  entries: [
    {
      transaction_id: id,
      direction: "credit",
      amount_minor: "50000",
      currency: "INR",
      created_at: date,
    },
  ],
};

describe("Payment amount validation", () => {
  it.each([
    ["1", 100],
    ["0.01", 1],
    ["10.50", 1050],
    ["500.00", 50000],
    ["100000", 10000000],
  ])("converts %s to minor units", (input, expected) => {
    expect(paymentAmountMinor(input)).toBe(expected);
  });

  it.each([
    "",
    "0",
    "-10",
    "1.001",
    "abc",
    "1e3",
    "100000.01",
    "NaN",
  ])("rejects invalid amount %s", input => {
    expect(() => paymentAmountMinor(input)).toThrow();
  });
});

describe("Customer service schemas", () => {
  it("accepts a valid payment", () => {
    expect(
      paymentSchema.parse(payment).amountMinor
    ).toBe(50000);
  });

  it("rejects an unknown payment status", () => {
    expect(
      paymentSchema.safeParse({
        ...payment,
        status: "unknown",
      }).success
    ).toBe(false);
  });

  it("accepts a creating payment without reference", () => {
    expect(
      paymentSchema.safeParse({
        ...payment,
        status: "creating",
        providerReference: null,
      }).success
    ).toBe(true);
  });

  it("normalizes PostgreSQL bigint values", () => {
    const result = statementSchema.parse(statement);

    expect(result.wallet.balance_minor).toBe(500000);
    expect(result.entries[0].amount_minor).toBe(50000);
  });

  it("rejects invalid ledger direction", () => {
    expect(
      statementSchema.safeParse({
        ...statement,
        entries: [
          {
            ...statement.entries[0],
            direction: "unknown",
          },
        ],
      }).success
    ).toBe(false);
  });

  it("accepts an open dispute", () => {
    expect(
      disputeSchema.safeParse({
        id,
        transaction_id: id,
        reason: "Synthetic transaction dispute",
        status: "open",
        resolution: null,
        created_at: date,
      }).success
    ).toBe(true);
  });

  it("accepts a pending email notification", () => {
    expect(
      notificationSchema.safeParse({
        id,
        payment_intent_id: id,
        channel: "email",
        event_type: "payment.succeeded",
        status: "pending",
        created_at: date,
        sent_at: null,
      }).success
    ).toBe(true);
  });

  it("rejects unsupported notification channels", () => {
    expect(
      notificationSchema.safeParse({
        id,
        payment_intent_id: id,
        channel: "unknown",
        event_type: "payment.succeeded",
        status: "sent",
        created_at: date,
        sent_at: date,
      }).success
    ).toBe(false);
  });
});

describe("Statement export and formatting", () => {
  it("escapes embedded quotes", () => {
    expect(csvCell('a"b')).toBe('"a""b"');
  });

  it("prevents spreadsheet formula injection", () => {
    expect(csvCell("=1+1")).toBe("\"'=1+1\"");
  });

  it("prevents whitespace-prefixed formula injection", () => {
    expect(csvCell("  =1+1")).toBe("\"'  =1+1\"");
  });

  it("generates statement CSV", () => {
    const csv = statementCsv(
      statementSchema.parse(statement)
    );

    expect(csv).toContain('"Transaction ID"');
    expect(csv).toContain('"500.00"');
    expect(csv).toContain('"credit"');
  });

  it("formats event names", () => {
    expect(
      statusLabel("payment.review_required")
    ).toBe("Payment Review Required");
  });

  it("handles missing timestamps", () => {
    expect(displayDate(null)).toBe("—");
  });

  it("formats INR amounts", () => {
    expect(displayMoney(50000)).toContain("500.00");
  });
});

describe("Customer service navigation", () => {
  it("enables all four customer services", () => {
    const routes = navigationForRole("customer")
      .filter(item => item.implemented)
      .map(item => item.href);

    expect(routes).toContain("/payments");
    expect(routes).toContain("/statements");
    expect(routes).toContain("/disputes");
    expect(routes).toContain("/notifications");
  });

  it("restricts customer payment pages from staff", () => {
    const routes = navigationForRole("support_agent")
      .map(item => item.href);

    expect(routes).not.toContain("/payments");
    expect(routes).not.toContain("/statements");
  });

  it("allows staff dispute and notification access", () => {
    const routes = navigationForRole("support_agent")
      .filter(item => item.implemented)
      .map(item => item.href);

    expect(routes).toContain("/disputes");
    expect(routes).toContain("/notifications");
  });
});

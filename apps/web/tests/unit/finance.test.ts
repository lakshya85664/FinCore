
import {
  describe,
  it,
  expect,
} from "vitest";

import {
  toMinor,
  formatMoney,
} from "@/lib/money";

import {
  beneficiaryCreatedSchema,
  beneficiarySchema,
  walletSchema,
  transactionSchema,
  transferResultSchema,
} from "@/types/finance";

import {
  navigationForRole,
} from "@/lib/navigation";

const walletId =
  "a0e9ba42-6487-480f-bda5-3ed43a701127";

const destinationId =
  "b0e9ba42-6487-480f-bda5-3ed43a701127";

const transactionId =
  "c0e9ba42-6487-480f-bda5-3ed43a701127";

const createdAt =
  "2026-12-17T06:00:00.000Z";

describe("Financial amount conversion", () => {
  it.each([
    ["0.01", 1],
    ["12.34", 1234],
    ["100", 10000],
    ["0.10", 10],
    ["5000.00", 500000],
    ["100000000", 10000000000],
  ])(
    "converts %s to exact minor units",
    (input, expected) => {
      expect(toMinor(input)).toBe(expected);
    }
  );

  it.each([
    "0",
    "-1",
    "1.001",
    "1e3",
    "100000000.01",
    "",
    "abc",
    "NaN",
  ])(
    "rejects invalid amount %s",
    input => {
      expect(() => toMinor(input)).toThrow();
    }
  );
});

describe("Financial currency formatting", () => {
  it("formats standard INR balances", () => {
    expect(
      formatMoney("500000")
    ).toBe("₹5,000.00");
  });

  it("formats zero balances", () => {
    expect(
      formatMoney("0")
    ).toBe("₹0.00");
  });

  it("formats negative values", () => {
    expect(
      formatMoney("-1234")
    ).toBe("-₹12.34");
  });

  it("preserves large integer balances", () => {
    expect(
      formatMoney("9007199254740993")
    ).toBe("₹9,00,71,99,25,47,409.93");
  });
});

describe("Financial response schemas", () => {
  const wallet = {
    id: walletId,
    name: "Primary Wallet",
    currency: "INR",
    balance_minor: "500000",
    status: "active",
    created_at: createdAt,
  };

  const transaction = {
    id: transactionId,
    source_wallet_id: walletId,
    destination_wallet_id: destinationId,
    amount_minor: "10000",
    currency: "INR",
    type: "transfer",
    status: "completed",
    created_at: createdAt,
  };

  it("accepts PostgreSQL bigint strings", () => {
    expect(
      walletSchema.parse(wallet).balance_minor
    ).toBe("500000");
  });

  it("normalizes safe numeric balances", () => {
    expect(
      walletSchema.parse({
        ...wallet,
        balance_minor: 500000,
      }).balance_minor
    ).toBe("500000");
  });

  it("rejects invalid wallet balances", () => {
    expect(
      walletSchema.safeParse({
        ...wallet,
        balance_minor: "invalid",
      }).success
    ).toBe(false);
  });

  it("rejects invalid wallet status", () => {
    expect(
      walletSchema.safeParse({
        ...wallet,
        status: "unknown",
      }).success
    ).toBe(false);
  });

  it("distinguishes beneficiary creation and listing", () => {
    const beneficiary = {
      id: walletId,
      wallet_id: destinationId,
      nickname: "Bob",
      created_at: createdAt,
    };

    expect(
      beneficiaryCreatedSchema.safeParse(
        beneficiary
      ).success
    ).toBe(true);

    expect(
      beneficiarySchema.safeParse(
        beneficiary
      ).success
    ).toBe(false);

    expect(
      beneficiarySchema.safeParse({
        ...beneficiary,
        currency: "INR",
      }).success
    ).toBe(true);
  });

  it("validates transaction history responses", () => {
    expect(
      transactionSchema.safeParse(
        transaction
      ).success
    ).toBe(true);
  });

  it("rejects invalid transaction types", () => {
    expect(
      transactionSchema.safeParse({
        ...transaction,
        type: "invalid",
      }).success
    ).toBe(false);
  });

  it("validates successful transfer results", () => {
    expect(
      transferResultSchema.safeParse({
        transaction,
        replayed: false,
      }).success
    ).toBe(true);
  });

  it("validates idempotent replay responses", () => {
    const result = transferResultSchema.parse({
      transaction,
      replayed: true,
    });

    expect(result.replayed).toBe(true);
  });
});

describe("Financial navigation", () => {
  it("enables customer financial modules", () => {
    const navigation =
      navigationForRole("customer");

    const enabled = navigation
      .filter(item => item.implemented)
      .map(item => item.href);

    expect(enabled).toEqual([
  "/dashboard",
  "/wallets",
  "/beneficiaries",
  "/transfers",
  "/payments",
  "/transactions",
  "/statements",
  "/disputes",
  "/notifications",
  "/assistant",
  "/agents",
]);
  });

  it("does not expose customer wallets to staff", () => {
    const navigation =
      navigationForRole("support_agent");

    expect(
      navigation.some(
        item => item.href === "/wallets"
      )
    ).toBe(false);
  });

  it("enables the customer payment page", () => {
    const payments = navigationForRole(
      "customer"
    ).find(
      item => item.href === "/payments"
    );

    expect(payments?.implemented).toBe(true);
  });
});

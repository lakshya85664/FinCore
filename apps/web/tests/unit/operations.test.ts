
import { describe, expect, it } from "vitest";

import {
  integerSchema,
  countSchema,
  operationsSummarySchema,
  notificationSummarySchema,
  reconciliationRunSchema,
  reconciliationFindingSchema,
  auditEventSchema,
  supportDisputeSchema,
  updateDisputeSchema,
  canUpdateDispute,
  OPERATIONS_ROLES,
  SUPPORT_ROLES,
  AUDIT_ROLES,
} from "@/types/operations";

import {
  navigationForRole,
  canAccessRoute,
} from "@/lib/navigation";

import type { Role } from "@/types/auth";

const ID = "ffed4efc-cf92-4889-9050-3e7f17bb246f";
const OTHER_ID = "7b93e226-93bc-4f53-8c3a-d78002219278";
const DATE = "2026-12-17T11:34:18.000Z";

const roles: Role[] = [
  "customer",
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin",
];

const summary = {
  wallets: "5",
  transactions: "5",
  open_disputes: "1",
  risk_alerts: "0",
  ledger_difference_minor: "0",
};

const run = {
  id: ID,
  status: "matched",
  checked_count: "1",
  exception_count: "0",
  created_at: DATE,
};

const finding = {
  id: ID,
  payment_intent_id: OTHER_ID,
  finding_type: "SETTLEMENT_MISMATCH",
  expected_minor: "10000",
  received_minor: "9000",
  created_at: DATE,
};

const audit = {
  id: ID,
  tenant_id: OTHER_ID,
  actor_id: OTHER_ID,
  action: "DISPUTE_UPDATED",
  resource_type: "dispute",
  resource_id: ID,
  metadata: {
    status: "investigating",
  },
  created_at: DATE,
};

const dispute = {
  id: ID,
  tenant_id: OTHER_ID,
  user_id: OTHER_ID,
  transaction_id: OTHER_ID,
  reason: "Simulated customer dispute.",
  status: "open",
  resolution: null,
  created_at: DATE,
};

// --------------------------------------------------
// 1. Integer and monetary validation
// --------------------------------------------------

describe("Administrative numeric validation", () => {
  it.each([
    [0, 0],
    ["0", 0],
    ["10000", 10000],
    ["-10000", -10000],
    [42, 42],
  ])("normalizes %s to %s", (input, expected) => {
    expect(integerSchema.parse(input)).toBe(expected);
  });

  it.each([
    "12.50",
    "invalid",
    "",
    null,
    Infinity,
    1.5,
    "9007199254740992",
  ])("rejects invalid integer %s", input => {
    expect(
      integerSchema.safeParse(input).success
    ).toBe(false);
  });

  it("rejects negative counts", () => {
    expect(
      countSchema.safeParse("-1").success
    ).toBe(false);
  });

  it("accepts zero counts", () => {
    expect(countSchema.parse("0")).toBe(0);
  });
});

// --------------------------------------------------
// 2. Operations dashboard
// --------------------------------------------------

describe("Operations dashboard schemas", () => {
  it("normalizes PostgreSQL count strings", () => {
    expect(
      operationsSummarySchema.parse(summary)
    ).toEqual({
      wallets: 5,
      transactions: 5,
      open_disputes: 1,
      risk_alerts: 0,
      ledger_difference_minor: 0,
    });
  });

  it("preserves positive ledger imbalance", () => {
    expect(
      operationsSummarySchema.parse({
        ...summary,
        ledger_difference_minor: "500",
      }).ledger_difference_minor
    ).toBe(500);
  });

  it("preserves negative ledger imbalance", () => {
    expect(
      operationsSummarySchema.parse({
        ...summary,
        ledger_difference_minor: "-500",
      }).ledger_difference_minor
    ).toBe(-500);
  });

  it("rejects negative transaction counts", () => {
    expect(
      operationsSummarySchema.safeParse({
        ...summary,
        transactions: "-1",
      }).success
    ).toBe(false);
  });

  it("rejects missing ledger integrity data", () => {
    expect(
      operationsSummarySchema.safeParse({
        wallets: 5,
        transactions: 5,
        open_disputes: 1,
        risk_alerts: 0,
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 3. Notification statistics
// --------------------------------------------------

describe("Notification summary schemas", () => {
  it.each([
    "pending",
    "processing",
    "sent",
    "failed",
  ])("accepts notification status %s", status => {
    expect(
      notificationSummarySchema.safeParse({
        channel: "email",
        status,
        count: "1",
      }).success
    ).toBe(true);
  });

  it("accepts SMS notifications", () => {
    expect(
      notificationSummarySchema.parse({
        channel: "sms",
        status: "sent",
        count: "2",
      }).count
    ).toBe(2);
  });

  it("rejects unsupported channels", () => {
    expect(
      notificationSummarySchema.safeParse({
        channel: "unknown",
        status: "sent",
        count: 1,
      }).success
    ).toBe(false);
  });

  it("rejects unsupported delivery states", () => {
    expect(
      notificationSummarySchema.safeParse({
        channel: "email",
        status: "unknown",
        count: 1,
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 4. Reconciliation
// --------------------------------------------------

describe("Reconciliation schemas", () => {
  it("accepts matched reconciliation runs", () => {
    expect(
      reconciliationRunSchema.parse(run).status
    ).toBe("matched");
  });

  it("accepts runs requiring review", () => {
    expect(
      reconciliationRunSchema.parse({
        ...run,
        status: "review_required",
        exception_count: "2",
      }).exception_count
    ).toBe(2);
  });

  it("rejects invalid run identifiers", () => {
    expect(
      reconciliationRunSchema.safeParse({
        ...run,
        id: "invalid",
      }).success
    ).toBe(false);
  });

  it("rejects unsupported run states", () => {
    expect(
      reconciliationRunSchema.safeParse({
        ...run,
        status: "unknown",
      }).success
    ).toBe(false);
  });

  it.each([
    "SETTLEMENT_MISMATCH",
    "MISSING_SUCCESSFUL_SETTLEMENT",
    "INVALID_SETTLEMENT_LEDGER",
    "STALE_PROVIDER_EVENT",
    "PROVIDER_EVENT_REVIEW_REQUIRED",
  ])("accepts finding type %s", findingType => {
    expect(
      reconciliationFindingSchema.safeParse({
        ...finding,
        finding_type: findingType,
      }).success
    ).toBe(true);
  });

  it("preserves settlement amount differences", () => {
    const parsed =
      reconciliationFindingSchema.parse(finding);

    expect(parsed.expected_minor).toBe(10000);
    expect(parsed.received_minor).toBe(9000);
  });

  it("accepts unavailable received amounts", () => {
    expect(
      reconciliationFindingSchema.parse({
        ...finding,
        received_minor: null,
      }).received_minor
    ).toBeNull();
  });

  it("rejects unknown finding types", () => {
    expect(
      reconciliationFindingSchema.safeParse({
        ...finding,
        finding_type: "UNKNOWN",
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 5. Audit history
// --------------------------------------------------

describe("Audit event schemas", () => {
  it("accepts administrative audit events", () => {
    expect(
      auditEventSchema.parse(audit).action
    ).toBe("DISPUTE_UPDATED");
  });

  it("preserves audit metadata", () => {
    expect(
      auditEventSchema.parse(audit).metadata
    ).toEqual({
      status: "investigating",
    });
  });

  it("accepts system-generated events", () => {
    expect(
      auditEventSchema.parse({
        ...audit,
        actor_id: null,
      }).actor_id
    ).toBeNull();
  });

  it("rejects invalid audit metadata", () => {
    expect(
      auditEventSchema.safeParse({
        ...audit,
        metadata: "invalid",
      }).success
    ).toBe(false);
  });

  it("rejects missing audit identifiers", () => {
    expect(
      auditEventSchema.safeParse({
        ...audit,
        id: "",
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 6. Support cases
// --------------------------------------------------

describe("Support case schemas", () => {
  it("accepts an open dispute", () => {
    expect(
      supportDisputeSchema.parse(dispute).status
    ).toBe("open");
  });

  it("accepts investigation notes", () => {
    expect(
      supportDisputeSchema.parse({
        ...dispute,
        status: "investigating",
        resolution: "Case under investigation.",
      }).resolution
    ).toBe("Case under investigation.");
  });

  it("rejects invalid customer identifiers", () => {
    expect(
      supportDisputeSchema.safeParse({
        ...dispute,
        user_id: "invalid",
      }).success
    ).toBe(false);
  });

  it.each([
    "investigating",
    "resolved",
    "rejected",
  ])("accepts update status %s", status => {
    expect(
      updateDisputeSchema.safeParse({
        status,
        resolution: "Case reviewed by support.",
      }).success
    ).toBe(true);
  });

  it("rejects short resolution notes", () => {
    expect(
      updateDisputeSchema.safeParse({
        status: "resolved",
        resolution: "OK",
      }).success
    ).toBe(false);
  });

  it("rejects excessive resolution notes", () => {
    expect(
      updateDisputeSchema.safeParse({
        status: "resolved",
        resolution: "x".repeat(1001),
      }).success
    ).toBe(false);
  });

  it("rejects whitespace-only notes", () => {
    expect(
      updateDisputeSchema.safeParse({
        status: "investigating",
        resolution: "       ",
      }).success
    ).toBe(false);
  });

  it("rejects reopening through the update form", () => {
    expect(
      updateDisputeSchema.safeParse({
        status: "open",
        resolution: "Attempted reopening.",
      }).success
    ).toBe(false);
  });

  it("rejects unexpected privileged fields", () => {
    expect(
      updateDisputeSchema.safeParse({
        status: "resolved",
        resolution: "Case reviewed.",
        role: "platform_admin",
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 7. Role-based access
// --------------------------------------------------

describe("Administrative role permissions", () => {
  it.each(roles)(
    "enforces operations permissions for %s",
    role => {
      const expected = [
        "operations_analyst",
        "finance_admin",
        "platform_admin",
      ].includes(role);

      expect(
        OPERATIONS_ROLES.includes(role)
      ).toBe(expected);

      expect(
        canAccessRoute(role, "/operations")
      ).toBe(expected);

      expect(
        canAccessRoute(role, "/reconciliation")
      ).toBe(expected);
    }
  );

  it.each(roles)(
    "enforces support access for %s",
    role => {
      expect(
        SUPPORT_ROLES.includes(role)
      ).toBe(role !== "customer");

      expect(
        canAccessRoute(role, "/support")
      ).toBe(role !== "customer");
    }
  );

  it.each(roles)(
    "enforces audit access for %s",
    role => {
      const expected = [
        "finance_admin",
        "platform_admin",
      ].includes(role);

      expect(
        AUDIT_ROLES.includes(role)
      ).toBe(expected);

      expect(
        canAccessRoute(role, "/audit")
      ).toBe(expected);
    }
  );

  it.each(roles)(
    "enforces dispute editing for %s",
    role => {
      const expected = [
        "support_agent",
        "platform_admin",
      ].includes(role);

      expect(
        canUpdateDispute(role, "open")
      ).toBe(expected);

      expect(
        canUpdateDispute(role, "investigating")
      ).toBe(expected);
    }
  );

  it.each(roles)(
    "prevents closed-case editing for %s",
    role => {
      expect(
        canUpdateDispute(role, "resolved")
      ).toBe(false);

      expect(
        canUpdateDispute(role, "rejected")
      ).toBe(false);
    }
  );
});

// --------------------------------------------------
// 8. Administrative navigation
// --------------------------------------------------

describe("Administrative navigation", () => {
  const routes = [
    "/operations",
    "/reconciliation",
    "/support",
    "/audit",
  ];

  it("hides administrative modules from customers", () => {
    const navigation =
      navigationForRole("customer");

    expect(
      navigation.filter(item =>
        routes.includes(item.href)
      )
    ).toHaveLength(0);
  });

  it("shows only support workspace to support agents", () => {
    const navigation =
      navigationForRole("support_agent");

    expect(
      navigation
        .filter(item => routes.includes(item.href))
        .map(item => item.href)
    ).toEqual(["/support"]);
  });

  it("hides audit logs from operations analysts", () => {
    const navigation =
      navigationForRole("operations_analyst");

    expect(
      navigation
        .filter(item => routes.includes(item.href))
        .map(item => item.href)
    ).toEqual([
      "/operations",
      "/reconciliation",
      "/support",
    ]);
  });

  it.each([
    "finance_admin",
    "platform_admin",
  ] as Role[])(
    "enables all administrative modules for %s",
    role => {
      const navigation = navigationForRole(role)
        .filter(item => routes.includes(item.href));

      expect(navigation).toHaveLength(4);

      expect(
        navigation.every(item => item.implemented)
      ).toBe(true);
    }
  );
});

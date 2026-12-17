import { describe, expect, it } from "vitest";

import {
  loginSchema,
  registrationSchema,
  mfaSchema,
} from "@/schemas/auth";

import {
  roleSchema,
  userSchema,
  tokenPairSchema,
} from "@/types/auth";

import {
  navigationForRole,
  canAccessRoute,
} from "@/lib/navigation";

const id = "550e8400-e29b-41d4-a716-446655440000";

const registration = {
  fullName: "FinCore Customer",
  email: "customer@example.test",
  password: "SecureTestPassword123",
  confirmPassword: "SecureTestPassword123",
};

describe("Authentication validation", () => {
  it("accepts valid login credentials", () => {
    expect(loginSchema.safeParse({
      email: "customer@example.test",
      password: "password",
    }).success).toBe(true);
  });

  it("rejects invalid email addresses", () => {
    expect(loginSchema.safeParse({
      email: "invalid",
      password: "password",
    }).success).toBe(false);
  });

  it("rejects empty passwords", () => {
    expect(loginSchema.safeParse({
      email: "customer@example.test",
      password: "",
    }).success).toBe(false);
  });

  it("accepts valid registration", () => {
    expect(
      registrationSchema.safeParse(registration).success
    ).toBe(true);
  });

  it("rejects short passwords", () => {
    expect(registrationSchema.safeParse({
      ...registration,
      password: "short",
      confirmPassword: "short",
    }).success).toBe(false);
  });

  it("rejects mismatched passwords", () => {
    expect(registrationSchema.safeParse({
      ...registration,
      confirmPassword: "DifferentPassword123",
    }).success).toBe(false);
  });

  it("rejects passwords exceeding bcrypt byte limit", () => {
    const password = "é".repeat(40);

    expect(registrationSchema.safeParse({
      ...registration,
      password,
      confirmPassword: password,
    }).success).toBe(false);
  });

  it("accepts six-digit MFA codes", () => {
    expect(mfaSchema.safeParse({
      challengeId: id,
      code: "123456",
    }).success).toBe(true);
  });

  it("rejects short MFA codes", () => {
    expect(mfaSchema.safeParse({
      challengeId: id,
      code: "12345",
    }).success).toBe(false);
  });

  it("rejects non-numeric MFA codes", () => {
    expect(mfaSchema.safeParse({
      challengeId: id,
      code: "abcdef",
    }).success).toBe(false);
  });

  it("rejects invalid challenge identifiers", () => {
    expect(mfaSchema.safeParse({
      challengeId: "invalid",
      code: "123456",
    }).success).toBe(false);
  });

  it("rejects unknown roles", () => {
    expect(
      roleSchema.safeParse("superuser").success
    ).toBe(false);
  });

  it("validates authenticated profiles", () => {
    expect(userSchema.safeParse({
      id,
      tenant_id: id,
      email: "customer@example.test",
      full_name: "Test Customer",
      role: "customer",
    }).success).toBe(true);
  });

  it("rejects invalid refresh token length", () => {
    expect(tokenPairSchema.safeParse({
      accessToken: "test-token",
      refreshToken: "short",
    }).success).toBe(false);
  });
});

describe("Role-based navigation", () => {
  it("allows customers to access wallets", () => {
    expect(
      canAccessRoute("customer", "/wallets")
    ).toBe(true);
  });

  it("prevents customer access to audit navigation", () => {
    expect(
      canAccessRoute("customer", "/audit")
    ).toBe(false);
  });

  it("prevents customer access to operations", () => {
    expect(
      canAccessRoute("customer", "/operations")
    ).toBe(false);
  });

  it("allows finance administrators to access audit logs", () => {
    expect(
      canAccessRoute("finance_admin", "/audit")
    ).toBe(true);
  });

  it("allows operations analysts to access reconciliation", () => {
    expect(
      canAccessRoute("operations_analyst", "/reconciliation")
    ).toBe(true);
  });

  it("prevents support agents from accessing audit logs", () => {
    expect(
      canAccessRoute("support_agent", "/audit")
    ).toBe(false);
  });

  it("allows platform administrators to access operations", () => {
    expect(
      canAccessRoute("platform_admin", "/operations")
    ).toBe(true);
  });

  it("includes the assistant for every role", () => {
    for (const role of roleSchema.options) {
      expect(
        canAccessRoute(role, "/assistant")
      ).toBe(true);
    }
  });

  it("does not enable unfinished screens", () => {
  const enabled = navigationForRole("customer")
    .filter(item => item.implemented);

  expect(enabled.map(item => item.href)).toEqual([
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

  it("rejects unknown routes", () => {
    expect(
      canAccessRoute("platform_admin", "/unknown")
    ).toBe(false);
  });
});
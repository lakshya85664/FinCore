import {
  describe,
  it,
  expect
} from "vitest";

import {
  registrationPasswordSchema,
  loginPasswordSchema,
  registrationSchema,
  loginSchema,
  mfaVerificationSchema,
  refreshSchema,
  sha256,
  secureHashEquals
} from "../src/utils/security";

const validRegistration = {
  fullName: "Security Test User",
  email: "security@example.test",
  password: "StrongPassword123"
};

describe("Password security", () => {
  it("accepts a valid registration password", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "StrongPassword123"
      ).success
    ).toBe(true);
  });

  it("rejects short registration passwords", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "short"
      ).success
    ).toBe(false);
  });

  it("accepts exactly 72 ASCII bytes", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "a".repeat(72)
      ).success
    ).toBe(true);
  });

  it("rejects passwords exceeding 72 ASCII bytes", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "a".repeat(73)
      ).success
    ).toBe(false);
  });

  it("rejects oversized multibyte passwords", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "é".repeat(40)
      ).success
    ).toBe(false);
  });

  it("accepts valid multibyte passwords", () => {
    expect(
      registrationPasswordSchema.safeParse(
        "é".repeat(36)
      ).success
    ).toBe(true);
  });

  it("rejects empty login passwords", () => {
    expect(
      loginPasswordSchema.safeParse("").success
    ).toBe(false);
  });

  it("rejects oversized login passwords", () => {
    expect(
      loginPasswordSchema.safeParse(
        "é".repeat(40)
      ).success
    ).toBe(false);
  });
});

describe("Registration security", () => {
  it("accepts valid registration", () => {
    expect(
      registrationSchema.safeParse(
        validRegistration
      ).success
    ).toBe(true);
  });

  it("normalizes email addresses", () => {
    const result = registrationSchema.parse({
      ...validRegistration,
      email: " SECURITY@EXAMPLE.TEST "
    });

    expect(result.email).toBe(
      "security@example.test"
    );
  });

  it.each([
    "role",
    "tenantId",
    "tenant_id",
    "active",
    "password_hash",
    "isAdmin"
  ])("rejects unexpected field %s", field => {
    expect(
      registrationSchema.safeParse({
        ...validRegistration,
        [field]: "unauthorized"
      }).success
    ).toBe(false);
  });

  it("rejects invalid email addresses", () => {
    expect(
      registrationSchema.safeParse({
        ...validRegistration,
        email: "invalid"
      }).success
    ).toBe(false);
  });
});

describe("Login security", () => {
  it("accepts valid credentials", () => {
    expect(
      loginSchema.safeParse({
        email: "security@example.test",
        password: "StrongPassword123"
      }).success
    ).toBe(true);
  });

  it("rejects role override", () => {
    expect(
      loginSchema.safeParse({
        email: "security@example.test",
        password: "StrongPassword123",
        role: "platform_admin"
      }).success
    ).toBe(false);
  });

  it("rejects object-based injection input", () => {
    expect(
      loginSchema.safeParse({
        email: { $ne: null },
        password: "StrongPassword123"
      }).success
    ).toBe(false);
  });
});

describe("MFA security", () => {
  const challengeId =
    "123e4567-e89b-42d3-a456-426614174000";

  it("accepts valid MFA input", () => {
    expect(
      mfaVerificationSchema.safeParse({
        challengeId,
        code: "123456"
      }).success
    ).toBe(true);
  });

  it.each([
    "12345",
    "1234567",
    "abcdef",
    "12 345",
    ""
  ])("rejects invalid MFA code %s", code => {
    expect(
      mfaVerificationSchema.safeParse({
        challengeId,
        code
      }).success
    ).toBe(false);
  });

  it("rejects malformed challenge identifiers", () => {
    expect(
      mfaVerificationSchema.safeParse({
        challengeId: "invalid",
        code: "123456"
      }).success
    ).toBe(false);
  });

  it("rejects unexpected privileged fields", () => {
    expect(
      mfaVerificationSchema.safeParse({
        challengeId,
        code: "123456",
        role: "finance_admin"
      }).success
    ).toBe(false);
  });
});

describe("Refresh token security", () => {
  it("accepts valid refresh tokens", () => {
    expect(
      refreshSchema.safeParse({
        refreshToken: "a".repeat(96)
      }).success
    ).toBe(true);
  });

  it.each([
    "",
    "a".repeat(95),
    "a".repeat(97),
    "z".repeat(96),
    " ".repeat(96)
  ])("rejects malformed refresh token %#", token => {
    expect(
      refreshSchema.safeParse({
        refreshToken: token
      }).success
    ).toBe(false);
  });

  it("rejects session override", () => {
    expect(
      refreshSchema.safeParse({
        refreshToken: "a".repeat(96),
        sessionId: "unauthorized"
      }).success
    ).toBe(false);
  });
});

describe("Secure hash comparison", () => {
  it("produces deterministic SHA-256 hashes", () => {
    expect(sha256("example")).toBe(
      sha256("example")
    );
  });

  it("produces 64-character hashes", () => {
    expect(sha256("example")).toHaveLength(64);
  });

  it("accepts identical hashes", () => {
    expect(
      secureHashEquals(
        sha256("123456"),
        sha256("123456")
      )
    ).toBe(true);
  });

  it("rejects different hashes", () => {
    expect(
      secureHashEquals(
        sha256("123456"),
        sha256("654321")
      )
    ).toBe(false);
  });

  it("rejects malformed hashes safely", () => {
    expect(
      secureHashEquals("invalid", sha256("test"))
    ).toBe(false);
  });

  it("rejects nonhexadecimal hashes", () => {
    expect(
      secureHashEquals(
        "z".repeat(64),
        "z".repeat(64)
      )
    ).toBe(false);
  });
});
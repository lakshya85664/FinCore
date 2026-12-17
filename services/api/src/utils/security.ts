import { z } from "zod";
import {
  createHash,
  timingSafeEqual
} from "node:crypto";

export const registrationPasswordSchema = z
  .string()
  .min(10)
  .max(72)
  .refine(
    value => Buffer.byteLength(value, "utf8") <= 72,
    "Password must not exceed 72 UTF-8 bytes"
  );

export const loginPasswordSchema = z
  .string()
  .min(1)
  .max(72)
  .refine(
    value => Buffer.byteLength(value, "utf8") <= 72,
    "Password must not exceed 72 UTF-8 bytes"
  );

export const emailSchema = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform(value => value.toLowerCase());

export const registrationSchema = z.strictObject({
  fullName: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: registrationPasswordSchema
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: loginPasswordSchema
});

export const mfaVerificationSchema = z.strictObject({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/)
});

export const refreshSchema = z.strictObject({
  refreshToken: z.string().regex(/^[a-f0-9]{96}$/)
});

export function sha256(value: string): string {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

export function secureHashEquals(
  left: string,
  right: string
): boolean {
  const validHash = /^[a-f0-9]{64}$/;

  if (
    !validHash.test(left) ||
    !validHash.test(right)
  ) {
    return false;
  }

  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");

  return timingSafeEqual(
    leftBuffer,
    rightBuffer
  );
}
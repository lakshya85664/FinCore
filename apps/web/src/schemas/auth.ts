import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email(
    "Enter a valid email address"
  ),
  password: z.string()
    .min(1, "Password is required")
    .max(72),
});

export const registrationSchema = z.object({
  fullName: z.string().trim()
    .min(2, "Enter your full name")
    .max(120),

  email: z.string().trim().email(
    "Enter a valid email address"
  ).max(255),

  password: z.string()
    .min(10, "Use at least 10 characters")
    .max(72)
    .refine(
      value => new TextEncoder().encode(value).length <= 72,
      "Password must not exceed 72 UTF-8 bytes"
    ),

  confirmPassword: z.string(),
}).refine(
  values => values.password === values.confirmPassword,
  {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  }
);

export const mfaSchema = z.object({
  challengeId: z.string().uuid(),

  code: z.string().regex(
    /^\d{6}$/,
    "Enter the six-digit verification code"
  ),
});

export type LoginInput =
  z.infer<typeof loginSchema>;

export type RegistrationInput =
  z.infer<typeof registrationSchema>;

export type MfaInput =
  z.infer<typeof mfaSchema>;
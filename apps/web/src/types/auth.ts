import { z } from "zod";

export const roleSchema = z.enum([
  "customer",
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin",
]);

export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  email: z.string().email(),
  full_name: z.string(),
  role: roleSchema,
});

export type User = z.infer<typeof userSchema>;

export const challengeSchema = z.object({
  mfaRequired: z.literal(true),
  challengeId: z.string().uuid(),
});

export type AuthChallenge =
  z.infer<typeof challengeSchema>;

export const accessTokenSchema = z.object({
  accessToken: z.string().min(1),
});

export const tokenPairSchema = accessTokenSchema.extend({
  refreshToken: z.string().length(96),
});

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "anonymous"
  | "unavailable";

export const roleLabels: Record<Role, string> = {
  customer: "Customer",
  support_agent: "Support Agent",
  operations_analyst: "Operations Analyst",
  finance_admin: "Finance Administrator",
  platform_admin: "Platform Administrator",
};
import type { AgentRun } from "@/types/agents";
import type { Role } from "@/types/auth";

export function isFinancialReviewer(
  role: Role
): boolean {
  return (
    role === "finance_admin" ||
    role === "platform_admin"
  );
}

export function canReviewAgent(
  run: AgentRun,
  userId: string,
  role: Role
): boolean {
  return (
    isFinancialReviewer(role) &&
    run.user_id !== userId &&
    run.state === "awaiting_approval" &&
    run.approval?.status === "pending"
  );
}

export function canExecuteAgent(
  run: AgentRun,
  userId: string,
  role: Role
): boolean {
  return (
    isFinancialReviewer(role) &&
    run.user_id !== userId &&
    run.state === "approved" &&
    run.approval?.status === "approved" &&
    run.approval.reviewer_id === userId
  );
}

export function canResumeAgent(
  run: AgentRun,
  userId: string
): boolean {
  return (
    run.user_id === userId &&
    run.state === "created"
  );
}
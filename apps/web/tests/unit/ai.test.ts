
import { describe, expect, it } from "vitest";

import {
  assistantQuestionSchema,
  assistantResponseSchema,
  assistantStatusSchema,
  assistantStatusLabels,
  citationSchema,
  tokenUsageSchema,
} from "@/types/assistant";

import {
  agentRunSchema,
  agentStateSchema,
  agentStateLabels,
  startAgentSchema,
  reviewAgentSchema,
  executeAgentSchema,
  proposedActionSchema,
  refundEvaluationSchema,
  toolNameSchema,
  toolLabels,
} from "@/types/agents";

import type { AgentRun } from "@/types/agents";

import {
  isFinancialReviewer,
  canReviewAgent,
  canExecuteAgent,
  canResumeAgent,
} from "@/lib/agent-permissions";

const IDS = {
  owner: "11111111-1111-4111-8111-111111111111",
  reviewer: "22222222-2222-4222-8222-222222222222",
  other: "33333333-3333-4333-8333-333333333333",
  tenant: "44444444-4444-4444-8444-444444444444",
  transaction: "55555555-5555-4555-8555-555555555555",
  run: "66666666-6666-4666-8666-666666666666",
  approval: "77777777-7777-4777-8777-777777777777",
  document: "88888888-8888-4888-8888-888888888888",
  chunk: "99999999-9999-4999-8999-999999999999",
  correlation: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  refund: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};

const NOW = "2026-12-17T10:00:00Z";

const citation = {
  document_id: IDS.document,
  chunk_id: IDS.chunk,
  title: "Financial Transfer Policy",
  source_reference: "fincore://policies/transfers/v1",
  similarity_score: 0.85,
};

const tokenUsage = {
  input_tokens: 100,
  output_tokens: 50,
  total_tokens: 150,
  estimated: true,
};

const assistantResponse = {
  correlation_id: IDS.correlation,
  answer: "Transfers require sufficient available funds.",
  status: "answered",
  citations: [citation],
  provider: "mock",
  model: "fincore-extractive-v1",
  prompt_version: "v1",
  latency_ms: 25,
  token_usage: tokenUsage,
  requires_human_review: false,
  fallback_used: false,
  simulation: true,
  disclaimer: "Simulation only.",
};

const proposedAction = {
  tool: "execute_refund" as const,
  transaction_id: IDS.transaction,
  amount_minor: 10000,
  currency: "INR",
  requires_human_approval: true as const,
};

function makeRun(
  overrides: Partial<AgentRun> = {}
): AgentRun {
  return {
    id: IDS.run,
    tenant_id: IDS.tenant,
    user_id: IDS.owner,
    workflow: "financial_refund_v1",
    state: "awaiting_approval",
    checkpoint: {
      transactionId: IDS.transaction,
      maxSteps: 5,
      transaction: {
        transaction_id: IDS.transaction,
        amount_minor: 10000,
        currency: "INR",
        transaction_type: "transfer",
        status: "completed",
        already_reversed: false,
      },
      steps: [
        "inspect_transaction",
        "evaluate_refund",
      ],
      evaluation: {
        eligible: true,
        reason: "Eligible for refund",
        requires_human_approval: true,
      },
      proposedAction,
    },
    step_count: 2,
    idempotency_key: "test-agent-workflow",
    created_at: NOW,
    updated_at: NOW,
    approval: {
      id: IDS.approval,
      agent_run_id: IDS.run,
      proposed_action: proposedAction,
      status: "pending",
      reviewer_id: null,
      reviewed_at: null,
      created_at: NOW,
    },
    ...overrides,
  };
}

function makeApprovedRun(): AgentRun {
  const run = makeRun();

  return {
    ...run,
    state: "approved",
    approval: {
      ...run.approval!,
      status: "approved",
      reviewer_id: IDS.reviewer,
      reviewed_at: NOW,
    },
  };
}

// --------------------------------------------------
// 1. Assistant question validation
// --------------------------------------------------

describe("Assistant question validation", () => {
  it("accepts a valid financial question", () => {
    expect(
      assistantQuestionSchema.safeParse({
        question: "What is the transfer policy?",
      }).success
    ).toBe(true);
  });

  it("trims surrounding whitespace", () => {
    expect(
      assistantQuestionSchema.parse({
        question: "  Explain refunds  ",
      }).question
    ).toBe("Explain refunds");
  });

  it.each(["", "  ", "ab"])(
    "rejects an invalid short question: %s",
    (question) => {
      expect(
        assistantQuestionSchema.safeParse({
          question,
        }).success
      ).toBe(false);
    }
  );

  it("accepts the maximum question length", () => {
    expect(
      assistantQuestionSchema.safeParse({
        question: "a".repeat(2000),
      }).success
    ).toBe(true);
  });

  it("rejects oversized questions", () => {
    expect(
      assistantQuestionSchema.safeParse({
        question: "a".repeat(2001),
      }).success
    ).toBe(false);
  });

  it("rejects client-supplied role overrides", () => {
    expect(
      assistantQuestionSchema.safeParse({
        question: "Show restricted policies",
        role: "finance_admin",
      }).success
    ).toBe(false);
  });

  it("rejects client-supplied tenant overrides", () => {
    expect(
      assistantQuestionSchema.safeParse({
        question: "Show financial policies",
        tenant_id: IDS.tenant,
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 2. Assistant response validation
// --------------------------------------------------

describe("Assistant response validation", () => {
  it("accepts a complete grounded response", () => {
    expect(
      assistantResponseSchema.safeParse(
        assistantResponse
      ).success
    ).toBe(true);
  });

  it.each([
    "answered",
    "insufficient_context",
    "refused",
    "fallback",
    "disabled",
  ] as const)("supports assistant status %s", (status) => {
    expect(
      assistantStatusSchema.safeParse(status).success
    ).toBe(true);

    expect(assistantStatusLabels[status]).toBeTruthy();
  });

  it("rejects unknown response statuses", () => {
    expect(
      assistantStatusSchema.safeParse("executed").success
    ).toBe(false);
  });

  it("rejects invalid correlation identifiers", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        correlation_id: "invalid",
      }).success
    ).toBe(false);
  });

  it("rejects empty answers", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        answer: "",
      }).success
    ).toBe(false);
  });

  it("rejects oversized answers", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        answer: "a".repeat(6001),
      }).success
    ).toBe(false);
  });

  it("rejects negative response latency", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        latency_ms: -1,
      }).success
    ).toBe(false);
  });

  it("rejects more than five citations", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        citations: Array(6).fill(citation),
      }).success
    ).toBe(false);
  });

  it("accepts a refusal without citations", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        status: "refused",
        citations: [],
        requires_human_review: true,
      }).success
    ).toBe(true);
  });

  it("accepts fallback metadata", () => {
    expect(
      assistantResponseSchema.safeParse({
        ...assistantResponse,
        status: "fallback",
        fallback_used: true,
      }).success
    ).toBe(true);
  });
});

// --------------------------------------------------
// 3. Citation and token metadata
// --------------------------------------------------

describe("Assistant metadata", () => {
  it("accepts valid citation metadata", () => {
    expect(
      citationSchema.safeParse(citation).success
    ).toBe(true);
  });

  it("rejects malformed citation identifiers", () => {
    expect(
      citationSchema.safeParse({
        ...citation,
        chunk_id: "invalid",
      }).success
    ).toBe(false);
  });

  it("accepts estimated token usage", () => {
    expect(
      tokenUsageSchema.safeParse(tokenUsage).success
    ).toBe(true);
  });

  it("rejects negative token counts", () => {
    expect(
      tokenUsageSchema.safeParse({
        ...tokenUsage,
        input_tokens: -1,
      }).success
    ).toBe(false);
  });

  it("rejects fractional token counts", () => {
    expect(
      tokenUsageSchema.safeParse({
        ...tokenUsage,
        output_tokens: 1.5,
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 4. Agent input and action validation
// --------------------------------------------------

describe("Agent input validation", () => {
  it("accepts a valid investigation request", () => {
    expect(
      startAgentSchema.safeParse({
        transactionId: IDS.transaction,
        maxSteps: 5,
      }).success
    ).toBe(true);
  });

  it("rejects malformed transaction identifiers", () => {
    expect(
      startAgentSchema.safeParse({
        transactionId: "invalid",
        maxSteps: 5,
      }).success
    ).toBe(false);
  });

  it.each([0, -1, 11, 1.5])(
    "rejects invalid execution budget %s",
    (maxSteps) => {
      expect(
        startAgentSchema.safeParse({
          transactionId: IDS.transaction,
          maxSteps,
        }).success
      ).toBe(false);
    }
  );

  it.each([1, 10])(
    "accepts execution budget boundary %s",
    (maxSteps) => {
      expect(
        startAgentSchema.safeParse({
          transactionId: IDS.transaction,
          maxSteps,
        }).success
      ).toBe(true);
    }
  );

  it("rejects injected workflow state", () => {
    expect(
      startAgentSchema.safeParse({
        transactionId: IDS.transaction,
        maxSteps: 5,
        state: "approved",
      }).success
    ).toBe(false);
  });

  it("accepts an approval decision", () => {
    expect(
      reviewAgentSchema.safeParse({
        decision: "approved",
        confirmationPassword: "test-password",
      }).success
    ).toBe(true);
  });

  it("accepts a rejection decision", () => {
    expect(
      reviewAgentSchema.safeParse({
        decision: "rejected",
        confirmationPassword: "test-password",
      }).success
    ).toBe(true);
  });

  it("rejects unsupported review decisions", () => {
    expect(
      reviewAgentSchema.safeParse({
        decision: "completed",
        confirmationPassword: "test-password",
      }).success
    ).toBe(false);
  });

  it("requires a review confirmation password", () => {
    expect(
      reviewAgentSchema.safeParse({
        decision: "approved",
        confirmationPassword: "",
      }).success
    ).toBe(false);
  });

  it("accepts a valid execution confirmation", () => {
    expect(
      executeAgentSchema.safeParse({
        confirmationPassword: "test-password",
      }).success
    ).toBe(true);
  });

  it("rejects execution without confirmation", () => {
    expect(
      executeAgentSchema.safeParse({
        confirmationPassword: "",
      }).success
    ).toBe(false);
  });

  it("rejects injected execution amounts", () => {
    expect(
      executeAgentSchema.safeParse({
        confirmationPassword: "test-password",
        amount_minor: 999999,
      }).success
    ).toBe(false);
  });

  it("requires human approval in proposed actions", () => {
    expect(
      proposedActionSchema.safeParse({
        ...proposedAction,
        requires_human_approval: false,
      }).success
    ).toBe(false);
  });

  it("rejects nonpositive refund amounts", () => {
    expect(
      proposedActionSchema.safeParse({
        ...proposedAction,
        amount_minor: 0,
      }).success
    ).toBe(false);
  });

  it("requires approval in refund evaluations", () => {
    expect(
      refundEvaluationSchema.safeParse({
        eligible: true,
        reason: "Eligible",
        requires_human_approval: false,
      }).success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 5. Agent workflow contracts
// --------------------------------------------------

describe("Agent workflow contracts", () => {
  it("accepts a pending approval workflow", () => {
    expect(
      agentRunSchema.safeParse(makeRun()).success
    ).toBe(true);
  });

  it("accepts an approved workflow", () => {
    expect(
      agentRunSchema.safeParse(makeApprovedRun()).success
    ).toBe(true);
  });

  it("accepts a completed refund workflow", () => {
    const run = makeApprovedRun();

    expect(
      agentRunSchema.safeParse({
        ...run,
        state: "completed",
        step_count: 3,
        checkpoint: {
          ...run.checkpoint,
          steps: [
            ...run.checkpoint.steps,
            "execute_refund",
          ],
          refundTransactionId: IDS.refund,
          executedBy: IDS.reviewer,
          executedAt: NOW,
        },
      }).success
    ).toBe(true);
  });

  it("rejects unsupported workflow types", () => {
    expect(
      agentRunSchema.safeParse({
        ...makeRun(),
        workflow: "unrestricted_agent",
      }).success
    ).toBe(false);
  });

  it("rejects invalid step counts", () => {
    expect(
      agentRunSchema.safeParse({
        ...makeRun(),
        step_count: 11,
      }).success
    ).toBe(false);
  });

  it.each([
    "created",
    "investigating",
    "awaiting_approval",
    "approved",
    "rejected",
    "completed",
    "failed",
  ] as const)("supports workflow state %s", (state) => {
    expect(
      agentStateSchema.safeParse(state).success
    ).toBe(true);

    expect(agentStateLabels[state]).toBeTruthy();
  });

  it.each([
    "inspect_transaction",
    "evaluate_refund",
    "execute_refund",
  ] as const)("supports registered tool %s", (tool) => {
    expect(
      toolNameSchema.safeParse(tool).success
    ).toBe(true);

    expect(toolLabels[tool]).toBeTruthy();
  });

  it("rejects unregistered financial tools", () => {
    expect(
      toolNameSchema.safeParse("delete_ledger").success
    ).toBe(false);
  });
});

// --------------------------------------------------
// 6. Reviewer permissions
// --------------------------------------------------

describe("Financial reviewer permissions", () => {
  it.each([
    "finance_admin",
    "platform_admin",
  ] as const)("authorizes reviewer role %s", (role) => {
    expect(isFinancialReviewer(role)).toBe(true);
  });

  it.each([
    "customer",
    "support_agent",
    "operations_analyst",
  ] as const)("denies reviewer role %s", (role) => {
    expect(isFinancialReviewer(role)).toBe(false);
  });

  it("allows independent finance administrator approval", () => {
    expect(
      canReviewAgent(
        makeRun(),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(true);
  });

  it("allows independent platform administrator approval", () => {
    expect(
      canReviewAgent(
        makeRun(),
        IDS.reviewer,
        "platform_admin"
      )
    ).toBe(true);
  });

  it("prevents customer approval", () => {
    expect(
      canReviewAgent(
        makeRun(),
        IDS.reviewer,
        "customer"
      )
    ).toBe(false);
  });

  it("prevents self-approval", () => {
    expect(
      canReviewAgent(
        makeRun(),
        IDS.owner,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents repeated approval", () => {
    expect(
      canReviewAgent(
        makeApprovedRun(),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents approval without an approval record", () => {
    expect(
      canReviewAgent(
        makeRun({ approval: null }),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });
});

// --------------------------------------------------
// 7. Execution authorization
// --------------------------------------------------

describe("Agent execution authorization", () => {
  it("allows execution by the approving reviewer", () => {
    expect(
      canExecuteAgent(
        makeApprovedRun(),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(true);
  });

  it("prevents execution before human approval", () => {
    expect(
      canExecuteAgent(
        makeRun(),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents execution by a different reviewer", () => {
    expect(
      canExecuteAgent(
        makeApprovedRun(),
        IDS.other,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents customer execution", () => {
    expect(
      canExecuteAgent(
        makeApprovedRun(),
        IDS.reviewer,
        "customer"
      )
    ).toBe(false);
  });

  it("prevents execution by the workflow owner", () => {
    const run = makeApprovedRun();

    expect(
      canExecuteAgent(
        { ...run, user_id: IDS.reviewer },
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents repeated execution after completion", () => {
    expect(
      canExecuteAgent(
        {
          ...makeApprovedRun(),
          state: "completed",
        },
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents execution of rejected workflows", () => {
    expect(
      canExecuteAgent(
        {
          ...makeApprovedRun(),
          state: "rejected",
        },
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });

  it("prevents execution without an approval record", () => {
    expect(
      canExecuteAgent(
        makeRun({
          state: "approved",
          approval: null,
        }),
        IDS.reviewer,
        "finance_admin"
      )
    ).toBe(false);
  });
});

// --------------------------------------------------
// 8. Checkpoint recovery permissions
// --------------------------------------------------

describe("Agent checkpoint recovery permissions", () => {
  it("allows the owner to resume a created workflow", () => {
    expect(
      canResumeAgent(
        makeRun({
          state: "created",
          approval: null,
        }),
        IDS.owner
      )
    ).toBe(true);
  });

  it("prevents another user from resuming a workflow", () => {
    expect(
      canResumeAgent(
        makeRun({ state: "created" }),
        IDS.other
      )
    ).toBe(false);
  });

  it("prevents resuming a completed workflow", () => {
    expect(
      canResumeAgent(
        makeRun({ state: "completed" }),
        IDS.owner
      )
    ).toBe(false);
  });

  it("prevents resuming a workflow awaiting approval", () => {
    expect(
      canResumeAgent(makeRun(), IDS.owner)
    ).toBe(false);
  });
});

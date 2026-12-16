import { PoolClient } from "pg";
import { z } from "zod";

import { pool, withTransaction } from "../config/db";
import { env } from "../config/env";
import { AuthUser } from "../middleware/auth";
import { AppError } from "../utils/errors";
import { audit } from "../utils/audit";
import { postTransaction } from "./ledger";


const WORKFLOW = "financial_refund_v1";

const REVIEWERS = [
  "finance_admin",
  "platform_admin",
];

const STAFF = [
  "support_agent",
  "operations_analyst",
  ...REVIEWERS,
];


const planSchema = z.object({
  state: z.enum([
    "awaiting_approval",
    "rejected",
    "failed",
  ]),

  steps: z.array(z.enum([
    "inspect_transaction",
    "evaluate_refund",
  ])).max(2),

  step_count: z.number().int().min(0).max(2),

  evaluation: z.object({
    eligible: z.boolean(),
    reason: z.string(),
    requires_human_approval: z.literal(true),
  }),

  proposed_action: z.object({
    tool: z.literal("execute_refund"),
    transaction_id: z.string().uuid(),
    amount_minor: z.number().int().positive(),
    currency: z.string().length(3),
    requires_human_approval: z.literal(true),
  }).nullable(),

  simulation: z.literal(true),
});


function analyticsUrl() {
  const configured =
    process.env.ANALYTICS_URL ||
    "http://analytics:8000";

  return (
    process.env.RUNNING_IN_DOCKER === "true"
      ? configured
      : configured.replace(
          "http://analytics:8000",
          `http://127.0.0.1:${
            process.env.ANALYTICS_PORT || "8100"
          }`
        )
  ).replace(/\/+$/, "");
}


function requireReviewer(actor: AuthUser) {
  if (!REVIEWERS.includes(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Financial reviewer required"
    );
  }
}


async function verifyActor(
  client: PoolClient,
  actor: AuthUser
) {
  const result = await client.query(`
    SELECT u.id
    FROM users u
    JOIN sessions s ON s.user_id = u.id
    WHERE u.id = $1
      AND u.tenant_id = $2
      AND u.role = $3
      AND u.active = TRUE
      AND s.id = $4
      AND s.revoked_at IS NULL
      AND s.expires_at > NOW()
    FOR SHARE OF u, s
  `, [
    actor.id,
    actor.tenantId,
    actor.role,
    actor.sessionId,
  ]);

  if (!result.rowCount) {
    throw new AppError(
      403,
      "INVALID_ACTOR",
      "Actor is no longer authorized"
    );
  }
}


async function inspectTransaction(
  client: PoolClient,
  actor: AuthUser,
  transactionId: string
) {
  const result = await client.query(`
    SELECT
      t.id AS transaction_id,
      t.amount_minor,
      t.currency,
      t.type AS transaction_type,
      t.status,
      EXISTS (
        SELECT 1 FROM transactions r
        WHERE r.original_transaction_id = t.id
          AND r.type IN ('refund', 'reversal')
      ) AS already_reversed
    FROM transactions t
    JOIN wallets sw
      ON sw.id = t.source_wallet_id
    JOIN wallets dw
      ON dw.id = t.destination_wallet_id
    WHERE t.id = $1
      AND t.tenant_id = $2
      AND sw.tenant_id = $2
      AND dw.tenant_id = $2
      AND (
        $3::boolean
        OR sw.user_id = $4
        OR dw.user_id = $4
      )
  `, [
    transactionId,
    actor.tenantId,
    STAFF.includes(actor.role),
    actor.id,
  ]);

  if (!result.rowCount) {
    throw new AppError(
      404,
      "TRANSACTION_NOT_FOUND",
      "Transaction not found"
    );
  }

  const row = result.rows[0];

  const amount = Number(row.amount_minor);

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(
      409,
      "INVALID_AMOUNT",
      "Unsupported transaction amount"
    );
  }

  return {
    ...row,
    amount_minor: amount,
  };
}


async function loadRun(
  client: PoolClient,
  actor: AuthUser,
  runId: string,
  lock = false
) {
  const result = await client.query(`
    SELECT *
    FROM agent_runs
    WHERE id = $1
      AND tenant_id = $2
      AND workflow = $3
      AND (
        user_id = $4
        OR $5::boolean
      )
    ${lock ? "FOR UPDATE" : ""}
  `, [
    runId,
    actor.tenantId,
    WORKFLOW,
    actor.id,
    STAFF.includes(actor.role),
  ]);

  if (!result.rowCount) {
    throw new AppError(
      404,
      "AGENT_RUN_NOT_FOUND",
      "Agent workflow not found"
    );
  }

  return result.rows[0];
}


async function workflowAudit(
  client: PoolClient,
  actor: AuthUser,
  runId: string,
  action: string,
  metadata: Record<string, unknown> = {}
) {
  await audit(client, {
    tenantId: actor.tenantId,
    actorId: actor.id,
    action,
    resourceType: "agent_run",
    resourceId: runId,
    metadata,
  });
}


export async function getAgentRun(
  actor: AuthUser,
  runId: string
) {
  return withTransaction(async client => {
    await verifyActor(client, actor);

    const run = await loadRun(
      client, actor, runId
    );

    const approval = await client.query(`
      SELECT *
      FROM approvals
      WHERE agent_run_id = $1
    `, [run.id]);

    return {
      ...run,
      approval: approval.rows[0] ?? null,
    };
  });
}


export async function startAgentRun(
  actor: AuthUser,
  input: {
    transactionId: string;
    idempotencyKey: string;
    maxSteps: number;
  }
) {
  // Persist the initial checkpoint before calling
  // the external planning service.

  const run = await withTransaction(async client => {
    await verifyActor(client, actor);

    const lockKey = JSON.stringify([
      "agent",
      actor.tenantId,
      actor.id,
      input.idempotencyKey,
    ]);

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [lockKey]
    );

    const existing = await client.query(`
      SELECT *
      FROM agent_runs
      WHERE tenant_id = $1
        AND user_id = $2
        AND idempotency_key = $3
    `, [
      actor.tenantId,
      actor.id,
      input.idempotencyKey,
    ]);

    if (existing.rowCount) {
      const previous = existing.rows[0];

      if (
        previous.workflow !== WORKFLOW ||
        previous.checkpoint.transactionId
          !== input.transactionId ||
        previous.checkpoint.maxSteps
          !== input.maxSteps
      ) {
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Workflow key already used"
        );
      }

      return previous;
    }

    const transaction = await inspectTransaction(
      client,
      actor,
      input.transactionId
    );

    const checkpoint = {
      transactionId: input.transactionId,
      maxSteps: input.maxSteps,
      transaction,
      steps: [],
    };

    const result = await client.query(`
      INSERT INTO agent_runs (
        tenant_id,
        user_id,
        workflow,
        state,
        checkpoint,
        step_count,
        idempotency_key
      )
      VALUES (
        $1, $2, $3, 'created',
        $4::jsonb, 0, $5
      )
      RETURNING *
    `, [
      actor.tenantId,
      actor.id,
      WORKFLOW,
      JSON.stringify(checkpoint),
      input.idempotencyKey,
    ]);

    const created = result.rows[0];

    await workflowAudit(
      client,
      actor,
      created.id,
      "AGENT_RUN_CREATED"
    );

    return created;
  });

  if (run.state !== "created") {
    return getAgentRun(actor, run.id);
  }

  return resumePlanning(actor, run.id);
}


export async function resumePlanning(
  actor: AuthUser,
  runId: string
) {
  const run = await getAgentRun(actor, runId);

  if (run.user_id !== actor.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the workflow owner may resume planning"
    );
  }

  if (run.state !== "created") {
    return run;
  }

  // Refresh the transaction snapshot before planning.

  const transaction = await withTransaction(
    async client => {
      await verifyActor(client, actor);

      return inspectTransaction(
        client,
        actor,
        run.checkpoint.transactionId
      );
    }
  );

  let plan: z.infer<typeof planSchema>;

  try {
    const response = await fetch(
      `${analyticsUrl()}/v1/agents/plan`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "X-Internal-Token":
            env.INTERNAL_SERVICE_TOKEN,
        },

        body: JSON.stringify({
          transaction,
          max_steps: run.checkpoint.maxSteps,
        }),

        signal: AbortSignal.timeout(15_000),

        redirect: "error",
      }
    );

    if (!response.ok) {
      throw new Error("Planner unavailable");
    }

    plan = planSchema.parse(
      await response.json()
    );

    if (
      plan.step_count !== plan.steps.length ||
      plan.step_count > run.checkpoint.maxSteps
    ) {
      throw new Error("Invalid step count");
    }

    if (plan.state === "awaiting_approval") {
      const action = plan.proposed_action;

      if (
        !action ||
        !plan.evaluation.eligible ||
        plan.step_count !== 2 ||
        plan.steps[0] !== "inspect_transaction" ||
        plan.steps[1] !== "evaluate_refund" ||
        run.checkpoint.maxSteps < 3 ||
        action.transaction_id
          !== transaction.transaction_id ||
        action.amount_minor
          !== transaction.amount_minor ||
        action.currency !== transaction.currency ||
        transaction.status !== "completed" ||
        transaction.already_reversed ||
        !["transfer", "funding"].includes(
          transaction.transaction_type
        )
      ) {
        throw new Error("Invalid proposed action");
      }
    } else if (plan.proposed_action !== null) {
      throw new Error("Unexpected proposed action");
    }

  } catch {
    // The created checkpoint remains available
    // for a later authenticated retry.

    await withTransaction(async client => {
      await workflowAudit(
        client,
        actor,
        runId,
        "AGENT_PLANNER_UNAVAILABLE"
      );
    });

    throw new AppError(
      503,
      "AGENT_PLANNER_UNAVAILABLE",
      "Planning unavailable; workflow can be resumed"
    );
  }

  await withTransaction(async client => {
    await verifyActor(client, actor);

    const current = await loadRun(
      client, actor, runId, true
    );

    // A concurrent request may have completed
    // planning while this request was waiting.

    if (current.state !== "created") {
      return;
    }

    const checkpoint = {
      ...current.checkpoint,
      transaction,
      steps: plan.steps,
      evaluation: plan.evaluation,
      proposedAction: plan.proposed_action,
    };

    await client.query(`
      UPDATE agent_runs
      SET state = $2,
          checkpoint = $3::jsonb,
          step_count = $4,
          updated_at = NOW()
      WHERE id = $1
    `, [
      runId,
      plan.state,
      JSON.stringify(checkpoint),
      plan.step_count,
    ]);

    if (plan.state === "awaiting_approval") {
      await client.query(`
        INSERT INTO approvals (
          agent_run_id,
          proposed_action,
          status
        )
        VALUES ($1, $2::jsonb, 'pending')
      `, [
        runId,
        JSON.stringify(plan.proposed_action),
      ]);
    }

    await workflowAudit(
      client,
      actor,
      runId,
      "AGENT_PLAN_PERSISTED",
      {
        state: plan.state,
        steps: plan.steps,
        stepCount: plan.step_count,
      }
    );
  });

  return getAgentRun(actor, runId);
}


export async function reviewAgentRun(
  actor: AuthUser,
  runId: string,
  decision: "approved" | "rejected"
) {
  requireReviewer(actor);

  await withTransaction(async client => {
    await verifyActor(client, actor);

    const run = await loadRun(
      client, actor, runId, true
    );

    if (run.user_id === actor.id) {
      throw new AppError(
        403,
        "SELF_APPROVAL_FORBIDDEN",
        "Workflow owner cannot review own request"
      );
    }

    const result = await client.query(`
      SELECT *
      FROM approvals
      WHERE agent_run_id = $1
      FOR UPDATE
    `, [runId]);

    const approval = result.rows[0];

    if (!approval) {
      throw new AppError(
        409,
        "APPROVAL_NOT_FOUND",
        "No approval request exists"
      );
    }

    if (
      approval.status === decision &&
      approval.reviewer_id === actor.id
    ) {
      return;
    }

    if (
      run.state !== "awaiting_approval" ||
      approval.status !== "pending"
    ) {
      throw new AppError(
        409,
        "INVALID_WORKFLOW_STATE",
        "Workflow is not awaiting review"
      );
    }

    await client.query(`
      UPDATE approvals
      SET status = $2,
          reviewer_id = $3,
          reviewed_at = NOW()
      WHERE id = $1
    `, [
      approval.id,
      decision,
      actor.id,
    ]);

    await client.query(`
      UPDATE agent_runs
      SET state = $2,
          updated_at = NOW()
      WHERE id = $1
    `, [runId, decision]);

    await workflowAudit(
      client,
      actor,
      runId,
      "AGENT_REVIEW_" + decision.toUpperCase(),
      { approvalId: approval.id }
    );
  });

  return getAgentRun(actor, runId);
}


export async function executeAgentRun(
  actor: AuthUser,
  runId: string
) {
  requireReviewer(actor);

  await withTransaction(async client => {
    await verifyActor(client, actor);

    const run = await loadRun(
      client, actor, runId, true
    );

    const approvalResult = await client.query(`
      SELECT *
      FROM approvals
      WHERE agent_run_id = $1
      FOR UPDATE
    `, [runId]);

    const approval = approvalResult.rows[0];

    if (
      !approval ||
      approval.status !== "approved" ||
      approval.reviewer_id !== actor.id ||
      run.user_id === actor.id
    ) {
      throw new AppError(
        403,
        "APPROVAL_REQUIRED",
        "Authorized human approval required"
      );
    }

    // Safe replay of an already completed workflow.

    if (run.state === "completed") {
      return;
    }

    if (run.state !== "approved") {
      throw new AppError(
        409,
        "INVALID_WORKFLOW_STATE",
        "Workflow is not approved"
      );
    }

    if (
      run.step_count !== 2 ||
      run.step_count + 1 >
        run.checkpoint.maxSteps
    ) {
      throw new AppError(
        409,
        "STEP_LIMIT_EXCEEDED",
        "Agent execution budget exhausted"
      );
    }

    const action = approval.proposed_action;

    if (
      action.tool !== "execute_refund" ||
      action.requires_human_approval !== true ||
      action.transaction_id !==
        run.checkpoint.transactionId
    ) {
      throw new AppError(
        409,
        "INVALID_APPROVAL",
        "Approved action is invalid"
      );
    }

    // Revalidate the original transaction under lock.

    const originalResult = await client.query(`
      SELECT *
      FROM transactions
      WHERE id = $1
        AND tenant_id = $2
      FOR UPDATE
    `, [
      action.transaction_id,
      actor.tenantId,
    ]);

    const original = originalResult.rows[0];

    if (
      !original ||
      original.status !== "completed" ||
      !["transfer", "funding"].includes(
        original.type
      ) ||
      Number(original.amount_minor)
        !== action.amount_minor ||
      original.currency !== action.currency
    ) {
      throw new AppError(
        409,
        "TRANSACTION_CHANGED",
        "Original transaction is no longer refundable"
      );
    }

    const previous = await client.query(`
      SELECT id
      FROM transactions
      WHERE original_transaction_id = $1
        AND type IN ('refund', 'reversal')
    `, [original.id]);

    if (previous.rowCount) {
      throw new AppError(
        409,
        "ALREADY_REVERSED",
        "Transaction already reversed"
      );
    }

    // Reuse the existing atomic ledger engine.
    // Never directly modify wallet balances here.

    const posting = await postTransaction(
      client,
      actor,
      {
        sourceWalletId:
          original.destination_wallet_id,

        destinationWalletId:
          original.source_wallet_id,

        amountMinor:
          Number(original.amount_minor),

        idempotencyKey:
          `agent-refund:${run.id}`,

        originalTransactionId: original.id,

        type: "refund",
      }
    );

    await client.query(`
      UPDATE transactions
      SET status = 'reversed'
      WHERE id = $1
    `, [original.id]);

    const checkpoint = {
      ...run.checkpoint,

      steps: [
        ...run.checkpoint.steps,
        "execute_refund",
      ],

      refundTransactionId:
        posting.transaction.id,

      executedBy: actor.id,

      executedAt: new Date().toISOString(),
    };

    await client.query(`
      UPDATE agent_runs
      SET state = 'completed',
          checkpoint = $2::jsonb,
          step_count = step_count + 1,
          updated_at = NOW()
      WHERE id = $1
    `, [
      runId,
      JSON.stringify(checkpoint),
    ]);

    await workflowAudit(
      client,
      actor,
      runId,
      "AGENT_REFUND_COMPLETED",
      {
        approvalId: approval.id,
        refundTransactionId:
          posting.transaction.id,
        amountMinor:
          action.amount_minor,
      }
    );
  });

  return getAgentRun(actor, runId);
}
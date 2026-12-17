"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useAuth } from "@/providers/auth-provider";
import { useAgents } from "@/hooks/use-agents";
import { errorMessage } from "@/lib/api";

import {
  canReviewAgent,
  canExecuteAgent,
  canResumeAgent,
} from "@/lib/agent-permissions";

import {
  agentStateLabels,
  toolLabels,
  startAgentSchema,
} from "@/types/agents";

import { z } from "zod";

const uuidSchema = z.string().uuid();

const fieldClass =
  "w-full rounded-lg border border-border bg-white p-3 focus:outline-primary";

const buttonClass =
  "rounded-lg bg-primary px-4 py-3 text-sm font-medium text-white disabled:opacity-50";

const secondaryClass =
  "rounded-lg border border-border bg-white px-4 py-3 text-sm disabled:opacity-50";

function formatAmount(
  amount: number,
  currency: string
) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
  }).format(amount / 100);
}

export function AgentWorkspace() {
  const auth = useAuth();

  const [transactionId, setTransactionId] = useState("");
  const [maxSteps, setMaxSteps] = useState(5);
  const [lookupId, setLookupId] = useState("");
  const [runId, setRunId] = useState<string>();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const startKey = useRef<{
    signature: string;
    key: string;
  } | null>(null);

  const actionLock = useRef(false);

  const agents = useAgents(runId);
  const run = agents.run.data;

  const busy =
    agents.start.isPending ||
    agents.resume.isPending ||
    agents.review.isPending ||
    agents.execute.isPending;

  function clearMessages() {
    setMessage("");
    setError("");
  }

  async function perform(
    operation: () => Promise<void>
  ) {
    if (actionLock.current) return;

    actionLock.current = true;
    clearMessages();

    try {
      await operation();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      actionLock.current = false;
    }
  }

  async function startWorkflow(event: FormEvent) {
    event.preventDefault();

    const parsed = startAgentSchema.safeParse({
      transactionId: transactionId.trim(),
      maxSteps,
    });

    if (!parsed.success) {
      setError(
        "Enter a valid transaction UUID and a step budget from 1 to 10."
      );
      return;
    }

    await perform(async () => {
      const signature = JSON.stringify(parsed.data);

      if (startKey.current?.signature !== signature) {
        startKey.current = {
          signature,
          key: crypto.randomUUID(),
        };
      }

      const result = await agents.start.mutateAsync({
        ...parsed.data,
        key: startKey.current.key,
      });

      setRunId(result.id);
      setLookupId(result.id);
      setPassword("");

      startKey.current = null;

      setMessage("Workflow created successfully.");
    });
  }

  function loadWorkflow(event: FormEvent) {
    event.preventDefault();

    if (actionLock.current) return;

    clearMessages();

    const parsed = uuidSchema.safeParse(lookupId.trim());

    if (!parsed.success) {
      setError("Enter a valid workflow UUID.");
      return;
    }

    setPassword("");

    if (runId === parsed.data) {
      void agents.run.refetch();
    } else {
      setRunId(parsed.data);
    }
  }

  async function resumeWorkflow() {
    if (!run) return;

    await perform(async () => {
      await agents.resume.mutateAsync(run.id);
      setMessage("Workflow planning resumed.");
    });
  }

  async function reviewWorkflow(
    decision: "approved" | "rejected"
  ) {
    if (!run) return;

    if (!password || password.length > 72) {
      setError("Enter your confirmation password.");
      return;
    }

    if (!window.confirm(
      `Confirm that you want to mark this workflow as ${decision}?`
    )) {
      return;
    }

    await perform(async () => {
      try {
        await agents.review.mutateAsync({
          runId: run.id,
          decision,
          confirmationPassword: password,
        });

        setMessage(`Workflow ${decision}.`);
      } finally {
        setPassword("");
        agents.review.reset();
      }
    });
  }

  async function executeWorkflow() {
    if (!run) return;

    if (!password || password.length > 72) {
      setError("Enter your confirmation password.");
      return;
    }

    if (!window.confirm(
      "Execute the approved simulated refund? This will create a financial ledger transaction."
    )) {
      return;
    }

    await perform(async () => {
      try {
        await agents.execute.mutateAsync({
          runId: run.id,
          confirmationPassword: password,
        });

        setMessage(
          "Approved refund executed successfully."
        );
      } finally {
        setPassword("");
        agents.execute.reset();
      }
    });
  }

  if (!auth.user) return null;

  const reviewAllowed =
    !!run &&
    canReviewAgent(
      run,
      auth.user.id,
      auth.user.role
    );

  const executeAllowed =
    !!run &&
    canExecuteAgent(
      run,
      auth.user.id,
      auth.user.role
    );

  const resumeAllowed =
    !!run &&
    canResumeAgent(run, auth.user.id);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-primary">
          Supervised financial automation
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Agent Workflows
        </h1>

        <p className="mt-2 text-muted">
          Investigate transactions, evaluate refund
          eligibility and manage human approvals.
        </p>
      </header>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
        Financial agents operate with bounded execution
        budgets. Refunds require independent human approval
        and explicit execution by an authorized reviewer.
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {message && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
        >
          {message}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">
            Start refund investigation
          </h2>

          <form
            onSubmit={startWorkflow}
            className="mt-5 space-y-4"
          >
            <div>
              <label
                htmlFor="agent-transaction"
                className="mb-2 block text-sm font-medium"
              >
                Transaction ID
              </label>

              <input
                id="agent-transaction"
                value={transactionId}
                onChange={event =>
                  setTransactionId(event.target.value)
                }
                placeholder="Enter transaction UUID"
                className={fieldClass}
                disabled={busy}
                required
              />

              <p className="mt-2 text-xs text-muted">
                Copy an eligible transaction ID from the
                transaction history.
              </p>
            </div>

            <div>
              <label
                htmlFor="agent-budget"
                className="mb-2 block text-sm font-medium"
              >
                Maximum execution steps
              </label>

              <input
                id="agent-budget"
                type="number"
                min={1}
                max={10}
                step={1}
                value={maxSteps}
                onChange={event =>
                  setMaxSteps(Number(event.target.value))
                }
                className={fieldClass}
                disabled={busy}
                required
              />

              <p className="mt-2 text-xs text-muted">
                Default: 5. A complete refund workflow
                requires at least 3 steps.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className={`${buttonClass} w-full`}
            >
              {agents.start.isPending
                ? "Investigating..."
                : "Start investigation"}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">
            Retrieve existing workflow
          </h2>

          <form
            onSubmit={loadWorkflow}
            className="mt-5 space-y-4"
          >
            <div>
              <label
                htmlFor="agent-run-id"
                className="mb-2 block text-sm font-medium"
              >
                Workflow ID
              </label>

              <input
                id="agent-run-id"
                value={lookupId}
                onChange={event =>
                  setLookupId(event.target.value)
                }
                placeholder="Enter workflow UUID"
                className={fieldClass}
                disabled={busy}
                required
              />
            </div>

            <p className="text-sm text-muted">
              Customers can retrieve their own workflows.
              Authorized staff can retrieve workflows
              within their tenant.
            </p>

            <button
              type="submit"
              disabled={busy || agents.run.isFetching}
              className={`${secondaryClass} w-full`}
            >
              Load workflow
            </button>
          </form>
        </section>
      </div>

      {agents.run.isFetching && (
        <p role="status" className="text-sm text-muted">
          Loading workflow...
        </p>
      )}

      {agents.run.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(agents.run.error)}
        </p>
      )}

      {run && (
        <>
          <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Workflow status
              </h2>

              <span className={`rounded-full px-3 py-1 text-sm ${
                run.state === "completed"
                  ? "bg-green-50 text-green-800"
                  : run.state === "failed" ||
                    run.state === "rejected"
                  ? "bg-red-50 text-red-700"
                  : "bg-amber-50 text-amber-800"
              }`}>
                {agentStateLabels[run.state]}
              </span>
            </div>

            <dl className="mt-5 grid gap-5 md:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">
                  Workflow ID
                </dt>

                <dd className="mt-1 wrap-break-word text-sm">
                  {run.id}
                </dd>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(run.id);
                      setMessage("Workflow ID copied.");
                    } catch {
                      setError("Copy the displayed workflow ID manually.");
                    }
                  }}
                  className="mt-2 text-sm text-primary"
                >
                  Copy workflow ID
                </button>
              </div>

              <div>
                <dt className="text-sm text-muted">
                  Workflow type
                </dt>
                <dd className="mt-1">{run.workflow}</dd>
              </div>

              <div>
                <dt className="text-sm text-muted">
                  Transaction
                </dt>
                <dd className="mt-1 wrap-break-word text-sm">
                  {run.checkpoint.transactionId}
                </dd>
              </div>

              <div>
                <dt className="text-sm text-muted">
                  Transaction amount
                </dt>
                <dd className="mt-1 text-xl font-bold">
                  {formatAmount(
                    run.checkpoint.transaction.amount_minor,
                    run.checkpoint.transaction.currency
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-6">
              <div className="flex justify-between text-sm">
                <span>Execution budget used</span>
                <span>
                  {run.step_count}/{run.checkpoint.maxSteps}
                </span>
              </div>

              <progress
                value={run.step_count}
                max={run.checkpoint.maxSteps}
                className="mt-2 h-3 w-full accent-blue-600"
              />
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy || agents.run.isFetching}
                onClick={() => void agents.run.refetch()}
                className={secondaryClass}
              >
                Refresh status
              </button>

              {resumeAllowed && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void resumeWorkflow()}
                  className={buttonClass}
                >
                  Resume planning
                </button>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">
              Agent execution trace
            </h2>

            {run.checkpoint.steps.length === 0 ? (
              <p className="mt-4 text-sm text-muted">
                No completed tool steps yet.
              </p>
            ) : (
              <ol className="mt-5 space-y-3">
                {run.checkpoint.steps.map((step, index) => (
                  <li
                    key={`${step}-${index}`}
                    className="flex items-center gap-4 rounded-lg border border-border p-4"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-50 font-semibold text-green-700">
                      {index + 1}
                    </span>

                    <div>
                      <p className="font-medium">
                        {toolLabels[step]}
                      </p>
                      <p className="text-xs text-green-700">
                        Completed
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {run.checkpoint.evaluation && (
              <div className="mt-5 rounded-lg bg-slate-50 p-4">
                <h3 className="font-semibold">
                  Refund eligibility
                </h3>

                <p className="mt-2 text-sm">
                  {run.checkpoint.evaluation.eligible
                    ? "Eligible for human review"
                    : "Not eligible"}
                </p>

                <p className="mt-2 text-sm text-muted">
                  {run.checkpoint.evaluation.reason}
                </p>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">
              Human approval
            </h2>

            {run.approval ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-semibold">
                    Proposed action: Execute refund
                  </p>

                  <p className="mt-2 text-2xl font-bold">
                    {formatAmount(
                      run.approval.proposed_action.amount_minor,
                      run.approval.proposed_action.currency
                    )}
                  </p>

                  <p className="mt-2 text-sm">
                    Approval status: {run.approval.status}
                  </p>
                </div>

                {run.approval.reviewer_id && (
                  <p className="wrap-break-word text-sm text-muted">
                    Reviewer: {run.approval.reviewer_id}
                  </p>
                )}

                {run.approval.reviewed_at && (
                  <p className="text-sm text-muted">
                    Reviewed:{" "}
                    {new Date(
                      run.approval.reviewed_at
                    ).toLocaleString("en-IN")}
                  </p>
                )}

                {(reviewAllowed || executeAllowed) && (
                  <div className="space-y-3">
                    <label
                      htmlFor="review-password"
                      className="block text-sm font-medium"
                    >
                      Confirmation password
                    </label>

                    <input
                      id="review-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      maxLength={72}
                      disabled={busy}
                      onChange={event =>
                        setPassword(event.target.value)
                      }
                      className={fieldClass}
                    />

                    {reviewAllowed && (
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={busy || !password}
                          onClick={() =>
                            void reviewWorkflow("approved")
                          }
                          className="rounded-lg bg-green-700 px-5 py-3 text-sm text-white disabled:opacity-50"
                        >
                          Approve refund
                        </button>

                        <button
                          type="button"
                          disabled={busy || !password}
                          onClick={() =>
                            void reviewWorkflow("rejected")
                          }
                          className="rounded-lg bg-red-700 px-5 py-3 text-sm text-white disabled:opacity-50"
                        >
                          Reject refund
                        </button>
                      </div>
                    )}

                    {executeAllowed && (
                      <button
                        type="button"
                        disabled={busy || !password}
                        onClick={() => void executeWorkflow()}
                        className={buttonClass}
                      >
                        Execute approved refund
                      </button>
                    )}
                  </div>
                )}

                {!reviewAllowed &&
                  !executeAllowed &&
                  run.state === "awaiting_approval" && (
                    <p className="text-sm text-muted">
                      Awaiting an independent authorized
                      financial reviewer. Share the workflow
                      ID with the reviewer.
                    </p>
                  )}

                {!executeAllowed &&
                  run.state === "approved" && (
                    <p className="text-sm text-muted">
                      Awaiting execution by the administrator
                      who approved this workflow.
                    </p>
                  )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-muted">
                No approval request exists for this workflow.
              </p>
            )}
          </section>

          {run.state === "completed" &&
            run.checkpoint.refundTransactionId && (
              <section className="rounded-xl border border-green-200 bg-green-50 p-6">
                <h2 className="text-lg font-semibold text-green-800">
                  Refund completed
                </h2>

                <p className="mt-3 text-sm">
                  The approved refund was posted through
                  the financial ledger.
                </p>

                <p className="mt-3 wrap-break-word text-sm">
                  Refund transaction ID:{" "}
                  {run.checkpoint.refundTransactionId}
                </p>

                {run.checkpoint.executedAt && (
                  <p className="mt-2 text-sm">
                    Executed:{" "}
                    {new Date(
                      run.checkpoint.executedAt
                    ).toLocaleString("en-IN")}
                  </p>
                )}
              </section>
            )}
        </>
      )}
    </div>
  );
}
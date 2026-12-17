
"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import {
  Activity,
  Wallet,
  ArrowLeftRight,
  ShieldAlert,
  MessageSquare,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

import { useAuth } from "@/providers/auth-provider";

import {
  useOperationsSummary,
  useNotificationSummary,
  useReconciliationRuns,
  useReconciliationFindings,
  useSupportDisputes,
  useUpdateDispute,
  useAuditEvents,
  OPERATIONS_PAGE_SIZE,
} from "@/hooks/use-operations";

import {
  canUpdateDispute,
  updateDisputeSchema,
} from "@/types/operations";

import type {
  SupportDispute,
  UpdateDisputeInput,
} from "@/types/operations";

import { errorMessage } from "@/lib/api";

const panel =
  "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";

const button =
  "rounded-lg border border-slate-200 bg-white px-4 py-2 " +
  "text-sm font-medium hover:bg-slate-50 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton =
  "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium " +
  "text-white hover:bg-blue-700 disabled:opacity-50";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white " +
  "px-3 py-2 text-sm";

function money(value: number | null) {
  if (value === null) return "Unavailable";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(value / 100);
}

function date(value: string) {
  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString("en-IN");
}

function humanize(value: string) {
  return value.replaceAll("_", " ");
}

function Heading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-bold text-slate-900">
        {title}
      </h1>

      <p className="mt-2 text-sm text-slate-500">
        {description}
      </p>
    </header>
  );
}

function Status({ value }: { value: string }) {
  const success = [
    "matched",
    "completed",
    "resolved",
    "sent",
  ].includes(value);

  const danger = [
    "failed",
    "rejected",
    "mismatch",
  ].includes(value);

  const color = success
    ? "bg-green-50 text-green-700"
    : danger
      ? "bg-red-50 text-red-700"
      : "bg-amber-50 text-amber-800";

  return (
    <span
      className={
        `inline-block rounded-full px-3 py-1 ` +
        `text-xs font-medium capitalize ${color}`
      }
    >
      {humanize(value)}
    </span>
  );
}

function ErrorNotice({ error }: { error: unknown }) {
  return (
    <div
      role="alert"
      className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
    >
      {errorMessage(error)}
    </div>
  );
}

function Loading() {
  return (
    <p role="status" className="p-5 text-sm text-slate-500">
      Loading records...
    </p>
  );
}

function Empty({ message }: { message: string }) {
  return (
    <p className="p-5 text-sm text-slate-500">
      {message}
    </p>
  );
}

function RefreshButton({
  onClick,
  busy,
}: {
  onClick: () => void;
  busy: boolean;
}) {
  return (
    <button
      type="button"
      className={`${button} inline-flex items-center gap-2`}
      onClick={onClick}
      disabled={busy}
    >
      <RefreshCw
        size={15}
        className={busy ? "animate-spin" : ""}
      />
      Refresh
    </button>
  );
}

function Pagination({
  page,
  count,
  setPage,
  busy = false,
}: {
  page: number;
  count: number;
  setPage: (page: number) => void;
  busy?: boolean;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-500">
        Page {page + 1} · {count} records
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          className={button}
          disabled={busy || page === 0}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>

        <button
          type="button"
          className={button}
          disabled={
            busy || count < OPERATIONS_PAGE_SIZE
          }
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-slate-50 text-slate-600">
          <tr>
            {headers.map(header => (
              <th
                key={header}
                scope="col"
                className="whitespace-nowrap px-4 py-3 font-medium"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {children}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ children }: { children: ReactNode }) {
  return (
    <td className="px-4 py-3 align-top text-slate-700">
      {children}
    </td>
  );
}

function Identifier({ value }: { value: string }) {
  return (
    <span className="break-all font-mono text-xs">
      {value}
    </span>
  );
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
}) {
  return (
    <section className={panel}>
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-slate-500">
          {label}
        </span>

        <span className="text-blue-600">
          {icon}
        </span>
      </div>

      <p className="text-3xl font-bold text-slate-900">
        {typeof value === "number"
          ? value.toLocaleString("en-IN")
          : value}
      </p>
    </section>
  );
}

// --------------------------------------------------
// 1. Operations dashboard
// --------------------------------------------------

export function OperationsWorkspace() {
  const summary = useOperationsSummary();
  const notifications = useNotificationSummary();

  const data = summary.data;

  const notificationTotal =
    notifications.data?.reduce(
      (sum, row) => sum + row.count,
      0
    ) ?? 0;

  return (
    <div className="space-y-6">
      <Heading
        title="Operations Dashboard"
        description="Tenant-scoped financial monitoring and operational health."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Simulation environment · Refreshes every 30 seconds
        </p>

        <RefreshButton
          busy={
            summary.isFetching ||
            notifications.isFetching
          }
          onClick={() => {
            void summary.refetch();
            void notifications.refetch();
          }}
        />
      </div>

      {summary.isPending && <Loading />}

      {summary.isError && (
        <ErrorNotice error={summary.error} />
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Wallets"
              value={data.wallets}
              icon={<Wallet size={22} />}
            />

            <Metric
              label="Transactions"
              value={data.transactions}
              icon={<ArrowLeftRight size={22} />}
            />

            <Metric
              label="Open disputes"
              value={data.open_disputes}
              icon={<MessageSquare size={22} />}
            />

            <Metric
              label="Open risk alerts"
              value={data.risk_alerts}
              icon={<ShieldAlert size={22} />}
            />
          </div>

          <section className={panel}>
            <div className="flex items-center gap-3">
              {data.ledger_difference_minor === 0 ? (
                <CheckCircle2
                  className="text-green-600"
                  size={28}
                />
              ) : (
                <AlertTriangle
                  className="text-red-600"
                  size={28}
                />
              )}

              <div>
                <h2 className="font-semibold">
                  Ledger integrity
                </h2>

                <p className="text-sm text-slate-500">
                  Aggregate debit and credit difference
                </p>
              </div>
            </div>

            <p className="mt-4 text-3xl font-bold">
              {money(data.ledger_difference_minor)}
            </p>

            <p className="mt-2 text-sm">
              {data.ledger_difference_minor === 0
                ? "Aggregate ledger is balanced."
                : "Ledger imbalance requires investigation."}
            </p>

            <p className="mt-2 text-xs text-slate-500">
              Aggregate balance alone does not establish
              transaction-level correctness.
            </p>
          </section>
        </>
      )}

      <section className={panel}>
        <div className="mb-4 flex items-center gap-2">
          <Activity size={20} />

          <h2 className="font-semibold">
            Notification delivery
          </h2>
        </div>

        {notifications.isPending && <Loading />}

        {notifications.isError && (
          <ErrorNotice error={notifications.error} />
        )}

        {notifications.data?.length === 0 && (
          <Empty message="No notification records." />
        )}

        {notifications.data?.map(row => (
          <div
            key={`${row.channel}-${row.status}`}
            className="mb-4"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm uppercase">
                {row.channel}
              </span>

              <Status value={row.status} />

              <span className="text-sm font-semibold">
                {row.count}
              </span>
            </div>

            <div className="h-2 rounded-full bg-slate-100">
              <div
                className={
                  `h-2 rounded-full ${
                    row.status === "failed"
                      ? "bg-red-500"
                      : row.status === "sent"
                        ? "bg-green-500"
                        : "bg-blue-500"
                  }`
                }
                style={{
                  width: `${
                    notificationTotal
                      ? row.count /
                        notificationTotal * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        ))}

        <p className="text-xs text-slate-500">
          Delivery status reflects the configured provider,
          including simulated delivery.
        </p>
      </section>
    </div>
  );
}

// --------------------------------------------------
// 2. Reconciliation workspace
// --------------------------------------------------

export function ReconciliationWorkspace() {
  const [page, setPage] = useState(0);
  const [runId, setRunId] = useState("");
  const [findingPage, setFindingPage] = useState(0);

  const runs = useReconciliationRuns(page);

  const findings = useReconciliationFindings(
    runId,
    findingPage
  );

  return (
    <div className="space-y-6">
      <Heading
        title="Payment Reconciliation"
        description="Inspect reconciliation runs and investigate settlement exceptions."
      />

      <section className={panel}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold">
            Reconciliation runs
          </h2>

          <RefreshButton
            busy={runs.isFetching}
            onClick={() => void runs.refetch()}
          />
        </div>

        {runs.isPending && <Loading />}

        {runs.isError && (
          <ErrorNotice error={runs.error} />
        )}

        {runs.data?.length === 0 && (
          <Empty message="No reconciliation runs available." />
        )}

        {!!runs.data?.length && (
          <Table
            headers={[
              "Run ID",
              "Status",
              "Payments checked",
              "Exceptions",
              "Created",
              "Action",
            ]}
          >
            {runs.data.map(run => (
              <tr key={run.id}>
                <Cell>
                  <Identifier value={run.id} />
                </Cell>

                <Cell>
                  <Status value={run.status} />
                </Cell>

                <Cell>{run.checked_count}</Cell>

                <Cell>{run.exception_count}</Cell>

                <Cell>{date(run.created_at)}</Cell>

                <Cell>
                  <button
                    type="button"
                    className={button}
                    aria-pressed={runId === run.id}
                    onClick={() => {
                      setRunId(run.id);
                      setFindingPage(0);
                    }}
                  >
                    View findings
                  </button>
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={runs.data?.length ?? 0}
          setPage={setPage}
          busy={runs.isFetching}
        />
      </section>

      <section className={panel}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold">
            Reconciliation findings
          </h2>

          {runId && (
            <RefreshButton
              busy={findings.isFetching}
              onClick={() => void findings.refetch()}
            />
          )}
        </div>

        {!runId ? (
          <Empty message="Select a reconciliation run to inspect its findings." />
        ) : (
          <>
            <p className="mb-4 break-all text-xs text-slate-500">
              Selected run: {runId}
            </p>

            {findings.isPending && <Loading />}

            {findings.isError && (
              <ErrorNotice error={findings.error} />
            )}

            {findings.data?.length === 0 && (
              <Empty message="No exceptions recorded on this page." />
            )}

            {!!findings.data?.length && (
              <Table
                headers={[
                  "Payment ID",
                  "Finding",
                  "Expected",
                  "Received",
                  "Difference",
                  "Recorded",
                ]}
              >
                {findings.data.map(finding => (
                  <tr key={finding.id}>
                    <Cell>
                      <Identifier
                        value={finding.payment_intent_id}
                      />
                    </Cell>

                    <Cell>
                      <span className="font-medium text-amber-700">
                        {humanize(finding.finding_type)}
                      </span>
                    </Cell>

                    <Cell>
                      {money(finding.expected_minor)}
                    </Cell>

                    <Cell>
                      {money(finding.received_minor)}
                    </Cell>

                    <Cell>
                      {money(
                        finding.expected_minor === null ||
                        finding.received_minor === null
                          ? null
                          : finding.received_minor -
                            finding.expected_minor
                      )}
                    </Cell>

                    <Cell>
                      {date(finding.created_at)}
                    </Cell>
                  </tr>
                ))}
              </Table>
            )}

            <Pagination
              page={findingPage}
              count={findings.data?.length ?? 0}
              setPage={setFindingPage}
              busy={findings.isFetching}
            />
          </>
        )}

        <p className="mt-4 text-xs text-slate-500">
          Amounts are displayed in INR for the current
          simulation environment. Findings are read-only
          historical records and do not modify the ledger.
        </p>
      </section>
    </div>
  );
}

// --------------------------------------------------
// 3. Support workspace
// --------------------------------------------------

function DisputeEditor({
  dispute,
  onClose,
}: {
  dispute: SupportDispute;
  onClose: () => void;
}) {
  const mutation = useUpdateDispute();

  const [status, setStatus] =
    useState<UpdateDisputeInput["status"]>(
      "investigating"
    );

  const [resolution, setResolution] = useState(
    dispute.resolution ?? ""
  );

  const [validationError, setValidationError] =
    useState("");

  return (
    <form
      className={`${panel} space-y-4`}
      onSubmit={async event => {
        event.preventDefault();

        setValidationError("");

        const parsed = updateDisputeSchema.safeParse({
          status,
          resolution,
        });

        if (!parsed.success) {
          setValidationError(
            parsed.error.issues[0]?.message ??
              "Invalid case update."
          );
          return;
        }

        if (
          ["resolved", "rejected"].includes(status) &&
          !window.confirm(
            `Mark this dispute as ${status}? ` +
            "This closes the case."
          )
        ) {
          return;
        }

        try {
          await mutation.mutateAsync({
            id: dispute.id,
            body: parsed.data,
          });

          onClose();
        } catch {
          // The mutation error is rendered below.
        }
      }}
    >
      <h2 className="font-semibold">
        Update support case
      </h2>

      <p className="break-all text-xs text-slate-500">
        {dispute.id}
      </p>

      <div>
        <label
          htmlFor="dispute-status"
          className="mb-2 block text-sm font-medium"
        >
          New status
        </label>

        <select
          id="dispute-status"
          className={inputClass}
          value={status}
          onChange={event =>
            setStatus(
              event.target.value as
                UpdateDisputeInput["status"]
            )
          }
        >
          <option value="investigating">
            Investigating
          </option>

          <option value="resolved">
            Resolved
          </option>

          <option value="rejected">
            Rejected
          </option>
        </select>
      </div>

      <div>
        <label
          htmlFor="dispute-resolution"
          className="mb-2 block text-sm font-medium"
        >
          Resolution or investigation notes
        </label>

        <textarea
          id="dispute-resolution"
          className={inputClass}
          rows={4}
          minLength={5}
          maxLength={1000}
          required
          value={resolution}
          onChange={event =>
            setResolution(event.target.value)
          }
        />
      </div>

      {validationError && (
        <p role="alert" className="text-sm text-red-600">
          {validationError}
        </p>
      )}

      {mutation.isError && (
        <ErrorNotice error={mutation.error} />
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          className={primaryButton}
          disabled={mutation.isPending}
        >
          {mutation.isPending
            ? "Saving..."
            : "Save case update"}
        </button>

        <button
          type="button"
          className={button}
          disabled={mutation.isPending}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>

      <p className="text-xs text-slate-500">
        Updating a dispute does not execute a refund
        or move customer funds.
      </p>
    </form>
  );
}

export function SupportWorkspace() {
  const auth = useAuth();

  const [page, setPage] = useState(0);
  const [selected, setSelected] =
    useState<SupportDispute | null>(null);

  const [notice, setNotice] = useState("");

  const disputes = useSupportDisputes(page);

  return (
    <div className="space-y-6">
      <Heading
        title="Support Workspace"
        description="Review customer disputes and manage authorized case resolutions."
      />

      {notice && (
        <p
          role="status"
          className="rounded-lg bg-green-50 p-4 text-sm text-green-700"
        >
          {notice}
        </p>
      )}

      <section className={panel}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold">
            Customer disputes
          </h2>

          <RefreshButton
            busy={disputes.isFetching}
            onClick={() => void disputes.refetch()}
          />
        </div>

        {disputes.isPending && <Loading />}

        {disputes.isError && (
          <ErrorNotice error={disputes.error} />
        )}

        {disputes.data?.length === 0 && (
          <Empty message="No customer disputes available." />
        )}

        {!!disputes.data?.length && (
          <Table
            headers={[
              "Case ID",
              "Customer / Transaction",
              "Reason",
              "Status",
              "Resolution",
              "Created",
              "Action",
            ]}
          >
            {disputes.data.map(dispute => (
              <tr key={dispute.id}>
                <Cell>
                  <Identifier value={dispute.id} />
                </Cell>

                <Cell>
                  <p className="mb-1 text-xs text-slate-500">
                    Customer
                  </p>

                  <Identifier value={dispute.user_id} />

                  <p className="mb-1 mt-3 text-xs text-slate-500">
                    Transaction
                  </p>

                  <Identifier
                    value={dispute.transaction_id}
                  />
                </Cell>

                <Cell>
                  <p className="min-w-40 whitespace-pre-wrap break-words">
                    {dispute.reason}
                  </p>
                </Cell>

                <Cell>
                  <Status value={dispute.status} />
                </Cell>

                <Cell>
                  <p className="min-w-32 whitespace-pre-wrap break-words">
                    {dispute.resolution ?? "Not recorded"}
                  </p>
                </Cell>

                <Cell>{date(dispute.created_at)}</Cell>

                <Cell>
                  {auth.user &&
                  canUpdateDispute(
                    auth.user.role,
                    dispute.status
                  ) ? (
                    <button
                      type="button"
                      className={button}
                      onClick={() => {
                        setNotice("");
                        setSelected(dispute);
                      }}
                    >
                      Update case
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Read only
                    </span>
                  )}
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={disputes.data?.length ?? 0}
          busy={disputes.isFetching}
          setPage={next => {
            setSelected(null);
            setPage(next);
          }}
        />
      </section>

      {selected && auth.user &&
        canUpdateDispute(
          auth.user.role,
          selected.status
        ) && (
          <DisputeEditor
            key={selected.id}
            dispute={selected}
            onClose={() => setSelected(null)}
          />
        )}
    </div>
  );
}

// --------------------------------------------------
// 4. Audit workspace
// --------------------------------------------------

export function AuditWorkspace() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");

  const events = useAuditEvents(page);

  const term = search.trim().toLowerCase();

  const visible = (events.data ?? []).filter(event =>
    [
      event.action,
      event.resource_type,
      event.resource_id,
      event.actor_id ?? "",
    ].some(value =>
      value.toLowerCase().includes(term)
    )
  );

  return (
    <div className="space-y-6">
      <Heading
        title="Audit Logs"
        description="Read-only financial, authentication and administrative audit history."
      />

      <section className={panel}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">
            Audit events
          </h2>

          <RefreshButton
            busy={events.isFetching}
            onClick={() => void events.refetch()}
          />
        </div>

        <div className="mb-4">
          <label
            htmlFor="audit-search"
            className="mb-2 block text-sm font-medium"
          >
            Filter current page
          </label>

          <input
            id="audit-search"
            className={inputClass}
            placeholder="Action, actor or resource ID"
            value={search}
            onChange={event =>
              setSearch(event.target.value)
            }
          />
        </div>

        {events.isPending && <Loading />}

        {events.isError && (
          <ErrorNotice error={events.error} />
        )}

        {events.data && visible.length === 0 && (
          <Empty message="No matching audit events on this page." />
        )}

        {!!visible.length && (
          <Table
            headers={[
              "Action",
              "Resource",
              "Actor",
              "Timestamp",
              "Details",
            ]}
          >
            {visible.map(event => (
              <tr key={event.id}>
                <Cell>
                  <span className="font-medium">
                    {humanize(event.action)}
                  </span>
                </Cell>

                <Cell>
                  <p className="mb-1 capitalize">
                    {humanize(event.resource_type)}
                  </p>

                  <Identifier value={event.resource_id} />
                </Cell>

                <Cell>
                  <Identifier
                    value={event.actor_id ?? "System"}
                  />
                </Cell>

                <Cell>{date(event.created_at)}</Cell>

                <Cell>
                  <button
                    type="button"
                    className={button}
                    aria-expanded={expanded === event.id}
                    onClick={() =>
                      setExpanded(
                        expanded === event.id
                          ? ""
                          : event.id
                      )
                    }
                  >
                    {expanded === event.id
                      ? "Hide details"
                      : "View details"}
                  </button>

                  {expanded === event.id && (
                    <div className="mt-3 max-w-sm rounded-lg bg-slate-50 p-3">
                      <p className="mb-2 text-xs text-slate-500">
                        Event ID
                      </p>

                      <Identifier value={event.id} />

                      <p className="mb-2 mt-3 text-xs text-slate-500">
                        Metadata
                      </p>

                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">
                        {JSON.stringify(
                          event.metadata,
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  )}
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={events.data?.length ?? 0}
          busy={events.isFetching}
          setPage={next => {
            setExpanded("");
            setPage(next);
          }}
        />

        <p className="mt-4 text-xs text-slate-500">
          Search applies to the current page only.
          Audit records cannot be edited or deleted
          through this workspace.
        </p>
      </section>
    </div>
  );
}

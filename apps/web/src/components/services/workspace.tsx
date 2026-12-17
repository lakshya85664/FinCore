
"use client";

import {
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { useQueryClient } from "@tanstack/react-query";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";
import { useAuth } from "@/providers/auth-provider";

import {
  SERVICE_PAGE_SIZE,
  useServiceWallets,
  usePayments,
  useCreatePayment,
  useStatement,
  useServiceTransactions,
  useDisputes,
  useCreateDispute,
  useNotifications,
} from "@/hooks/use-services";

import {
  paymentAmountMinor,
  displayMoney,
  displayDate,
  statusLabel,
  downloadStatement,
} from "@/lib/customer-services";

import type { ServiceWallet } from "@/types/services";

type ServiceKind =
  | "payments"
  | "statements"
  | "disputes"
  | "notifications";

const titles: Record<ServiceKind, string> = {
  payments: "Payments",
  statements: "Wallet Statements",
  disputes: "Disputes",
  notifications: "Notifications",
};

const inputClass =
  "w-full rounded-lg border border-slate-200 " +
  "bg-white px-4 py-3 outline-none " +
  "focus:border-blue-500 focus:ring-2 " +
  "focus:ring-blue-100";

const primaryClass =
  "rounded-lg bg-blue-600 px-5 py-3 " +
  "font-medium text-white hover:bg-blue-700 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const secondaryClass =
  "rounded-lg border border-slate-200 bg-white " +
  "px-4 py-2 text-sm hover:bg-slate-50 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {title}
        </h2>
        {action}
      </div>

      {children}
    </section>
  );
}

function Message({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={
        "rounded-lg border p-4 text-sm " +
        (error
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-blue-200 bg-blue-50 text-blue-800")
      }
    >
      {children}
    </div>
  );
}

function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred.";
}

function Status({ value }: { value: string }) {
  const positive = [
    "succeeded",
    "completed",
    "sent",
    "resolved",
    "active",
  ].includes(value);

  const negative = [
    "failed",
    "rejected",
    "cancelled",
    "expired",
  ].includes(value);

  const color = positive
    ? "bg-green-50 text-green-700"
    : negative
      ? "bg-red-50 text-red-700"
      : "bg-amber-50 text-amber-700";

  return (
    <span
      className={
        "inline-flex rounded-full px-3 py-1 text-xs " +
        color
      }
    >
      {statusLabel(value)}
    </span>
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
        <thead className="bg-slate-50">
          <tr>
            {headers.map(header => (
              <th
                key={header}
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

function Cell({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <td className="wrap-break-word px-4 py-4 align-top">
      {children}
    </td>
  );
}

function Pagination({
  page,
  count,
  onChange,
}: {
  page: number;
  count: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="mt-5 flex items-center justify-between">
      <button
        type="button"
        className={secondaryClass}
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>

      <span className="text-sm text-slate-500">
        Page {page + 1}
      </span>

      <button
        type="button"
        className={secondaryClass}
        disabled={count < SERVICE_PAGE_SIZE}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </div>
  );
}

function WalletSelect({
  wallets,
  value,
  onChange,
  activeOnly = false,
}: {
  wallets: ServiceWallet[];
  value: string;
  onChange: (value: string) => void;
  activeOnly?: boolean;
}) {
  return (
    <select
      aria-label="Select wallet"
      className={inputClass}
      value={value}
      onChange={event =>
        onChange(event.target.value)
      }
      required
    >
      <option value="">Select a wallet</option>

      {wallets
        .filter(wallet =>
          !activeOnly || wallet.status === "active"
        )
        .map(wallet => (
          <option key={wallet.id} value={wallet.id}>
            {wallet.name} —{" "}
            {displayMoney(
              wallet.balance_minor,
              wallet.currency
            )}
          </option>
        ))}
    </select>
  );
}

function PaymentsWorkspace() {
  const [page, setPage] = useState(0);
  const [walletId, setWalletId] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [pendingRequest, setPendingRequest] =
    useState<{
      walletId: string;
      amountMinor: number;
      idempotencyKey: string;
    } | null>(null);

  const submitting = useRef(false);

  const wallets = useServiceWallets();
  const payments = usePayments(page);
  const create = useCreatePayment();
  const queryClient = useQueryClient();

  async function refresh() {
    await Promise.all([
      payments.refetch(),
      wallets.refetch(),
      queryClient.invalidateQueries(),
    ]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (submitting.current) return;

    submitting.current = true;
    setError("");
    setSuccess("");

    try {
      const request = pendingRequest ?? {
        walletId,
        amountMinor: paymentAmountMinor(amount),
        idempotencyKey: crypto.randomUUID(),
      };

      if (!request.walletId) {
        throw new Error("Select a wallet.");
      }

      setPendingRequest(request);

      const result =
        await create.mutateAsync(request);

      setSuccess(
        `Payment intent ${result.payment.id} ` +
        `created with status ${result.payment.status}.`
      );

      setPendingRequest(null);
      setAmount("");
      setPage(0);

      await refresh();
    } catch (error) {
      setError(errorText(error));
    } finally {
      submitting.current = false;
    }
  }

  return (
    <>
      <Message>
        Simulation environment. Creating a payment
        intent does not immediately credit a wallet.
        Funding requires a verified provider event.
      </Message>

      <Panel title="Create payment intent">
        {wallets.isLoading && <p>Loading wallets...</p>}

        {wallets.isError && (
          <Message error>
            {errorText(wallets.error)}
          </Message>
        )}

        <form onSubmit={submit} className="space-y-4">
          <fieldset
            disabled={
              create.isPending || !!pendingRequest
            }
            className="space-y-4"
          >
            <label className="block space-y-2">
              <span className="text-sm">
                Destination wallet
              </span>

              <WalletSelect
                wallets={wallets.data ?? []}
                value={walletId}
                onChange={setWalletId}
                activeOnly
              />
            </label>

            <label className="block space-y-2">
              <span className="text-sm">
                Amount (INR)
              </span>

              <input
                className={inputClass}
                value={amount}
                inputMode="decimal"
                placeholder="500.00"
                onChange={event =>
                  setAmount(event.target.value)
                }
                required
              />
            </label>
          </fieldset>

          {error && <Message error>{error}</Message>}
          {success && <Message>{success}</Message>}

          {pendingRequest && !create.isPending && (
            <Message>
              Retry uses the original idempotency key.
              Check payment history before abandoning
              an uncertain request.
            </Message>
          )}

          <button
            className={primaryClass + " w-full"}
            disabled={
              create.isPending ||
              wallets.isLoading ||
              !walletId
            }
          >
            {create.isPending
              ? "Creating..."
              : pendingRequest
                ? "Retry same payment"
                : "Create payment intent"}
          </button>

          {pendingRequest && !create.isPending && (
            <button
              type="button"
              className={secondaryClass}
              onClick={() => {
                if (window.confirm(
                  "Have you checked payment history? " +
                  "A new request will use a different key."
                )) {
                  setPendingRequest(null);
                  setError("");
                }
              }}
            >
              Abandon retry
            </button>
          )}
        </form>
      </Panel>

      <Panel
        title="Payment history"
        action={
          <button
            className={secondaryClass}
            onClick={() => void refresh()}
          >
            Refresh status
          </button>
        }
      >
        {payments.isLoading && <p>Loading payments...</p>}

        {payments.isError && (
          <Message error>
            {errorText(payments.error)}
          </Message>
        )}

        {payments.data?.length === 0 && (
          <p className="text-slate-500">
            No payments on this page.
          </p>
        )}

        {!!payments.data?.length && (
          <Table
            headers={[
              "Date",
              "Amount",
              "Provider",
              "Status",
              "Payment ID",
            ]}
          >
            {payments.data.map(payment => (
              <tr key={payment.id}>
                <Cell>{displayDate(payment.createdAt)}</Cell>

                <Cell>
                  {displayMoney(
                    payment.amountMinor,
                    payment.currency
                  )}
                </Cell>

                <Cell>{payment.provider}</Cell>

                <Cell>
                  <Status value={payment.status} />
                </Cell>

                <Cell>
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                      {payment.id}
                    </p>

                    <button
                      type="button"
                      className={secondaryClass}
                      onClick={async () => {
                        try {
                          await navigator.clipboard
                            .writeText(payment.id);

                          setSuccess("Payment ID copied.");
                        } catch {
                          setError(
                            "Copy the payment ID manually."
                          );
                        }
                      }}
                    >
                      Copy ID
                    </button>
                  </div>
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={payments.data?.length ?? 0}
          onChange={setPage}
        />
      </Panel>
    </>
  );
}

function StatementsWorkspace() {
  const [walletId, setWalletId] = useState("");
  const [page, setPage] = useState(0);

  const wallets = useServiceWallets();
  const statement = useStatement(walletId, page);

  return (
    <>
      <Panel title="Select wallet">
        {wallets.isError && (
          <Message error>
            {errorText(wallets.error)}
          </Message>
        )}

        {wallets.isLoading && <p>Loading wallets...</p>}

        <WalletSelect
          wallets={wallets.data ?? []}
          value={walletId}
          onChange={value => {
            setWalletId(value);
            setPage(0);
          }}
        />
      </Panel>

      {!walletId && (
        <Message>
          Select a wallet to view its ledger statement.
        </Message>
      )}

      {walletId && statement.isLoading && (
        <p>Loading statement...</p>
      )}

      {statement.isError && (
        <Message error>
          {errorText(statement.error)}
        </Message>
      )}

      {statement.data && (
        <>
          <Panel title={statement.data.wallet.name}>
            <p className="text-sm text-slate-500">
              Current ledger balance
            </p>

            <p className="mt-2 text-3xl font-bold">
              {displayMoney(
                statement.data.wallet.balance_minor,
                statement.data.wallet.currency
              )}
            </p>
          </Panel>

          <Panel
            title="Ledger entries"
            action={
              <div className="flex gap-2">
                <button
                  className={secondaryClass}
                  onClick={() => void statement.refetch()}
                >
                  Refresh
                </button>

                <button
                  className={secondaryClass}
                  disabled={!statement.data.entries.length}
                  onClick={() => {
                    if (statement.data) {
                      downloadStatement(statement.data);
                    }
                  }}
                >
                  Export page CSV
                </button>
              </div>
            }
          >
            <Table
              headers={[
                "Date",
                "Direction",
                "Amount",
                "Transaction ID",
              ]}
            >
              {statement.data.entries.map(entry => (
                <tr
                  key={
                    entry.transaction_id +
                    entry.direction
                  }
                >
                  <Cell>{displayDate(entry.created_at)}</Cell>

                  <Cell>{statusLabel(entry.direction)}</Cell>

                  <Cell>
                    <span
                      className={
                        entry.direction === "credit"
                          ? "text-green-700"
                          : "text-red-700"
                      }
                    >
                      {entry.direction === "credit"
                        ? "+"
                        : "−"}

                      {displayMoney(
                        entry.amount_minor,
                        entry.currency
                      )}
                    </span>
                  </Cell>

                  <Cell>
                    <span className="text-xs text-slate-500">
                      {entry.transaction_id}
                    </span>
                  </Cell>
                </tr>
              ))}
            </Table>

            {!statement.data.entries.length && (
              <p className="py-4 text-slate-500">
                No ledger entries on this page.
              </p>
            )}

            <Pagination
              page={page}
              count={statement.data.entries.length}
              onChange={setPage}
            />
          </Panel>
        </>
      )}
    </>
  );
}

function DisputesWorkspace() {
  const { user } = useAuth();

  const [page, setPage] = useState(0);
  const [transactionPage, setTransactionPage] =
    useState(0);

  const [transactionId, setTransactionId] =
    useState("");

  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submitting = useRef(false);

  const transactions =
    useServiceTransactions(transactionPage);

  const disputes = useDisputes(page);
  const create = useCreateDispute();

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (submitting.current) return;

    setError("");
    setSuccess("");

    if (!transactionId) {
      setError("Select a transaction.");
      return;
    }

    if (
      reason.trim().length < 10 ||
      reason.trim().length > 1000
    ) {
      setError(
        "Reason must contain 10–1000 characters."
      );
      return;
    }

    submitting.current = true;

    try {
      const dispute = await create.mutateAsync({
        transactionId,
        reason: reason.trim(),
      });

      setSuccess(
        `Dispute submitted successfully: ${dispute.id}`
      );

      setReason("");
      setTransactionId("");
      setPage(0);
    } catch (error) {
      setError(errorText(error));
    } finally {
      submitting.current = false;
    }
  }

  return (
    <>
      {user?.role === "customer" && (
        <Panel title="Submit a dispute">
          {transactions.isError && (
            <Message error>
              {errorText(transactions.error)}
            </Message>
          )}

          <form onSubmit={submit} className="space-y-4">
            <label className="block space-y-2">
              <span className="text-sm">Transaction</span>

              <select
                className={inputClass}
                value={transactionId}
                disabled={create.isPending}
                onChange={event =>
                  setTransactionId(event.target.value)
                }
                required
              >
                <option value="">
                  Select a transaction
                </option>

                {transactions.data?.map(transaction => (
                  <option
                    key={transaction.id}
                    value={transaction.id}
                  >
                    {statusLabel(transaction.type)} —{" "}
                    {displayMoney(
                      transaction.amount_minor,
                      transaction.currency
                    )} —{" "}
                    {displayDate(transaction.created_at)}
                  </option>
                ))}
              </select>
            </label>

            <Pagination
              page={transactionPage}
              count={transactions.data?.length ?? 0}
              onChange={value => {
                setTransactionPage(value);
                setTransactionId("");
              }}
            />

            <label className="block space-y-2">
              <span className="text-sm">
                Reason for dispute
              </span>

              <textarea
                className={inputClass}
                rows={5}
                value={reason}
                minLength={10}
                maxLength={1000}
                disabled={create.isPending}
                onChange={event =>
                  setReason(event.target.value)
                }
                placeholder="Describe the transaction issue..."
                required
              />
            </label>

            <p className="text-right text-xs text-slate-500">
              {reason.length}/1000 characters
            </p>

            {error && <Message error>{error}</Message>}
            {success && <Message>{success}</Message>}

            <button
              className={primaryClass + " w-full"}
              disabled={create.isPending}
            >
              {create.isPending
                ? "Submitting..."
                : "Submit dispute"}
            </button>
          </form>
        </Panel>
      )}

      <Panel
        title="Dispute history"
        action={
          <button
            className={secondaryClass}
            onClick={() => void disputes.refetch()}
          >
            Refresh
          </button>
        }
      >
        {disputes.isLoading && <p>Loading disputes...</p>}

        {disputes.isError && (
          <Message error>
            {errorText(disputes.error)}
          </Message>
        )}

        {disputes.data?.length === 0 && (
          <p className="text-slate-500">
            No disputes on this page.
          </p>
        )}

        {!!disputes.data?.length && (
          <Table
            headers={[
              "Date",
              "Transaction",
              "Reason",
              "Status",
              "Resolution",
            ]}
          >
            {disputes.data.map(dispute => (
              <tr key={dispute.id}>
                <Cell>{displayDate(dispute.created_at)}</Cell>

                <Cell>
                  <span className="text-xs">
                    {dispute.transaction_id}
                  </span>
                </Cell>

                <Cell>{dispute.reason}</Cell>

                <Cell>
                  <Status value={dispute.status} />
                </Cell>

                <Cell>
                  {dispute.resolution ?? "Awaiting review"}
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={disputes.data?.length ?? 0}
          onChange={setPage}
        />
      </Panel>
    </>
  );
}

function NotificationsWorkspace() {
  const [page, setPage] = useState(0);

  const notifications = useNotifications(page);

  return (
    <>
      <Message>
        Notification history shows delivery records
        for your account. In mock mode, a sent status
        represents simulated delivery.
      </Message>

      <Panel
        title="Notification history"
        action={
          <button
            className={secondaryClass}
            onClick={() => void notifications.refetch()}
          >
            Refresh
          </button>
        }
      >
        {notifications.isLoading && (
          <p>Loading notifications...</p>
        )}

        {notifications.isError && (
          <Message error>
            {errorText(notifications.error)}
          </Message>
        )}

        {notifications.data?.length === 0 && (
          <p className="text-slate-500">
            No notifications on this page.
          </p>
        )}

        {!!notifications.data?.length && (
          <Table
            headers={[
              "Event",
              "Channel",
              "Status",
              "Created",
              "Sent",
              "Payment reference",
            ]}
          >
            {notifications.data.map(notification => (
              <tr key={notification.id}>
                <Cell>
                  {statusLabel(notification.event_type)}
                </Cell>

                <Cell>
                  {notification.channel.toUpperCase()}
                </Cell>

                <Cell>
                  <Status value={notification.status} />
                </Cell>

                <Cell>
                  {displayDate(notification.created_at)}
                </Cell>

                <Cell>
                  {displayDate(notification.sent_at)}
                </Cell>

                <Cell>
                  <span className="text-xs text-slate-500">
                    {notification.payment_intent_id ?? "—"}
                  </span>
                </Cell>
              </tr>
            ))}
          </Table>
        )}

        <Pagination
          page={page}
          count={notifications.data?.length ?? 0}
          onChange={setPage}
        />
      </Panel>
    </>
  );
}

export function ServicePage({
  kind,
}: {
  kind: ServiceKind;
}) {
  const customerOnly =
    kind === "payments" || kind === "statements";

  return (
    <ProtectedRoute
      roles={customerOnly ? ["customer"] : undefined}
    >
      <AppShell>
        <div className="space-y-6">
          <header>
            <p className="mb-2 text-sm text-blue-600">
              Customer services
            </p>

            <h1 className="text-3xl font-bold">
              {titles[kind]}
            </h1>
          </header>

          {kind === "payments" && <PaymentsWorkspace />}

          {kind === "statements" && <StatementsWorkspace />}

          {kind === "disputes" && <DisputesWorkspace />}

          {kind === "notifications" && (
            <NotificationsWorkspace />
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}

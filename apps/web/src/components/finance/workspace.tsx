
"use client";

import {
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";

import Link from "next/link";
import { z } from "zod";

import { ProtectedRoute } from "@/components/layout/protected-route";
import { AppShell } from "@/components/layout/app-shell";

import {
  FormField,
  PrimaryButton,
  ErrorAlert,
} from "@/components/ui/form-controls";

import { useFinance } from "@/hooks/use-finance";

import {
  ApiError,
  errorMessage,
} from "@/lib/api";

import {
  formatMoney,
  toMinor,
} from "@/lib/money";

import type {
  Transaction,
  Wallet,
} from "@/types/finance";

type WorkspaceKind =
  | "wallets"
  | "beneficiaries"
  | "transfers"
  | "transactions";

const panelStyle =
  "rounded-xl border border-border bg-white p-6 space-y-4 shadow-sm";

const selectStyle =
  "mt-2 w-full rounded-lg border border-border bg-white p-3 text-sm";

const secondaryButtonStyle =
  "rounded-lg border border-border px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-40";

function Panel({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <section className={panelStyle}>
      {children}
    </section>
  );
}

function QueryState({
  query,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
}) {
  if (query.isPending) {
    return (
      <p role="status" className="text-muted">
        Loading financial information...
      </p>
    );
  }

  if (query.isError) {
    return (
      <div className="space-y-3">
        <ErrorAlert
          message={errorMessage(query.error)}
        />

        <button
          className={secondaryButtonStyle}
          onClick={() => void query.refetch()}
        >
          Retry
        </button>
      </div>
    );
  }

  return null;
}

function StatusBadge({
  status,
}: {
  status: string;
}) {
  const colors =
    status === "active" ||
    status === "completed"
      ? "bg-green-50 text-green-700"
      : status === "failed" ||
          status === "closed"
        ? "bg-red-50 text-red-700"
        : "bg-amber-50 text-amber-700";

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${colors}`}
    >
      {status}
    </span>
  );
}

function History({
  rows,
  wallets,
}: {
  rows: Transaction[];
  wallets: Wallet[];
}) {
  const own = new Set(
    wallets.map(wallet => wallet.id)
  );

  function direction(transaction: Transaction) {
    const sourceOwned = own.has(
      transaction.source_wallet_id
    );

    const destinationOwned = own.has(
      transaction.destination_wallet_id
    );

    if (sourceOwned && destinationOwned) {
      return "Internal";
    }

    if (sourceOwned) return "Debit";

    if (destinationOwned) return "Credit";

    return "Unknown";
  }

  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-muted">
        No transactions found.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50">
          <tr>
            {[
              "Date",
              "Type",
              "Direction",
              "Amount",
              "Status",
              "Reference",
            ].map(heading => (
              <th
                key={heading}
                className="p-3 font-medium"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map(transaction => {
            const flow = direction(transaction);

            return (
              <tr
                key={transaction.id}
                className="border-t border-border"
              >
                <td className="whitespace-nowrap p-3">
                  {new Date(
                    transaction.created_at
                  ).toLocaleString("en-IN")}
                </td>

                <td className="p-3 capitalize">
                  {transaction.type}
                </td>

                <td className="p-3">
                  {flow}
                </td>

                <td
                  className={`whitespace-nowrap p-3 font-medium ${
                    flow === "Credit"
                      ? "text-success"
                      : flow === "Debit"
                        ? "text-danger"
                        : ""
                  }`}
                >
                  {flow === "Credit"
                    ? "+"
                    : flow === "Debit"
                      ? "-"
                      : ""}

                  {formatMoney(
                    transaction.amount_minor,
                    transaction.currency
                  )}
                </td>

                <td className="p-3">
                  <StatusBadge
                    status={transaction.status}
                  />
                </td>

                <td className="min-w-40 break-all p-3 text-xs text-muted">
                  {transaction.id}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CustomerDashboard() {
  const finance = useFinance(0, 5);

  const wallets = finance.wallets.data ?? [];

  const total = wallets.reduce(
    (sum, wallet) =>
      sum + BigInt(wallet.balance_minor),
    BigInt(0)
  );

  const activeWallets = wallets.filter(
    wallet => wallet.status === "active"
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-5 md:grid-cols-3">
        <Panel>
          <p className="text-sm text-muted">
            Total wallet balance
          </p>

          <QueryState query={finance.wallets} />

          {finance.wallets.isSuccess && (
            <>
              <p className="text-3xl font-bold">
                {formatMoney(total)}
              </p>

              <p className="text-xs text-muted">
                INR ledger balance. Active holds
                may reduce spendable funds.
              </p>
            </>
          )}
        </Panel>

        <Panel>
          <p className="text-sm text-muted">
            Active wallets
          </p>

          <QueryState query={finance.wallets} />

          {finance.wallets.isSuccess && (
            <p className="text-3xl font-bold">
              {activeWallets}
            </p>
          )}
        </Panel>

        <Panel>
          <p className="text-sm text-muted">
            Saved beneficiaries
          </p>

          <QueryState
            query={finance.beneficiaries}
          />

          {finance.beneficiaries.isSuccess && (
            <p className="text-3xl font-bold">
              {finance.beneficiaries.data.length}
            </p>
          )}
        </Panel>
      </div>

      <Panel>
        <h2 className="text-lg font-semibold">
          Quick actions
        </h2>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              href: "/wallets",
              label: "Manage wallets",
            },
            {
              href: "/beneficiaries",
              label: "Add beneficiary",
            },
            {
              href: "/transfers",
              label: "Transfer funds",
            },
            {
              href: "/transactions",
              label: "View transactions",
            },
          ].map(action => (
            <Link
              key={action.href}
              href={action.href}
              className="rounded-lg border border-border p-4 text-sm font-medium text-primary hover:bg-blue-50"
            >
              {action.label}
            </Link>
          ))}
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Recent transactions
          </h2>

          <Link
            href="/transactions"
            className="text-sm text-primary"
          >
            View all
          </Link>
        </div>

        <QueryState query={finance.transactions} />

        {finance.transactions.isSuccess &&
          finance.wallets.isSuccess && (
            <History
              rows={finance.transactions.data}
              wallets={wallets}
            />
          )}
      </Panel>
    </div>
  );
}

function Workspace({
  kind,
}: {
  kind: WorkspaceKind;
}) {
  const [offset, setOffset] = useState(0);

  const finance = useFinance(offset);

  const wallets = finance.wallets.data ?? [];

  const beneficiaries =
    finance.beneficiaries.data ?? [];

  const [name, setName] = useState("");
  const [walletId, setWalletId] = useState("");

  const [source, setSource] = useState("");
  const [destination, setDestination] =
    useState("");

  const [amount, setAmount] = useState("");
  const [password, setPassword] = useState("");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [busy, setBusy] = useState(false);

  const [uncertain, setUncertain] =
    useState(false);

  const lock = useRef(false);

  const attempt = useRef<{
    signature: string;
    key: string;
  } | null>(null);

  const activeWallets = wallets.filter(
    wallet => wallet.status === "active"
  );

  const destinationOptions = [
    ...new Map([
      ...activeWallets.map(
        wallet =>
          [
            wallet.id,
            `${wallet.name} (Own wallet)`,
          ] as const
      ),

      ...beneficiaries.map(
        beneficiary =>
          [
            beneficiary.wallet_id,
            beneficiary.nickname,
          ] as const
      ),
    ]).entries(),
  ].filter(([id]) => id !== source);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (lock.current) return;

    lock.current = true;

    setBusy(true);
    setError("");
    setMessage("");

    let transferSubmitted = false;

    try {
      if (kind === "wallets") {
        const walletName = name.trim();

        if (
          walletName.length < 2 ||
          walletName.length > 120
        ) {
          throw new Error(
            "Wallet name must contain 2 to 120 characters"
          );
        }

        await finance.createWallet.mutateAsync(
          walletName
        );

        setName("");
        setMessage("Wallet created successfully.");
      }

      if (kind === "beneficiaries") {
        const nickname = name.trim();

        if (
          nickname.length < 2 ||
          nickname.length > 120
        ) {
          throw new Error(
            "Nickname must contain 2 to 120 characters"
          );
        }

        if (
          !z.string().uuid().safeParse(
            walletId.trim()
          ).success
        ) {
          throw new Error(
            "Enter a valid beneficiary wallet UUID"
          );
        }

        await finance.addBeneficiary.mutateAsync({
          walletId: walletId.trim(),
          nickname,
        });

        setName("");
        setWalletId("");

        setMessage(
          "Beneficiary added successfully."
        );
      }

      if (kind === "transfers") {
        const amountMinor = toMinor(amount);

        if (
          !source ||
          !destination ||
          source === destination
        ) {
          throw new Error(
            "Choose different source and destination wallets"
          );
        }

        if (!password) {
          throw new Error(
            "Enter your confirmation password"
          );
        }

        const signature = JSON.stringify([
          source,
          destination,
          amountMinor,
        ]);

        if (
          attempt.current &&
          attempt.current.signature !== signature
        ) {
          throw new Error(
            "Resolve the previous transfer using its original details before starting another transfer"
          );
        }

        attempt.current ??= {
          signature,
          key: crypto.randomUUID(),
        };

        transferSubmitted = true;

        const result =
          await finance.transfer.mutateAsync({
            sourceWalletId: source,
            destinationWalletId: destination,
            amountMinor,
            confirmationPassword: password,
            key: attempt.current.key,
          });

        attempt.current = null;

        setUncertain(false);
        setAmount("");

        setMessage(
          `Transfer ${
            result.replayed
              ? "already completed"
              : "completed successfully"
          }. Reference: ${result.transaction.id}`
        );
      }
    } catch (caught) {
      if (
        kind === "transfers" &&
        transferSubmitted
      ) {
        const definiteRejection =
          caught instanceof ApiError &&
          [
            "VALIDATION_ERROR",
            "REAUTHENTICATION_FAILED",
            "INSUFFICIENT_FUNDS",
            "SAME_WALLET",
            "BENEFICIARY_REQUIRED",
            "WALLET_INACTIVE",
            "WALLET_NOT_FOUND",
            "CURRENCY_MISMATCH",
            "INVALID_AMOUNT",
            "FORBIDDEN",
          ].includes(caught.code);

        if (definiteRejection && !uncertain) {
          attempt.current = null;
        } else {
          setUncertain(true);
        }
      }

      setError(
        caught instanceof Error
          ? caught.message
          : errorMessage(caught)
      );
    } finally {
      setPassword("");

      finance.transfer.reset();

      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">
          Financial workspace
        </p>

        <h1 className="mt-2 text-3xl font-bold capitalize">
          {kind}
        </h1>
      </div>

      <ErrorAlert message={error} />

      {message && (
        <div
          role="status"
          className="break-all rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-success"
        >
          {message}
        </div>
      )}

      {kind === "wallets" && (
        <>
          <Panel>
            <h2 className="text-lg font-semibold">
              Create wallet
            </h2>

            <form
              onSubmit={submit}
              className="space-y-4"
            >
              <FormField
                label="Wallet name"
                name="name"
                value={name}
                onChange={event =>
                  setName(event.target.value)
                }
                placeholder="Savings Wallet"
                required
                minLength={2}
                maxLength={120}
                disabled={busy}
              />

              <p className="text-sm text-muted">
                New wallets are created in INR
                with a zero opening balance.
              </p>

              <PrimaryButton disabled={busy}>
                {busy
                  ? "Creating wallet..."
                  : "Create wallet"}
              </PrimaryButton>
            </form>
          </Panel>

          <QueryState query={finance.wallets} />

          {finance.wallets.isSuccess &&
            wallets.length === 0 && (
              <Panel>
                <p>No wallets yet.</p>
              </Panel>
            )}

          <div className="grid gap-5 md:grid-cols-2">
            {wallets.map(wallet => (
              <Panel key={wallet.id}>
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">
                    {wallet.name}
                  </h2>

                  <StatusBadge
                    status={wallet.status}
                  />
                </div>

                <p className="text-sm text-muted">
                  Ledger balance
                </p>

                <p className="text-3xl font-bold">
                  {formatMoney(
                    wallet.balance_minor,
                    wallet.currency
                  )}
                </p>

                <p className="text-sm">
                  Currency: {wallet.currency}
                </p>

                <p className="break-all text-xs text-muted">
                  Wallet ID: {wallet.id}
                </p>

                <button
                  className={secondaryButtonStyle}
                  onClick={async () => {
                    try {
                      await navigator.clipboard
                        .writeText(wallet.id);

                      setMessage(
                        "Wallet ID copied."
                      );
                    } catch {
                      setError(
                        "Unable to copy automatically. Select and copy the wallet ID."
                      );
                    }
                  }}
                >
                  Copy wallet ID
                </button>
              </Panel>
            ))}
          </div>
        </>
      )}

      {kind === "beneficiaries" && (
        <>
          <Panel>
            <h2 className="text-lg font-semibold">
              Add beneficiary
            </h2>

            <form
              onSubmit={submit}
              className="space-y-4"
            >
              <FormField
                label="Nickname"
                name="nickname"
                value={name}
                onChange={event =>
                  setName(event.target.value)
                }
                placeholder="My Savings"
                required
                minLength={2}
                maxLength={120}
                disabled={busy}
              />

              <FormField
                label="Beneficiary wallet ID"
                name="walletId"
                value={walletId}
                onChange={event =>
                  setWalletId(event.target.value)
                }
                placeholder="Enter wallet UUID"
                required
                disabled={busy}
              />

              <p className="text-sm text-muted">
                The recipient must have an active
                customer wallet within the same
                FinCore tenant.
              </p>

              <PrimaryButton disabled={busy}>
                {busy
                  ? "Adding beneficiary..."
                  : "Add beneficiary"}
              </PrimaryButton>
            </form>
          </Panel>

          <QueryState
            query={finance.beneficiaries}
          />

          {finance.beneficiaries.isSuccess &&
            beneficiaries.length === 0 && (
              <Panel>
                <p>No beneficiaries registered.</p>
              </Panel>
            )}

          <div className="grid gap-5 md:grid-cols-2">
            {beneficiaries.map(beneficiary => (
              <Panel key={beneficiary.id}>
                <h2 className="font-semibold">
                  {beneficiary.nickname}
                </h2>

                <p className="text-sm">
                  Currency: {beneficiary.currency}
                </p>

                <p className="break-all text-xs text-muted">
                  Wallet ID: {beneficiary.wallet_id}
                </p>

                <p className="text-xs text-muted">
                  Added:{" "}
                  {new Date(
                    beneficiary.created_at
                  ).toLocaleDateString("en-IN")}
                </p>
              </Panel>
            ))}
          </div>
        </>
      )}

      {kind === "transfers" && (
        <Panel>
          <h2 className="text-lg font-semibold">
            Transfer funds
          </h2>

          <QueryState query={finance.wallets} />

          <QueryState
            query={finance.beneficiaries}
          />

          {uncertain && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-warning"
            >
              The previous transfer outcome could
              not be confirmed. Retry using the
              same source, recipient and amount.
              The existing idempotency key will
              be reused. Do not reload or leave
              this page until the outcome is
              resolved.
            </div>
          )}

          {finance.wallets.isSuccess &&
            activeWallets.length === 0 && (
              <p className="text-sm text-muted">
                Create an active wallet before
                transferring funds.
              </p>
            )}

          <form
            onSubmit={submit}
            className="space-y-5"
          >
            <label className="block text-sm font-medium">
              Source wallet

              <select
                className={selectStyle}
                value={source}
                required
                disabled={busy || uncertain}
                onChange={event => {
                  setSource(event.target.value);

                  if (
                    destination === event.target.value
                  ) {
                    setDestination("");
                  }
                }}
              >
                <option value="">
                  Select source wallet
                </option>

                {activeWallets.map(wallet => (
                  <option
                    key={wallet.id}
                    value={wallet.id}
                  >
                    {wallet.name} —{" "}
                    {formatMoney(
                      wallet.balance_minor,
                      wallet.currency
                    )}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium">
              Destination wallet

              <select
                className={selectStyle}
                value={destination}
                required
                disabled={busy || uncertain}
                onChange={event =>
                  setDestination(event.target.value)
                }
              >
                <option value="">
                  Select recipient
                </option>

                {destinationOptions.map(
                  ([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </label>

            <FormField
              label="Amount (INR)"
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={event =>
                setAmount(event.target.value)
              }
              placeholder="100.00"
              required
              disabled={busy || uncertain}
            />

            <FormField
              label="Confirmation password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event =>
                setPassword(event.target.value)
              }
              required
              maxLength={72}
              disabled={busy}
            />

            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
              Simulation only. Verify the source,
              recipient and amount before confirming.
              Your password is required to authorize
              the transfer.
            </div>

            <PrimaryButton
              disabled={
                busy ||
                !finance.wallets.isSuccess ||
                !finance.beneficiaries.isSuccess
              }
            >
              {busy
                ? "Processing transfer..."
                : uncertain
                  ? "Retry same transfer"
                  : "Confirm transfer"}
            </PrimaryButton>
          </form>
        </Panel>
      )}

      {kind === "transactions" && (
        <Panel>
          <h2 className="text-lg font-semibold">
            Transaction history
          </h2>

          <QueryState query={finance.transactions} />

          <QueryState query={finance.wallets} />

          {finance.transactions.isSuccess &&
            finance.wallets.isSuccess && (
              <History
                rows={finance.transactions.data}
                wallets={wallets}
              />
            )}

          <div className="flex items-center justify-between gap-4">
            <button
              className={secondaryButtonStyle}
              disabled={
                offset === 0 ||
                finance.transactions.isFetching
              }
              onClick={() =>
                setOffset(value =>
                  Math.max(0, value - 20)
                )
              }
            >
              Previous
            </button>

            <span className="text-sm text-muted">
              Page {offset / 20 + 1}
            </span>

            <button
              className={secondaryButtonStyle}
              disabled={
                finance.transactions.isFetching ||
                !finance.transactions.isSuccess ||
                finance.transactions.data.length < 20
              }
              onClick={() =>
                setOffset(value => value + 20)
              }
            >
              Next
            </button>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function FinancePage({
  kind,
}: {
  kind: WorkspaceKind;
}) {
  return (
    <ProtectedRoute roles={["customer"]}>
      <AppShell>
        <Workspace kind={kind} />
      </AppShell>
    </ProtectedRoute>
  );
}

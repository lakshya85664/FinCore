
"use client";

import { ProtectedRoute } from "@/components/layout/protected-route";
import { AppShell } from "@/components/layout/app-shell";

import { CustomerDashboard } from "@/components/finance/workspace";

import { useAuth } from "@/providers/auth-provider";
import { roleLabels } from "@/types/auth";

function DashboardContent() {
  const { user } = useAuth();

  if (!user) return null;

  const cards = [
    {
      label: "Account role",
      value: roleLabels[user.role],
      description:
        "Assigned by the authentication service",
    },
    {
      label: "Session",
      value: "Authenticated",
      description: "Identity verified",
    },
    {
      label: "Environment",
      value: "Simulation",
      description: "No real financial transactions",
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium text-primary">
          Your financial workspace
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Welcome, {user.full_name}
        </h1>

        <p className="mt-2 text-muted">
          Manage financial operations and
          intelligent workflows from your
          FinCore dashboard.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {cards.map(card => (
          <section
            key={card.label}
            className="rounded-xl border border-border bg-white p-6 shadow-sm"
          >
            <p className="text-sm text-muted">
              {card.label}
            </p>

            <p className="mt-3 text-xl font-bold">
              {card.value}
            </p>

            <p className="mt-3 text-xs text-muted">
              {card.description}
            </p>
          </section>
        ))}
      </div>

      {user.role === "customer" ? (
        <CustomerDashboard />
      ) : (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-6">
          <h2 className="font-semibold text-blue-900">
            Staff workspace
          </h2>

          <p className="mt-2 text-sm text-blue-800">
            Authentication is active. Operations,
            reconciliation, support and AI
            administration modules will be enabled
            in the upcoming implementation stages.
          </p>
        </section>
      )}

      <section className="rounded-xl border border-border bg-white p-6">
        <h2 className="text-lg font-semibold">
          Account information
        </h2>

        <dl className="mt-5 grid gap-6 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted">
              Full name
            </dt>

            <dd className="mt-1 font-medium">
              {user.full_name}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-muted">
              Email address
            </dt>

            <dd className="mt-1 break-all font-medium">
              {user.email}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-muted">
              Role
            </dt>

            <dd className="mt-1 font-medium">
              {roleLabels[user.role]}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-muted">
              User ID
            </dt>

            <dd className="mt-1 break-all text-sm">
              {user.id}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <DashboardContent />
      </AppShell>
    </ProtectedRoute>
  );
}

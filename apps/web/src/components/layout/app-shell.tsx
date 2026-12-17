"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import {
  usePathname,
  useRouter,
} from "next/navigation";

import {
  useQueryClient,
} from "@tanstack/react-query";

import { useAuth } from "@/providers/auth-provider";
import { roleLabels } from "@/types/auth";
import { navigationForRole } from "@/lib/navigation";
import { errorMessage } from "@/lib/api";

export function AppShell({
  children,
}: {
  children: ReactNode;
}) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!auth.user) return null;

  const user = auth.user;

  const navigation = navigationForRole(user.role);

  async function signOut() {
    setBusy(true);
    setError("");

    try {
      await queryClient.cancelQueries();
      await auth.logout();
      queryClient.clear();

      router.replace("/login");

    } catch (error) {
      setError(errorMessage(error));

    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 overflow-y-auto bg-sidebar p-5 text-white transition-transform lg:translate-x-0 ${
          menuOpen
            ? "translate-x-0"
            : "-translate-x-full"
        }`}
      >
        <div className="mb-8 px-3">
          <p className="text-2xl font-bold">
            FinCore
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Financial Intelligence Platform
          </p>
        </div>

        <nav
          aria-label="Main navigation"
          className="space-y-1"
        >
          {navigation.map(item =>
            item.implemented ? (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={
                  pathname === item.href
                    ? "page"
                    : undefined
                }
                className={`block rounded-lg px-3 py-3 text-sm ${
                  pathname === item.href
                    ? "bg-primary text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                {item.label}
              </Link>
            ) : (
              <span
                key={item.href}
                aria-disabled="true"
                className="flex items-center justify-between rounded-lg px-3 py-3 text-sm text-slate-500"
              >
                {item.label}

                <span className="text-xs">
                  Soon
                </span>
              </span>
            )
          )}
        </nav>
      </aside>

      {menuOpen && (
        <button
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        />
      )}

      <div className="lg:ml-64">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-white px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              aria-label="Open navigation"
              onClick={() => setMenuOpen(!menuOpen)}
              className="rounded border border-border p-2 lg:hidden"
            >
              Menu
            </button>

            <div>
              <p className="font-semibold">
                {user.full_name}
              </p>

              <p className="text-xs text-muted">
                {roleLabels[user.role]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-warning">
              Simulation
            </span>

            <button
              onClick={signOut}
              disabled={busy}
              className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-slate-50"
            >
              {busy ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="m-6 rounded-lg bg-red-50 p-4 text-sm text-danger"
          >
            {error}
          </div>
        )}

        <main className="p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
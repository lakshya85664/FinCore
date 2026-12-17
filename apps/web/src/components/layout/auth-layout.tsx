import type { ReactNode } from "react";

export function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-sidebar p-12 text-white lg:flex">
        <div className="text-2xl font-bold">
          FinCore
        </div>

        <div>
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-blue-300">
            Financial Intelligence Platform
          </p>

          <h1 className="text-5xl font-bold leading-tight">
            Financial intelligence.
            <br />
            <span className="text-blue-300">
              Built on trust.
            </span>
          </h1>

          <p className="mt-6 max-w-md leading-relaxed text-slate-300">
            Secure financial operations, intelligent
            assistance and supervised automation
            in one integrated workspace.
          </p>

          <div className="mt-10 space-y-4 text-sm text-slate-300">
            <p>✓ Secure authentication and access control</p>
            <p>✓ Atomic double-entry financial ledger</p>
            <p>✓ Grounded AI financial assistance</p>
            <p>✓ Human-supervised financial workflows</p>
          </div>
        </div>

        <p className="text-sm text-slate-400">
          FinCore — Technical Skills Evaluation Project 02
        </p>
      </aside>

      <section className="flex items-center justify-center bg-background p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="mb-8 text-2xl font-bold text-primary lg:hidden">
            FinCore
          </div>

          <div className="rounded-2xl border border-border bg-surface p-8 shadow-sm">
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-muted">
            Simulation environment. No real funds are processed.
          </p>
        </div>
      </section>
    </main>
  );
}
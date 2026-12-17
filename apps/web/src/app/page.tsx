import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <section className="w-full max-w-xl rounded-2xl border border-border bg-surface p-10 shadow-sm">

        <div className="mb-6 inline-flex rounded-lg bg-primary px-4 py-2 font-bold text-white">
          FinCore
        </div>

        <h1 className="text-3xl font-bold text-foreground">
          Financial Intelligence Platform
        </h1>

        <p className="mt-3 text-muted">
          Secure financial operations, intelligent assistance
          and supervised automation.
        </p>

        <div className="mt-8 grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-border p-4">
            <p className="text-sm text-muted">
              Application
            </p>

            <p className="mt-1 font-semibold text-success">
              Frontend Ready
            </p>
          </div>

          <div className="rounded-xl border border-border p-4">
            <p className="text-sm text-muted">
              Environment
            </p>

            <p className="mt-1 font-semibold text-warning">
              Simulation
            </p>
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <Link
            href="/login"
            className="rounded-lg bg-primary px-4 py-3 text-center text-sm font-semibold text-white"
          >
            Sign in
          </Link>

          <Link
            href="/register"
            className="rounded-lg border border-border px-4 py-3 text-center text-sm font-semibold"
          >
            Create account
          </Link>
        </div>

        <Link
          href="/dashboard"
          className="mt-5 block text-center text-sm text-primary"
        >
          Open workspace
        </Link>

        <p className="mt-8 text-sm text-muted">
          FinCore — Technical Skills Evaluation Project 02
        </p>
      </section>
    </main>
  );
}
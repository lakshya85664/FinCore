"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/providers/auth-provider";
import type { Role } from "@/types/auth";

export function ProtectedRoute({
  children,
  roles,
}: {
  children: ReactNode;
  roles?: Role[];
}) {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.status === "anonymous") {
      router.replace("/login");
    }
  }, [auth.status, router]);

  if (
    auth.status === "loading" ||
    auth.status === "anonymous"
  ) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p role="status" className="text-muted">
          Checking your session...
        </p>
      </main>
    );
  }

  if (auth.status === "unavailable") {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-border bg-white p-8">
          <h1 className="text-xl font-bold">
            Service temporarily unavailable
          </h1>

          <p className="mt-3 text-sm text-muted">
            We could not verify your session.
            Please try again.
          </p>

          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg bg-primary px-4 py-2 text-white"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (!auth.user) {
    return null;
  }

  if (roles && !roles.includes(auth.user.role)) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold">
            Access denied
          </h1>

          <p className="mt-3 text-muted">
            Your role cannot access this workspace.
          </p>

          <button
            onClick={() => router.replace("/dashboard")}
            className="mt-5 text-primary"
          >
            Return to dashboard
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
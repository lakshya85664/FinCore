
"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";

import {
  OperationsWorkspace,
} from "@/components/operations/workspace";

import {
  OPERATIONS_ROLES,
} from "@/types/operations";

export default function OperationsPage() {
  return (
    <ProtectedRoute roles={OPERATIONS_ROLES}>
      <AppShell>
        <OperationsWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}

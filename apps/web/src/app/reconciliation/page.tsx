
"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";

import {
  ReconciliationWorkspace,
} from "@/components/operations/workspace";

import {
  OPERATIONS_ROLES,
} from "@/types/operations";

export default function ReconciliationPage() {
  return (
    <ProtectedRoute roles={OPERATIONS_ROLES}>
      <AppShell>
        <ReconciliationWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}

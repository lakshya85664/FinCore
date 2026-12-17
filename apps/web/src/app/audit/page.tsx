
"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";

import {
  AuditWorkspace,
} from "@/components/operations/workspace";

import {
  AUDIT_ROLES,
} from "@/types/operations";

export default function AuditPage() {
  return (
    <ProtectedRoute roles={AUDIT_ROLES}>
      <AppShell>
        <AuditWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}

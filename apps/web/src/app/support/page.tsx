
"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";

import {
  SupportWorkspace,
} from "@/components/operations/workspace";

import {
  SUPPORT_ROLES,
} from "@/types/operations";

export default function SupportPage() {
  return (
    <ProtectedRoute roles={SUPPORT_ROLES}>
      <AppShell>
        <SupportWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}

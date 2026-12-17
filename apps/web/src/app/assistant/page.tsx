"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";
import { AssistantWorkspace } from "@/components/assistant/workspace";
import { useAuth } from "@/providers/auth-provider";

function AssistantContent() {
  const { user } = useAuth();

  return (
    <AppShell>
      <AssistantWorkspace key={user?.id} />
    </AppShell>
  );
}

export default function AssistantPage() {
  return (
    <ProtectedRoute>
      <AssistantContent />
    </ProtectedRoute>
  );
}
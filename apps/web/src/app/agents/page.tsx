"use client";

import { AppShell } from "@/components/layout/app-shell";
import { ProtectedRoute } from "@/components/layout/protected-route";
import { AgentWorkspace } from "@/components/assistant/agent-workspace";
import { useAuth } from "@/providers/auth-provider";

function AgentContent() {
  const { user } = useAuth();

  return (
    <AppShell>
      <AgentWorkspace key={user?.id} />
    </AppShell>
  );
}

export default function AgentsPage() {
  return (
    <ProtectedRoute>
      <AgentContent />
    </ProtectedRoute>
  );
}
"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { useAuth } from "@/providers/auth-provider";
import { apiRequest } from "@/lib/api";

import {
  agentRunSchema,
  startAgentSchema,
  reviewAgentSchema,
  executeAgentSchema,
  type AgentRun,
  type StartAgentInput,
  type ReviewAgentInput,
} from "@/types/agents";

import { z } from "zod";

type StartRequest = StartAgentInput & {
  key: string;
};

type ReviewRequest = ReviewAgentInput & {
  runId: string;
};

type ExecuteRequest = {
  runId: string;
  confirmationPassword: string;
};

const uuidSchema = z.string().uuid();

export function useAgents(runId?: string) {
  const auth = useAuth();
  const client = useQueryClient();

  const scope = [
    "agents",
    auth.user?.tenant_id,
    auth.user?.id,
  ] as const;

  const enabled =
    auth.status === "authenticated" &&
    !!auth.user;

  function runPath(id: string) {
    return `/agents/runs/${uuidSchema.parse(id)}`;
  }

  function saveRun(run: AgentRun) {
    client.setQueryData(
      [...scope, run.id],
      run
    );
  }

  const run = useQuery({
    queryKey: [...scope, runId],

    enabled:
      enabled &&
      uuidSchema.safeParse(runId).success,

    queryFn: async ({ signal }) =>
      apiRequest(
        runPath(runId!),
        agentRunSchema,
        {
          token: await auth.getAccessToken(),
          signal,
        }
      ),

    retry: false,
  });

  const start = useMutation({
    mutationFn: async ({
      key,
      ...input
    }: StartRequest) =>
      apiRequest(
        "/agents/runs",
        agentRunSchema,
        {
          method: "POST",
          body: startAgentSchema.parse(input),
          token: await auth.getAccessToken(),
          idempotencyKey: key,
        }
      ),

    retry: false,
    onSuccess: saveRun,
  });

  const resume = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(
        `${runPath(id)}/resume`,
        agentRunSchema,
        {
          method: "POST",
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    onSuccess: saveRun,
  });

  const review = useMutation({
    mutationFn: async ({
      runId: id,
      ...input
    }: ReviewRequest) =>
      apiRequest(
        `${runPath(id)}/review`,
        agentRunSchema,
        {
          method: "POST",
          body: reviewAgentSchema.parse(input),
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    gcTime: 0,
    onSuccess: saveRun,
  });

  const execute = useMutation({
    mutationFn: async ({
      runId: id,
      ...input
    }: ExecuteRequest) =>
      apiRequest(
        `${runPath(id)}/execute`,
        agentRunSchema,
        {
          method: "POST",
          body: executeAgentSchema.parse(input),
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    gcTime: 0,

    onSuccess: async (result) => {
      saveRun(result);

      await client.invalidateQueries({
        queryKey: ["finance"],
      });

      await client.invalidateQueries({
        queryKey: ["services"],
      });
    },
  });

  return {
    run,
    start,
    resume,
    review,
    execute,
  };
}
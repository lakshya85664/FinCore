
"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { z } from "zod";

import { apiRequest } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

import {
  operationsSummarySchema,
  notificationSummarySchema,
  reconciliationRunSchema,
  reconciliationFindingSchema,
  supportDisputeSchema,
  auditEventSchema,
  updateDisputeSchema,
  OPERATIONS_ROLES,
  SUPPORT_ROLES,
  AUDIT_ROLES,
} from "@/types/operations";

import type {
  UpdateDisputeInput,
} from "@/types/operations";

import type { Role } from "@/types/auth";

export const OPERATIONS_PAGE_SIZE = 20;

function pagination(page: number) {
  return (
    `?limit=${OPERATIONS_PAGE_SIZE}` +
    `&offset=${page * OPERATIONS_PAGE_SIZE}`
  );
}

function useOperationsClient() {
  const auth = useAuth();

  const scope = [
    "operations",
    auth.user?.tenant_id,
    auth.user?.id,
  ] as const;

  function allowed(roles: Role[]) {
    return (
      auth.status === "authenticated" &&
      !!auth.user &&
      roles.includes(auth.user.role)
    );
  }

  async function call<T>(
    path: string,
    schema: z.ZodType<T>,
    options: {
      method?: "GET" | "PATCH";
      body?: unknown;
      signal?: AbortSignal;
    } = {}
  ): Promise<T> {
    const token = await auth.getAccessToken();

    if (!token) {
      throw new Error(
        "Your session has expired. Please sign in."
      );
    }

    return apiRequest(path, schema, {
      ...options,
      token,
    });
  }

  return {
    auth,
    scope,
    allowed,
    call,
  };
}

export function useOperationsSummary() {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [...scope, "summary"],
    enabled: allowed(OPERATIONS_ROLES),
    queryFn: ({ signal }) =>
      call(
        "/operations/summary",
        operationsSummarySchema,
        { signal }
      ),
    refetchInterval: 30000,
  });
}

export function useNotificationSummary() {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [...scope, "notification-summary"],
    enabled: allowed(OPERATIONS_ROLES),
    queryFn: ({ signal }) =>
      call(
        "/operations/notification-summary",
        z.array(notificationSummarySchema),
        { signal }
      ),
    refetchInterval: 30000,
  });
}

export function useReconciliationRuns(page = 0) {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [...scope, "reconciliation", page],
    enabled: allowed(OPERATIONS_ROLES),
    queryFn: ({ signal }) =>
      call(
        "/operations/payment-reconciliation" +
          pagination(page),
        z.array(reconciliationRunSchema),
        { signal }
      ),
  });
}

export function useReconciliationFindings(
  runId: string,
  page = 0
) {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [
      ...scope,
      "findings",
      runId,
      page,
    ],
    enabled:
      allowed(OPERATIONS_ROLES) &&
      z.string().uuid().safeParse(runId).success,
    queryFn: ({ signal }) =>
      call(
        "/operations/payment-reconciliation/" +
          encodeURIComponent(runId) +
          "/findings" +
          pagination(page),
        z.array(reconciliationFindingSchema),
        { signal }
      ),
  });
}

export function useSupportDisputes(page = 0) {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [...scope, "support", page],
    enabled: allowed(SUPPORT_ROLES),
    queryFn: ({ signal }) =>
      call(
        "/disputes" + pagination(page),
        z.array(supportDisputeSchema),
        { signal }
      ),
  });
}

export function useUpdateDispute() {
  const { auth, scope, allowed, call } =
    useOperationsClient();

  const client = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      id: string;
      body: UpdateDisputeInput;
    }) => {
      if (
        !allowed([
          "support_agent",
          "platform_admin",
        ])
      ) {
        throw new Error(
          "You cannot update support cases."
        );
      }

      const id = z.string().uuid().parse(input.id);

      return call(
        `/disputes/${encodeURIComponent(id)}`,
        supportDisputeSchema,
        {
          method: "PATCH",
          body: updateDisputeSchema.parse(input.body),
        }
      );
    },

    retry: false,

    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: scope,
        }),
        client.invalidateQueries({
          queryKey: [
            "services",
            auth.user?.id,
            "disputes",
          ],
        }),
      ]);
    },
  });
}

export function useAuditEvents(page = 0) {
  const { scope, allowed, call } =
    useOperationsClient();

  return useQuery({
    queryKey: [...scope, "audit", page],
    enabled: allowed(AUDIT_ROLES),
    queryFn: ({ signal }) =>
      call(
        "/operations/audit" + pagination(page),
        z.array(auditEventSchema),
        { signal }
      ),
  });
}

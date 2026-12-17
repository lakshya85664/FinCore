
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
  serviceWalletSchema,
  serviceTransactionSchema,
  paymentSchema,
  paymentCreationSchema,
  statementSchema,
  disputeSchema,
  notificationSchema,
} from "@/types/services";

export const SERVICE_PAGE_SIZE = 20;

function pagination(page: number) {
  return (
    `?limit=${SERVICE_PAGE_SIZE}` +
    `&offset=${page * SERVICE_PAGE_SIZE}`
  );
}

function useServiceClient() {
  const auth = useAuth();

  async function call<T>(
    path: string,
    schema: z.ZodType<T>,
    options: {
      method?: "GET" | "POST" | "PATCH";
      body?: unknown;
      idempotencyKey?: string;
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
    call,
    userId: auth.user?.id,
    role: auth.user?.role,
  };
}

export function useServiceWallets() {
  const { call, userId, role } =
    useServiceClient();

  return useQuery({
    queryKey: ["services", userId, "wallets"],
    enabled: !!userId && role === "customer",
    queryFn: ({ signal }) =>
      call(
        "/wallets",
        z.array(serviceWalletSchema),
        { signal }
      ),
  });
}

export function usePayments(page = 0) {
  const { call, userId, role } =
    useServiceClient();

  return useQuery({
    queryKey: ["services", userId, "payments", page],
    enabled: !!userId && role === "customer",
    queryFn: ({ signal }) =>
      call(
        "/payments/intents" + pagination(page),
        z.array(paymentSchema),
        { signal }
      ),
    refetchInterval: query =>
      query.state.data?.some(payment =>
        ["creating", "pending", "processing"]
          .includes(payment.status)
      )
        ? 5000
        : false,
  });
}

export function useCreatePayment() {
  const { call, userId } = useServiceClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      walletId: string;
      amountMinor: number;
      idempotencyKey: string;
    }) => {
      const { idempotencyKey, ...body } = input;

      const result = await call(
        "/payments/intents",
        paymentCreationSchema,
        {
          method: "POST",
          body,
          idempotencyKey,
        }
      );

      // Do not retain provider client secrets in UI state.
      return {
        payment: result.payment,
        replayed: result.replayed,
      };
    },

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["services", userId, "payments"],
      });
    },
  });
}

export function useStatement(
  walletId: string,
  page = 0
) {
  const { call, userId, role } =
    useServiceClient();

  return useQuery({
    queryKey: [
      "services",
      userId,
      "statement",
      walletId,
      page,
    ],
    enabled:
      !!userId &&
      !!walletId &&
      role === "customer",

    queryFn: ({ signal }) =>
      call(
        `/wallets/${encodeURIComponent(walletId)}` +
          "/statement" +
          pagination(page),
        statementSchema,
        { signal }
      ),
  });
}

export function useServiceTransactions(page = 0) {
  const { call, userId, role } =
    useServiceClient();

  return useQuery({
    queryKey: [
      "services",
      userId,
      "transactions",
      page,
    ],
    enabled: !!userId && role === "customer",
    queryFn: ({ signal }) =>
      call(
        "/transactions" + pagination(page),
        z.array(serviceTransactionSchema),
        { signal }
      ),
  });
}

export function useDisputes(page = 0) {
  const { call, userId } = useServiceClient();

  return useQuery({
    queryKey: ["services", userId, "disputes", page],
    enabled: !!userId,
    queryFn: ({ signal }) =>
      call(
        "/disputes" + pagination(page),
        z.array(disputeSchema),
        { signal }
      ),
  });
}

export function useCreateDispute() {
  const { call, userId } = useServiceClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      transactionId: string;
      reason: string;
    }) =>
      call("/disputes", disputeSchema, {
        method: "POST",
        body: input,
      }),

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["services", userId, "disputes"],
      });
    },
  });
}

export function useNotifications(page = 0) {
  const { call, userId } = useServiceClient();

  return useQuery({
    queryKey: [
      "services",
      userId,
      "notifications",
      page,
    ],
    enabled: !!userId,
    queryFn: ({ signal }) =>
      call(
        "/notifications" + pagination(page),
        z.array(notificationSchema),
        { signal }
      ),
    refetchInterval: 10000,
  });
}

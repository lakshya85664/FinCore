
"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { z } from "zod";

import { useAuth } from "@/providers/auth-provider";
import { apiRequest } from "@/lib/api";

import {
  walletSchema,
  beneficiarySchema,
  beneficiaryCreatedSchema,
  transactionSchema,
  transferResultSchema,
} from "@/types/finance";

type BeneficiaryInput = {
  walletId: string;
  nickname: string;
};

type TransferInput = {
  key: string;
  sourceWalletId: string;
  destinationWalletId: string;
  amountMinor: number;
  confirmationPassword: string;
};

export function useFinance(
  offset = 0,
  limit = 20
) {
  const auth = useAuth();
  const client = useQueryClient();

  const scope = [
    "finance",
    auth.user?.tenant_id,
    auth.user?.id,
  ] as const;

  const enabled =
    auth.status === "authenticated" &&
    auth.user?.role === "customer";

  const wallets = useQuery({
    queryKey: [...scope, "wallets"],

    enabled,

    queryFn: async ({ signal }) =>
      apiRequest(
        "/wallets",
        z.array(walletSchema),
        {
          token: await auth.getAccessToken(),
          signal,
        }
      ),
  });

  const beneficiaries = useQuery({
    queryKey: [...scope, "beneficiaries"],

    enabled,

    queryFn: async ({ signal }) =>
      apiRequest(
        "/beneficiaries",
        z.array(beneficiarySchema),
        {
          token: await auth.getAccessToken(),
          signal,
        }
      ),
  });

  const transactions = useQuery({
    queryKey: [
      ...scope,
      "transactions",
      offset,
      limit,
    ],

    enabled,

    queryFn: async ({ signal }) =>
      apiRequest(
        `/transactions?limit=${limit}&offset=${offset}`,
        z.array(transactionSchema),
        {
          token: await auth.getAccessToken(),
          signal,
        }
      ),
  });

  const invalidate = () =>
    client.invalidateQueries({
      queryKey: scope,
    });

  const createWallet = useMutation({
    mutationFn: async (name: string) =>
      apiRequest(
        "/wallets",
        walletSchema,
        {
          method: "POST",
          body: { name },
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    onSuccess: invalidate,
  });

  const addBeneficiary = useMutation({
    mutationFn: async (body: BeneficiaryInput) =>
      apiRequest(
        "/beneficiaries",
        beneficiaryCreatedSchema,
        {
          method: "POST",
          body,
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    onSuccess: invalidate,
  });

  const transfer = useMutation({
    mutationFn: async ({
      key,
      ...body
    }: TransferInput) =>
      apiRequest(
        "/transfers",
        transferResultSchema,
        {
          method: "POST",
          body,
          idempotencyKey: key,
          token: await auth.getAccessToken(),
        }
      ),

    retry: false,
    gcTime: 0,
    onSuccess: invalidate,
  });

  return {
    wallets,
    beneficiaries,
    transactions,
    createWallet,
    addBeneficiary,
    transfer,
  };
}

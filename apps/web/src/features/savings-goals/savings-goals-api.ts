import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../lib/api";
import type {
  SavingsGoal,
  SavingsGoalListResponse,
} from "../../types/savings-goal";
import { walletQueryKeys } from "../wallets/use-wallets";

export const savingsGoalQueryKeys = {
  all: ["savings-goals"] as const,
  list: () => [...savingsGoalQueryKeys.all, "list"] as const,
  detail: (goalId: string) =>
    [...savingsGoalQueryKeys.all, "detail", goalId] as const,
};

export async function getSavingsGoals(): Promise<SavingsGoalListResponse> {
  const { data } = await api.get<SavingsGoalListResponse>("/savings-goals");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export interface CreateSavingsGoalInput {
  name: string;
  targetAmount: string;
  currency: "IDR" | "USD";
  targetDate?: string;
}

export async function createSavingsGoal(
  input: CreateSavingsGoalInput,
): Promise<SavingsGoal> {
  const { data } = await api.post<SavingsGoal>("/savings-goals", input);

  return data;
}

export interface MoveGoalFundsInput {
  goalId: string;
  amount: string;
  walletId: string;
  idempotencyKey: string;
}

export async function contributeToGoal({
  goalId,
  amount,
  walletId,
  idempotencyKey,
}: MoveGoalFundsInput): Promise<void> {
  await api.post(`/savings-goals/${goalId}/contributions`, {
    fromWalletId: walletId,
    amount,
    idempotencyKey,
  });
}

export async function withdrawFromGoal({
  goalId,
  amount,
  walletId,
  idempotencyKey,
}: MoveGoalFundsInput): Promise<void> {
  await api.post(`/savings-goals/${goalId}/withdrawals`, {
    toWalletId: walletId,
    amount,
    idempotencyKey,
  });
}

export async function closeSavingsGoal(goalId: string): Promise<void> {
  await api.delete(`/savings-goals/${goalId}`);
}

function invalidateGoalData(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: savingsGoalQueryKeys.all });
  void queryClient.invalidateQueries({ queryKey: walletQueryKeys.all });
  void queryClient.invalidateQueries({ queryKey: ["transactions"] });
}

export function useSavingsGoals() {
  const query = useQuery({
    queryKey: savingsGoalQueryKeys.list(),
    queryFn: getSavingsGoals,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
  });

  return {
    goals: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useCreateSavingsGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateSavingsGoalInput) => createSavingsGoal(input),
    onSuccess: () => invalidateGoalData(queryClient),
  });
}

export function useContributeToGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MoveGoalFundsInput) => contributeToGoal(input),
    onSuccess: () => invalidateGoalData(queryClient),
  });
}

export function useWithdrawFromGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MoveGoalFundsInput) => withdrawFromGoal(input),
    onSuccess: () => invalidateGoalData(queryClient),
  });
}

export function useCloseSavingsGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (goalId: string) => closeSavingsGoal(goalId),
    onSuccess: () => invalidateGoalData(queryClient),
  });
}

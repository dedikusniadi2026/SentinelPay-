import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createWallet,
  getWallet,
  getWallets,
  updateWalletName,
  type CreateWalletInput,
} from "./wallet-api";

export const walletQueryKeys = {
  all: ["wallets"] as const,
  list: () => [...walletQueryKeys.all, "list"] as const,
  detail: (walletId: string) =>
    [...walletQueryKeys.all, "detail", walletId] as const,
};

export function useWallets() {
  const query = useQuery({
    queryKey: walletQueryKeys.list(),
    queryFn: getWallets,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
  });

  return {
    wallets: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useWallet(walletId: string | undefined) {
  const query = useQuery({
    queryKey: walletQueryKeys.detail(walletId ?? "missing"),
    queryFn: () => getWallet(walletId as string),
    enabled: Boolean(walletId),
    staleTime: 15_000,
    retry: 1,
  });

  return {
    wallet: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useUpdateWalletName(walletId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => updateWalletName(walletId, name),
    onSuccess: (wallet) => {
      queryClient.setQueryData(walletQueryKeys.detail(walletId), wallet);
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.list() });
    },
  });
}

export function useCreateWallet() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateWalletInput) => createWallet(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.all });
    },
  });
}

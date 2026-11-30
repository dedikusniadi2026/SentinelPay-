import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "../../lib/api";
import {
  createDeposit,
  createWithdrawal,
  getTransaction,
  getTransactions,
  getTransfers,
  type FundingInput,
} from "./transfer-api";
import { walletQueryKeys } from "../wallets/use-wallets";
import type {
  TransactionQuery,
  Transfer,
} from "../../types/transfer";

export const transferQueryKeys = {
  all: ["transfers"] as const,
  list: () => [...transferQueryKeys.all, "list"] as const,
};

export const transactionQueryKeys = {
  all: ["transactions"] as const,
  list: (query: TransactionQuery) =>
    [...transactionQueryKeys.all, "list", query] as const,
  detail: (transactionId: string) =>
    [...transactionQueryKeys.all, "detail", transactionId] as const,
};

export function useTransfers() {
  const query = useQuery({
    queryKey: transferQueryKeys.list(),
    queryFn: getTransfers,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
  });

  return {
    transfers: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useTransactions(query: TransactionQuery) {
  const result = useQuery({
    queryKey: transactionQueryKeys.list(query),
    queryFn: () => getTransactions(query),
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });

  return {
    transactions: result.data?.items ?? [],
    page: result.data?.page ?? query.page ?? 1,
    total: result.data?.total ?? 0,
    totalPages: result.data?.totalPages ?? 1,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useTransfer(transferId: string | undefined) {
  const query = useQuery({
    queryKey: transactionQueryKeys.detail(transferId ?? "missing"),
    queryFn: () => getTransaction(transferId as string),
    enabled: Boolean(transferId),
    staleTime: 15_000,
    retry: 1,
  });

  return {
    transfer: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

interface CreateTransferInput {
  fromWalletId: string;
  toWalletId: string;
  amount: string;
  idempotencyKey: string;
}

export function useCreateTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateTransferInput): Promise<Transfer> => {
      const { data } = await api.post<Transfer>("/transfers", input);
      return data;
    },
    onSuccess: (transfer) => {
      queryClient.setQueryData(
        transactionQueryKeys.detail(transfer.id),
        transfer,
      );
      void queryClient.invalidateQueries({
        queryKey: transactionQueryKeys.all,
      });
      void queryClient.invalidateQueries({
        queryKey: transferQueryKeys.all,
      });
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.all });
    },
  });
}

function useFundingMutation(kind: "deposits" | "withdrawals") {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: FundingInput): Promise<Transfer> =>
      kind === "deposits"
        ? createDeposit(input)
        : createWithdrawal(input),
    onSuccess: (transaction) => {
      queryClient.setQueryData(
        transactionQueryKeys.detail(transaction.id),
        transaction,
      );
      void queryClient.invalidateQueries({
        queryKey: transactionQueryKeys.all,
      });
      void queryClient.invalidateQueries({
        queryKey: transferQueryKeys.all,
      });
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.all });
    },
  });
}

export function useCreateDeposit() {
  return useFundingMutation("deposits");
}

export function useCreateWithdrawal() {
  return useFundingMutation("withdrawals");
}

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";
import type {
  RefundPage,
  RefundRecord,
  RefundStatus,
} from "../refunds/refund-api";

export interface AdminRefundSummary {
  requested: number;
  approved: number;
  processed: number;
  rejected: number;
}

export interface AdminRefundQuery {
  status?: RefundStatus;
  q?: string;
  page?: number;
  transactionId?: string;
}

export interface DecideRefundInput {
  decision: "APPROVED" | "REJECTED";
  note?: string;
}

const adminRefundKeys = {
  all: ["admin", "refunds"] as const,
  summary: () => [...adminRefundKeys.all, "summary"] as const,
  list: (query: AdminRefundQuery) =>
    [...adminRefundKeys.all, "list", query] as const,
};

export async function getAdminRefundSummary(): Promise<AdminRefundSummary> {
  const { data } = await api.get<AdminRefundSummary>("/admin/refunds/summary");

  return data;
}

export async function getAdminRefunds(
  query: AdminRefundQuery,
): Promise<RefundPage> {
  const { data } = await api.get<RefundPage>("/admin/refunds", {
    params: { ...query, pageSize: 25 },
  });

  return data;
}

export async function requestRefund(
  transactionId: string,
  reason: string,
): Promise<RefundRecord> {
  const { data } = await api.post<RefundRecord>("/admin/refunds", {
    transactionId,
    reason,
  });

  return data;
}

export async function decideRefund(
  refundId: string,
  input: DecideRefundInput,
): Promise<RefundRecord> {
  const { data } = await api.patch<RefundRecord>(
    `/admin/refunds/${refundId}/decision`,
    input,
  );

  return data;
}

export async function processRefund(refundId: string): Promise<RefundRecord> {
  const { data } = await api.patch<RefundRecord>(
    `/admin/refunds/${refundId}/process`,
  );

  return data;
}

export function useAdminRefundSummary() {
  const query = useQuery({
    queryKey: adminRefundKeys.summary(),
    queryFn: getAdminRefundSummary,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    summary: query.data,
    isLoading: query.isPending,
    isError: query.isError,
  };
}

export function useAdminRefunds(queryInput: AdminRefundQuery) {
  const query = useQuery({
    queryKey: adminRefundKeys.list(queryInput),
    queryFn: () => getAdminRefunds(queryInput),
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return {
    refunds: query.data?.items ?? [],
    page: query.data?.page ?? 1,
    totalPages: query.data?.totalPages ?? 1,
    total: query.data?.total ?? 0,
    isLoading: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useTransactionRefunds(transactionId: string | undefined) {
  const query = useQuery({
    queryKey: [...adminRefundKeys.all, "transaction", transactionId],
    queryFn: () =>
      getAdminRefunds({ transactionId: transactionId as string }),
    enabled: Boolean(transactionId),
    staleTime: 10_000,
    retry: 1,
  });

  return {
    refunds: query.data?.items ?? [],
    isLoading: query.isPending,
  };
}

function useInvalidateRefunds() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: adminRefundKeys.all });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "transaction"],
    });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "transactions"],
    });
  };
}

export function useRequestRefund() {
  const invalidate = useInvalidateRefunds();

  return useMutation({
    mutationFn: ({
      transactionId,
      reason,
    }: {
      transactionId: string;
      reason: string;
    }) => requestRefund(transactionId, reason),
    onSuccess: invalidate,
  });
}

export function useDecideRefund() {
  const invalidate = useInvalidateRefunds();

  return useMutation({
    mutationFn: ({
      refundId,
      input,
    }: {
      refundId: string;
      input: DecideRefundInput;
    }) => decideRefund(refundId, input),
    onSuccess: invalidate,
  });
}

export function useProcessRefund() {
  const invalidate = useInvalidateRefunds();

  return useMutation({
    mutationFn: (refundId: string) => processRefund(refundId),
    onSuccess: invalidate,
  });
}

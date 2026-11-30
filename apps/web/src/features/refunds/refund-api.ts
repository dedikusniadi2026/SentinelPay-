import { useQuery } from "@tanstack/react-query";

import { api } from "../../lib/api";

export type RefundStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "PROCESSING"
  | "PROCESSED"
  | "CANCELLED";

export interface RefundRecord {
  id: string;
  reference: string;
  transactionId: string;
  transactionReference: string;
  customerUserId: string;
  customerEmail: string;
  amount: string;
  currency: string;
  reason: string;
  status: RefundStatus;
  requestedBy: string;
  requesterEmail: string;
  requestedAt: string;
  decidedBy: string | null;
  deciderEmail: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  processedBy: string | null;
  processorEmail: string | null;
  processedAt: string | null;
  resultingTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RefundPage {
  items: RefundRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RefundQuery {
  status?: RefundStatus;
  transactionId?: string;
  page?: number;
}

export const refundQueryKeys = {
  all: ["refunds"] as const,
  list: (query: RefundQuery) =>
    [...refundQueryKeys.all, "list", query] as const,
};

export async function getRefunds(query: RefundQuery): Promise<RefundPage> {
  const { data } = await api.get<RefundPage>("/refunds", {
    params: { ...query, pageSize: 50 },
  });

  return data;
}

export function useTransactionRefunds(transactionId: string | undefined) {
  const query = useQuery({
    queryKey: refundQueryKeys.list({ transactionId }),
    queryFn: () => getRefunds({ transactionId }),
    enabled: Boolean(transactionId),
    staleTime: 15_000,
    retry: 1,
  });

  return {
    refunds: query.data?.items ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

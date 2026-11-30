import { useQuery } from "@tanstack/react-query";

import { api } from "../../lib/api";

export interface SpendingCurrencySummary {
  currency: "IDR" | "USD";
  deposits: string;
  withdrawals: string;
  withdrawalFees: string;
  transfers: string;
  reversals: string;
  externalNetFlow: string;
  transactionCount: number;
  averageDailyOutflow: string;
}

export interface DailySpendingPoint {
  date: string;
  currency: "IDR" | "USD";
  deposits: string;
  withdrawals: string;
  transfers: string;
}

export interface SpendingDestination {
  walletId: string;
  walletName: string;
  currency: "IDR" | "USD";
  transferCount: number;
  total: string;
}

export interface SpendingOverview {
  period: { days: number; from: string; to: string };
  currencies: SpendingCurrencySummary[];
  daily: DailySpendingPoint[];
  topDestinations: SpendingDestination[];
  busiestDay: { date: string; transactionCount: number } | null;
  flaggedTransactions: number;
}

export const insightsQueryKey = (days: number) =>
  ["insights", "spending", days] as const;

export async function getSpendingOverview(
  days: number,
): Promise<SpendingOverview> {
  const { data } = await api.get<SpendingOverview>(
    "/insights/spending",
    { params: { days } },
  );

  if (!Array.isArray(data.currencies)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export function useSpendingOverview(days: number) {
  const query = useQuery({
    queryKey: insightsQueryKey(days),
    queryFn: () => getSpendingOverview(days),
    staleTime: 30_000,
    retry: 1,
  });

  return {
    overview: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

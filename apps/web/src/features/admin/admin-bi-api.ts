import axios from "axios";
import { useQuery } from "@tanstack/react-query";

import { api } from "../../lib/api";

export const BI_DATASETS = [
  "transactions",
  "revenue",
  "customers",
  "risk",
] as const;

export type BiDataset = (typeof BI_DATASETS)[number];

export interface BiRange {
  from?: string;
  to?: string;
}

export interface BiActivityRow {
  day: string;
  type: string;
  currency: string;
  count: number;
  completed: number;
  failed: number;
  volume: string;
  fees: string;
}

export interface BiKpiRow {
  currency: string;
  completed: number;
  failed: number;
  pending: number;
  reversed: number;
  depositVolume: string;
  withdrawalVolume: string;
  transferVolume: string;
  fees: string;
  averageTicket: string;
  successRate: number | null;
}

export interface BiOverview {
  range: { from: string; to: string };
  definitions: { operational: string; accounting: string };
  operational: {
    transactionActivity: BiActivityRow[];
    kpis: BiKpiRow[];
    customers: {
      newCustomers: number;
      activeCustomers: number;
      loggedInCustomers: number;
    };
    customerSignupsByDay: Array<{ day: string; newCustomers: number }>;
    fraud: {
      assessments: number;
      highRisk: number;
      flagged: number;
      cleared: number;
      pending: number;
      averageScore: string;
    };
    aml: { open: number; criticalOpen: number };
    complianceCases: { open: number; overdue: number };
    refunds: {
      total: number;
      requested: number;
      awaitingSecondApproval: number;
      approved: number;
      processed: number;
      rejected: number;
      expired: number;
    };
    privacyRequests: {
      pending: number;
      processing: number;
      completed: number;
      rejected: number;
    };
    events: { pending: number; failed: number; deadLetter: number };
    webhookDeliveries: {
      delivered: number;
      failed: number;
      deadLetter: number;
    };
    failedLogins: { failedLogins: number };
  };
  accounting: {
    trialBalance: Array<{
      currency: string;
      debits: string;
      credits: string;
      balanced: boolean;
    }>;
    feeIncome: Array<{ currency: string; feeIncome: string }>;
  };
  cache: { hit: boolean; ttlSeconds: number };
}

export const biQueryKeys = {
  all: ["admin", "bi"] as const,
  overview: (range: BiRange) =>
    [...biQueryKeys.all, "overview", range] as const,
};

export async function getBiOverview(range: BiRange): Promise<BiOverview> {
  const { data } = await api.get<BiOverview>("/admin/bi/overview", {
    params: range,
  });
  return data;
}

export function isFeatureDisabled(error: unknown): boolean {
  return (
    axios.isAxiosError(error) && error.response?.status === 403
  );
}

export async function downloadBiDataset(
  dataset: BiDataset,
  range: BiRange,
): Promise<string> {
  const response = await api.get<Blob>("/admin/bi/export", {
    params: { dataset, ...range },
    responseType: "blob",
  });

  const disposition = String(
    response.headers["content-disposition"] ?? "",
  );
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName = match?.[1] ?? `sentinelpay-bi-${dataset}.csv`;

  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return fileName;
}

export function useBiOverview(range: BiRange) {
  const result = useQuery({
    queryKey: biQueryKeys.overview(range),
    queryFn: () => getBiOverview(range),
    staleTime: 20_000,
    retry: 1,
  });

  return {
    overview: result.data,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    isError: result.isError,
    error: result.error,
    refetch: result.refetch,
  };
}

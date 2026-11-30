import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type SettlementStatus =
  | "PENDING"
  | "PROCESSING"
  | "SETTLED"
  | "FAILED"
  | "CANCELLED";

export type SettlementEnvironment = "SANDBOX" | "PRODUCTION";

export type ReconciliationStatus =
  | "MATCHED"
  | "AMOUNT_MISMATCH"
  | "MISSING_INTERNAL"
  | "MISSING_PROVIDER"
  | "RESOLVED";

export type ExceptionStatus = "OPEN" | "RESOLVED" | "WAIVED";
export type ExceptionSeverity = "LOW" | "MEDIUM" | "HIGH";

export interface CurrencyTotal {
  currency: "IDR" | "USD";
  total?: number;
  settled?: number;
  settledVolume: string;
  pendingVolume: string;
}

export interface SettlementSummary {
  generatedAt: string;
  environment: SettlementEnvironment;
  providerName: string;
  sandbox: boolean;
  note: string;
  total: number;
  pending: number;
  processing: number;
  settled: number;
  failed: number;
  cancelled: number;
  pendingVolume: string;
  settledVolume: string;
  openExceptions: number;
  lastSettledAt: string | null;
  currencies: CurrencyTotal[];
}

export interface SettlementRow {
  id: string;
  reference: string;
  providerId: string | null;
  providerName: string | null;
  providerReference: string | null;
  environment: SettlementEnvironment;
  status: SettlementStatus;
  currency: "IDR" | "USD";
  totalAmount: string;
  feeTotal: string;
  itemCount: number;
  matchedCount: number;
  exceptionCount: number;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  settledAt: string | null;
}

export interface SettlementItem {
  id: string;
  transactionId: string | null;
  internalReference: string | null;
  providerReference: string | null;
  amount: string;
  feeAmount: string;
  currency: "IDR" | "USD";
  status: string;
  createdAt: string;
}

export interface ReconciliationRecord {
  id: string;
  settlementId?: string;
  settlementReference?: string;
  internalReference: string | null;
  providerReference: string | null;
  internalAmount: string | null;
  providerAmount: string | null;
  difference: string | null;
  currency: "IDR" | "USD";
  status: ReconciliationStatus;
  createdAt: string;
}

export interface ReconciliationException {
  id: string;
  settlementId: string;
  settlementReference: string;
  recordId: string;
  recordStatus: string;
  internalReference: string | null;
  providerReference: string | null;
  internalAmount: string | null;
  providerAmount: string | null;
  difference: string | null;
  currency: "IDR" | "USD";
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  note: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedByEmail: string | null;
}

export interface ReconciliationReportBatch {
  id: string;
  reference: string;
  status: SettlementStatus;
  currency: "IDR" | "USD";
  totalAmount: string;
  itemCount: number;
  matchedCount: number;
  exceptionCount: number;
  periodStart: string;
  periodEnd: string;
  settledAt: string | null;
  createdAt: string;
  reconciledCount: number;
  openExceptions: number;
}

export interface SettlementDetail {
  settlement: SettlementRow;
  items: SettlementItem[];
  reconciliation: ReconciliationRecord[];
  exceptions: ReconciliationException[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SettlementQuery {
  q?: string;
  status?: SettlementStatus;
  currency?: "IDR" | "USD";
  environment?: SettlementEnvironment;
  page?: number;
  pageSize?: number;
}

export interface ReconciliationQuery {
  settlementId?: string;
  status?: ReconciliationStatus;
  page?: number;
  pageSize?: number;
}

export interface ExceptionQuery {
  settlementId?: string;
  status?: ExceptionStatus;
  severity?: ExceptionSeverity;
  page?: number;
  pageSize?: number;
}

export interface ProviderSettlementRecordInput {
  internalReference?: string;
  providerReference: string;
  amount: string;
  feeAmount?: string;
  currency?: "IDR" | "USD";
}

export interface CreateSettlementBatchInput {
  from: string;
  to: string;
  currency: "IDR" | "USD";
  providerId?: string;
  idempotencyKey: string;
}

export const settlementsQueryKeys = {
  all: ["admin", "settlements"] as const,
  summary: () => [...settlementsQueryKeys.all, "summary"] as const,
  list: (query: SettlementQuery) =>
    [...settlementsQueryKeys.all, "list", query] as const,
  detail: (id: string) =>
    [...settlementsQueryKeys.all, "detail", id] as const,
  reconciliation: (query: ReconciliationQuery) =>
    [...settlementsQueryKeys.all, "reconciliation", query] as const,
  exceptions: (query: ExceptionQuery) =>
    [...settlementsQueryKeys.all, "exceptions", query] as const,
  reports: () => [...settlementsQueryKeys.all, "reports"] as const,
};

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `stl-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function usePaginated<T, Q>(
  queryKey: readonly unknown[],
  query: Q,
  queryFn: (query: Q) => Promise<Paginated<T>>,
  enabled = true,
) {
  const result = useQuery({
    queryKey,
    queryFn: () => queryFn(query),
    enabled,
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return {
    data: result.data,
    items: result.data?.items ?? [],
    page: result.data?.page ?? 1,
    total: result.data?.total ?? 0,
    totalPages: result.data?.totalPages ?? 1,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useSettlementSummary() {
  return useQuery({
    queryKey: settlementsQueryKeys.summary(),
    queryFn: async () => {
      const { data } = await api.get<SettlementSummary>(
        "/admin/settlements/summary",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useSettlements(query: SettlementQuery, enabled = true) {
  return usePaginated(
    settlementsQueryKeys.list(query),
    query,
    async (input) => {
      const { data } = await api.get<Paginated<SettlementRow>>(
        "/admin/settlements",
        { params: input },
      );

      return data;
    },
    enabled,
  );
}

export function useSettlementDetail(id: string | undefined) {
  return useQuery({
    queryKey: settlementsQueryKeys.detail(id ?? "missing"),
    queryFn: async () => {
      const { data } = await api.get<SettlementDetail>(
        `/admin/settlements/${id as string}`,
      );

      return data;
    },
    enabled: Boolean(id),
    staleTime: 5_000,
    retry: 1,
  });
}

export function useReconciliationRecords(
  query: ReconciliationQuery,
  enabled = true,
) {
  return usePaginated(
    settlementsQueryKeys.reconciliation(query),
    query,
    async (input) => {
      const { data } = await api.get<Paginated<ReconciliationRecord>>(
        "/admin/settlements/reconciliation",
        { params: input },
      );

      return data;
    },
    enabled,
  );
}

export function useReconciliationExceptions(
  query: ExceptionQuery,
  enabled = true,
) {
  return usePaginated(
    settlementsQueryKeys.exceptions(query),
    query,
    async (input) => {
      const { data } = await api.get<Paginated<ReconciliationException>>(
        "/admin/settlements/exceptions",
        { params: input },
      );

      return data;
    },
    enabled,
  );
}

export function useReconciliationReports() {
  return useQuery({
    queryKey: settlementsQueryKeys.reports(),
    queryFn: async () => {
      const { data } = await api.get<{
        generatedAt: string;
        batches: ReconciliationReportBatch[];
      }>("/admin/settlements/reports");

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

function useSettlementMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: settlementsQueryKeys.all,
      });
    },
  });
}

export function useCreateSettlementBatch() {
  return useSettlementMutation(
    async (input: CreateSettlementBatchInput) => {
      const { data } = await api.post<SettlementDetail>(
        "/admin/settlements",
        input,
      );

      return data;
    },
  );
}

export function useReconcileSettlement() {
  return useSettlementMutation(
    async ({
      settlementId,
      providerRecords,
    }: {
      settlementId: string;
      providerRecords: ProviderSettlementRecordInput[];
    }) => {
      const { data } = await api.post<SettlementDetail>(
        `/admin/settlements/${settlementId}/reconcile`,
        { providerRecords },
      );

      return data;
    },
  );
}

export function useResolveException() {
  return useSettlementMutation(
    async ({
      exceptionId,
      status,
      note,
    }: {
      exceptionId: string;
      status: "RESOLVED" | "WAIVED";
      note: string;
    }) => {
      const { data } = await api.post(
        `/admin/settlements/exceptions/${exceptionId}/resolve`,
        { status, note },
      );

      return data;
    },
  );
}

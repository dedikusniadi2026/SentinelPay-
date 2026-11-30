import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export interface RiskPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ComplianceSummary {
  pendingKyc: number;
  openAlerts: number;
  criticalAlerts: number;
  openCases: number;
  frozenAccounts: number;
  highRiskTransactions: number;
}

export interface KycRow {
  userId: string;
  email: string;
  status: string;
  legalName: string;
  dateOfBirth: string | null;
  country: string;
  documentType: string;
  documentLast4: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  reviewedByEmail: string | null;
}

export interface AlertRow {
  id: string;
  reference: string;
  ruleCode: string;
  severity: string;
  status: string;
  riskScore: number;
  details: Record<string, unknown> | null;
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  email: string;
  userId: string;
  transactionId: string | null;
  transactionReference: string | null;
  assignedToEmail: string | null;
}

export type CaseType = "AML" | "FRAUD" | "KYC" | "OTHER";
export type CasePriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type CaseStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "CLOSED";

export interface CaseRow {
  id: string;
  reference: string;
  caseType: CaseType;
  status: CaseStatus;
  priority: CasePriority;
  summary: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  email: string;
  userId: string;
  assignedToEmail: string | null;
  createdByEmail: string | null;
}

export interface CaseNote {
  id: string;
  body: string;
  createdAt: string;
  authorEmail: string | null;
}

export interface CaseDetail extends CaseRow {
  notes: CaseNote[];
}

export interface RiskQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  severity?: string;
}

export interface FailedAttemptRow {
  id: string;
  type: string;
  amount: string;
  currency: "IDR" | "USD";
  failureCode: string;
  failureMessage: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  walletId: string | null;
  walletName: string | null;
  email: string | null;
}

export interface FailedAttemptQuery {
  page?: number;
  pageSize?: number;
  code?: string;
  q?: string;
}

export interface PlatformSetting {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
  updatedByEmail: string | null;
}

export interface RuntimeStatus {
  uptimeSeconds: number;
  databasePool: { total: number; idle: number; waiting: number };
  backgroundJobs: {
    runnerConfigured: boolean;
    jobs: unknown[];
    note: string;
  };
}

export interface MetricsSnapshot {
  startedAt: string;
  uptimeSeconds: number;
  requests: {
    total: number;
    inFlight: number;
    byStatusClass: Record<string, number>;
    byMethod: Record<string, number>;
    averageDurationMs: number;
  };
  process: { rssBytes: number; heapUsedBytes: number };
}

export const complianceQueryKeys = {
  all: ["admin", "compliance"] as const,
  summary: () => [...complianceQueryKeys.all, "summary"] as const,
  kyc: (query: RiskQuery) => [...complianceQueryKeys.all, "kyc", query] as const,
  alerts: (query: RiskQuery) =>
    [...complianceQueryKeys.all, "alerts", query] as const,
  cases: (query: RiskQuery) =>
    [...complianceQueryKeys.all, "cases", query] as const,
  case: (caseId: string) =>
    [...complianceQueryKeys.all, "case", caseId] as const,
  settings: () => ["admin", "settings"] as const,
  failedAttempts: (query: FailedAttemptQuery) =>
    ["admin", "operations", "failed-attempts", query] as const,
  jobs: () => ["admin", "operations", "jobs"] as const,
  metrics: () => ["admin", "operations", "metrics"] as const,
};

async function getRiskPage<T>(
  path: string,
  query: RiskQuery,
): Promise<RiskPage<T>> {
  const { data } = await api.get<RiskPage<T>>(path, { params: query });
  return data;
}

export async function getComplianceSummary(): Promise<ComplianceSummary> {
  const { data } = await api.get<ComplianceSummary>(
    "/admin/compliance/summary",
  );
  return data;
}

export const getKycPage = (query: RiskQuery) =>
  getRiskPage<KycRow>("/admin/compliance/kyc", query);

export async function reviewKyc(
  userId: string,
  decision: "APPROVED" | "REJECTED",
  reason?: string,
): Promise<KycRow> {
  const { data } = await api.patch<KycRow>(
    `/admin/compliance/kyc/${userId}/review`,
    { decision, reason },
  );
  return data;
}

export const getAlertsPage = (query: RiskQuery) =>
  getRiskPage<AlertRow>("/admin/compliance/alerts", query);

export async function reviewAlert(
  alertId: string,
  input: {
    status: "OPEN" | "INVESTIGATING" | "RESOLVED" | "DISMISSED";
    resolutionNote?: string;
  },
): Promise<AlertRow> {
  const { data } = await api.patch<AlertRow>(
    `/admin/compliance/alerts/${alertId}`,
    input,
  );
  return data;
}

export const getCasesPage = (query: RiskQuery) =>
  getRiskPage<CaseRow>("/admin/compliance/cases", query);

export async function getCase(caseId: string): Promise<CaseDetail> {
  const { data } = await api.get<CaseDetail>(
    `/admin/compliance/cases/${caseId}`,
  );
  return data;
}

export async function createCase(input: {
  userId: string;
  caseType: CaseType;
  priority: CasePriority;
  summary: string;
}): Promise<CaseRow> {
  const { data } = await api.post<CaseRow>(
    "/admin/compliance/cases",
    input,
  );
  return data;
}

export async function updateCase(
  caseId: string,
  input: {
    status?: CaseStatus;
    priority?: CasePriority;
  },
): Promise<CaseRow> {
  const { data } = await api.patch<CaseRow>(
    `/admin/compliance/cases/${caseId}`,
    input,
  );
  return data;
}

export async function addCaseNote(
  caseId: string,
  body: string,
): Promise<CaseNote> {
  const { data } = await api.post<CaseNote>(
    `/admin/compliance/cases/${caseId}/notes`,
    { body },
  );
  return data;
}

export async function freezeAccount(
  userId: string,
  reason: string,
): Promise<{ status?: string }> {
  const { data } = await api.post<{ status?: string }>(
    `/admin/compliance/users/${userId}/freeze`,
    { reason },
  );
  return data;
}

export async function unfreezeAccount(
  userId: string,
  reason: string,
): Promise<{ status?: string }> {
  const { data } = await api.post<{ status?: string }>(
    `/admin/compliance/users/${userId}/unfreeze`,
    { reason },
  );
  return data;
}

export async function downloadComplianceExport(
  type: "KYC" | "ALERTS",
): Promise<void> {
  const response = await api.get<Blob>("/admin/compliance/export", {
    params: { type },
    responseType: "blob",
  });

  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `sentinelpay-${type.toLowerCase()}-${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function getPlatformSettings(): Promise<PlatformSetting[]> {
  const { data } = await api.get<PlatformSetting[]>("/admin/settings");
  return data;
}

export async function updatePlatformSetting(
  key: string,
  value: unknown,
): Promise<PlatformSetting> {
  const { data } = await api.patch<PlatformSetting>(
    `/admin/settings/${encodeURIComponent(key)}`,
    { value },
  );
  return data;
}

export async function getFailedAttempts(
  query: FailedAttemptQuery,
): Promise<RiskPage<FailedAttemptRow>> {
  const { data } = await api.get<RiskPage<FailedAttemptRow>>(
    "/admin/operations/failed-attempts",
    { params: query },
  );
  return data;
}

export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  const { data } = await api.get<RuntimeStatus>("/admin/operations/jobs");
  return data;
}

export async function getMetricsSnapshot(): Promise<MetricsSnapshot> {
  const { data } = await api.get<MetricsSnapshot>("/admin/operations/metrics");
  return data;
}

export function useComplianceSummary() {
  const result = useQuery({
    queryKey: complianceQueryKeys.summary(),
    queryFn: getComplianceSummary,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    summary: result.data,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useKycPage(query: RiskQuery, enabled = true) {
  const result = useQuery({
    queryKey: complianceQueryKeys.kyc(query),
    queryFn: () => getKycPage(query),
    enabled,
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return pageResult(result);
}

export function useAlertsPage(query: RiskQuery, enabled = true) {
  const result = useQuery({
    queryKey: complianceQueryKeys.alerts(query),
    queryFn: () => getAlertsPage(query),
    enabled,
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return pageResult(result);
}

export function useCasesPage(query: RiskQuery, enabled = true) {
  const result = useQuery({
    queryKey: complianceQueryKeys.cases(query),
    queryFn: () => getCasesPage(query),
    enabled,
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return pageResult(result);
}

function pageResult<T>(result: {
  data?: RiskPage<T>;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: () => unknown;
}) {
  return {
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

export function useCaseDetail(caseId: string | null) {
  const result = useQuery({
    queryKey: complianceQueryKeys.case(caseId ?? "missing"),
    queryFn: () => getCase(caseId as string),
    enabled: Boolean(caseId),
    staleTime: 5_000,
    retry: 1,
  });

  return {
    detail: result.data,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

function useComplianceMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function useReviewKyc() {
  return useComplianceMutation(
    (input: {
      userId: string;
      decision: "APPROVED" | "REJECTED";
      reason?: string;
    }) => reviewKyc(input.userId, input.decision, input.reason),
  );
}

export function useReviewAlert() {
  return useComplianceMutation(
    (input: {
      alertId: string;
      status: "OPEN" | "INVESTIGATING" | "RESOLVED" | "DISMISSED";
      resolutionNote?: string;
    }) => reviewAlert(input.alertId, input),
  );
}

export function useCreateCase() {
  return useComplianceMutation(createCase);
}

export function useUpdateCase() {
  return useComplianceMutation(
    (input: {
      caseId: string;
      status?: CaseStatus;
      priority?: CasePriority;
    }) => updateCase(input.caseId, input),
  );
}

export function useAddCaseNote() {
  return useComplianceMutation(
    (input: { caseId: string; body: string }) =>
      addCaseNote(input.caseId, input.body),
  );
}

export function useFreezeAccount() {
  return useComplianceMutation(
    (input: { userId: string; reason: string }) =>
      freezeAccount(input.userId, input.reason),
  );
}

export function useUnfreezeAccount() {
  return useComplianceMutation(
    (input: { userId: string; reason: string }) =>
      unfreezeAccount(input.userId, input.reason),
  );
}

export function usePlatformSettings() {
  const result = useQuery({
    queryKey: complianceQueryKeys.settings(),
    queryFn: getPlatformSettings,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    settings: result.data ?? [],
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useUpdatePlatformSetting() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { key: string; value: unknown }) =>
      updatePlatformSetting(input.key, input.value),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: complianceQueryKeys.settings(),
      });
    },
  });
}

export function useFailedAttempts(query: FailedAttemptQuery) {
  const result = useQuery({
    queryKey: complianceQueryKeys.failedAttempts(query),
    queryFn: () => getFailedAttempts(query),
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return pageResult(result);
}

export function useRuntimeStatus(enabled = true) {
  const result = useQuery({
    queryKey: complianceQueryKeys.jobs(),
    queryFn: getRuntimeStatus,
    enabled,
    staleTime: 10_000,
    retry: 1,
  });

  return {
    status: result.data,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useMetricsSnapshot(enabled = true) {
  const result = useQuery({
    queryKey: complianceQueryKeys.metrics(),
    queryFn: getMetricsSnapshot,
    enabled,
    staleTime: 5_000,
    retry: 1,
  });

  return {
    metrics: result.data,
    isLoading: result.isPending,
    isFetching: result.isFetching,
    isError: result.isError,
    refetch: result.refetch,
  };
}

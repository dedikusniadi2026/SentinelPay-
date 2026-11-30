import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";
import type {
  PrivacyRequestPage,
  PrivacyRequestQuery,
  PrivacyRequestRow,
} from "../privacy/privacy-api";

export interface PrivacySummary {
  pendingErasure: number;
  pendingExport: number;
  completedLast30Days: number;
  accessEvents24h: number;
}

export interface AdminPrivacyRequestRow extends PrivacyRequestRow {
  userEmail: string;
}

export interface AdminPrivacyRequestPage
  extends Omit<PrivacyRequestPage, "items"> {
  items: AdminPrivacyRequestRow[];
}

export interface RetentionPolicy {
  dataCategory: string;
  description: string;
  legalBasis: string;
  retentionDays: number | null;
  action: "DELETE" | "ANONYMIZE" | "RETAIN";
  enabled: boolean;
  lastRunAt: string | null;
  lastRunDeleted: number | null;
  updatedAt: string;
}

export interface RetentionRunResult {
  dataCategory: string;
  retentionDays: number;
  execute: boolean;
  deleted: number;
  tables: Array<{ table: string; deleted: number }>;
}

export interface RetentionRunResponse {
  execute: boolean;
  results: RetentionRunResult[];
}

export interface DataAccessLog {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  subjectUserId: string | null;
  resource: string;
  action: string;
  purpose: string;
  recordCount: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface DataAccessLogPage {
  items: DataAccessLog[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const adminPrivacyQueryKeys = {
  all: ["admin", "privacy"] as const,
  summary: () => [...adminPrivacyQueryKeys.all, "summary"] as const,
  requests: (query: PrivacyRequestQuery) =>
    [...adminPrivacyQueryKeys.all, "requests", query] as const,
  retention: () => [...adminPrivacyQueryKeys.all, "retention"] as const,
  accessLogs: (page: number) =>
    [...adminPrivacyQueryKeys.all, "access-logs", page] as const,
};

export async function getPrivacySummary(): Promise<PrivacySummary> {
  const { data } = await api.get<PrivacySummary>("/admin/privacy/summary");
  return data;
}

export async function getAdminPrivacyRequests(
  query: PrivacyRequestQuery,
): Promise<AdminPrivacyRequestPage> {
  const { data } = await api.get<AdminPrivacyRequestPage>(
    "/admin/privacy/requests",
    { params: query },
  );
  return data;
}

export async function decideErasure(input: {
  requestId: string;
  action: "PROCESS" | "REJECT";
  note: string;
}): Promise<PrivacyRequestRow> {
  const { data } = await api.post<PrivacyRequestRow>(
    `/admin/privacy/requests/${input.requestId}/decision`,
    { action: input.action, note: input.note },
  );
  return data;
}

export async function getRetentionPolicies(): Promise<RetentionPolicy[]> {
  const { data } = await api.get<RetentionPolicy[]>(
    "/admin/privacy/retention-policies",
  );
  return data;
}

export async function runRetention(input: {
  execute: boolean;
  categories?: string[];
}): Promise<RetentionRunResponse> {
  const { data } = await api.post<RetentionRunResponse>(
    "/admin/privacy/retention/run",
    input,
  );
  return data;
}

export async function getAccessLogs(
  page: number,
): Promise<DataAccessLogPage> {
  const { data } = await api.get<DataAccessLogPage>(
    "/admin/privacy/access-logs",
    { params: { page, pageSize: 20 } },
  );
  return data;
}

export function usePrivacySummary() {
  const result = useQuery({
    queryKey: adminPrivacyQueryKeys.summary(),
    queryFn: getPrivacySummary,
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

export function useAdminPrivacyRequests(query: PrivacyRequestQuery) {
  const result = useQuery({
    queryKey: adminPrivacyQueryKeys.requests(query),
    queryFn: () => getAdminPrivacyRequests(query),
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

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

export function useDecideErasure() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: decideErasure,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: adminPrivacyQueryKeys.all,
      });
    },
  });
}

export function useRetentionPolicies() {
  const result = useQuery({
    queryKey: adminPrivacyQueryKeys.retention(),
    queryFn: getRetentionPolicies,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    policies: result.data ?? [],
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useRunRetention() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: runRetention,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: adminPrivacyQueryKeys.all,
      });
    },
  });
}

export function useAccessLogs(page: number) {
  const result = useQuery({
    queryKey: adminPrivacyQueryKeys.accessLogs(page),
    queryFn: () => getAccessLogs(page),
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return {
    items: result.data?.items ?? [],
    page: result.data?.page ?? 1,
    total: result.data?.total ?? 0,
    totalPages: result.data?.totalPages ?? 1,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

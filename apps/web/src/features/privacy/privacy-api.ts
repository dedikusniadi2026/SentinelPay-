import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export const CONSENT_TYPES = [
  "TERMS_OF_SERVICE",
  "PRIVACY_POLICY",
  "MARKETING",
  "ANALYTICS",
  "DATA_SHARING",
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number];

export const CONSENT_LABELS: Record<ConsentType, string> = {
  TERMS_OF_SERVICE: "Terms of service",
  PRIVACY_POLICY: "Privacy policy",
  MARKETING: "Marketing communication",
  ANALYTICS: "Product analytics",
  DATA_SHARING: "Data sharing with partners",
};

export const PRIVACY_REQUEST_STATUSES = [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

export const PRIVACY_REQUEST_TYPES = ["EXPORT", "ERASURE"] as const;

export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];
export type PrivacyRequestStatus =
  (typeof PRIVACY_REQUEST_STATUSES)[number];

export interface ConsentState {
  consentType: ConsentType;
  documentVersion: string;
  granted: boolean;
  createdAt: string;
}

export interface ConsentOverview {
  items: ConsentState[];
  historyCount: number;
}

export interface PrivacyRequestRow {
  id: string;
  reference: string;
  userId: string;
  requestType: PrivacyRequestType;
  status: PrivacyRequestStatus;
  reason: string;
  resolutionNote: string | null;
  processedBy: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyRequestPage {
  items: PrivacyRequestRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PrivacyRequestQuery {
  page?: number;
  pageSize?: number;
  status?: PrivacyRequestStatus;
  type?: PrivacyRequestType;
}

export const CURRENT_DOCUMENT_VERSION = "2026-11";

export const privacyQueryKeys = {
  all: ["privacy"] as const,
  consents: () => [...privacyQueryKeys.all, "consents"] as const,
  requests: (query: PrivacyRequestQuery) =>
    [...privacyQueryKeys.all, "requests", query] as const,
};

export async function getConsents(): Promise<ConsentOverview> {
  const { data } = await api.get<ConsentOverview>("/privacy/consents");
  return data;
}

export async function recordConsent(input: {
  consentType: ConsentType;
  documentVersion: string;
  granted: boolean;
}): Promise<ConsentState> {
  const { data } = await api.post<ConsentState>("/privacy/consents", input);
  return data;
}

export async function getPrivacyRequests(
  query: PrivacyRequestQuery,
): Promise<PrivacyRequestPage> {
  const { data } = await api.get<PrivacyRequestPage>("/privacy/requests", {
    params: query,
  });
  return data;
}

export async function requestErasure(reason: string): Promise<PrivacyRequestRow> {
  const { data } = await api.post<PrivacyRequestRow>(
    "/privacy/requests/erasure",
    { reason },
  );
  return data;
}

export async function downloadDataExport(): Promise<string> {
  const response = await api.post<Blob>("/privacy/requests/export", null, {
    responseType: "blob",
  });

  const disposition = String(
    response.headers["content-disposition"] ?? "",
  );
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName =
    match?.[1] ??
    `sentinelpay-data-export-${new Date().toISOString().slice(0, 10)}.json`;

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

export function useConsents() {
  const result = useQuery({
    queryKey: privacyQueryKeys.consents(),
    queryFn: getConsents,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    consents: result.data?.items ?? [],
    historyCount: result.data?.historyCount ?? 0,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useRecordConsent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: recordConsent,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: privacyQueryKeys.all });
    },
  });
}

export function usePrivacyRequests(query: PrivacyRequestQuery) {
  const result = useQuery({
    queryKey: privacyQueryKeys.requests(query),
    queryFn: () => getPrivacyRequests(query),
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

export function useRequestErasure() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: requestErasure,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: privacyQueryKeys.all });
    },
  });
}

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type ProviderKind = "BANK" | "EWALLET" | "CARD" | "AGGREGATOR";
export type ProviderEnvironment = "SANDBOX" | "PRODUCTION";
export type ProviderStatus =
  | "NOT_CONFIGURED"
  | "ACTIVE"
  | "DEGRADED"
  | "DISABLED";
export type ProviderIntegration =
  | "INTERNAL_LEDGER_SIMULATOR"
  | "NOT_IMPLEMENTED";
export type ProviderEventStatus =
  | "RECEIVED"
  | "PROCESSED"
  | "IGNORED"
  | "FAILED";

export interface PaymentProvider {
  id: string;
  code: string;
  name: string;
  kind: ProviderKind;
  environment: ProviderEnvironment;
  status: ProviderStatus;
  credentialReference: string | null;
  webhookPath: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  settlementCount: number;
  webhookEventCount: number;
  lastWebhookAt: string | null;
  credentialConfigured: boolean;
  verified: false;
  integration: ProviderIntegration;
  note: string;
}

export interface ProviderList {
  generatedAt: string;
  providers: PaymentProvider[];
}

export interface ProviderWebhookEvent {
  id: string;
  providerId: string;
  providerCode: string;
  providerEventId: string;
  eventType: string;
  signatureVerified: boolean;
  status: ProviderEventStatus;
  receivedAt: string;
  processedAt: string | null;
}

export interface ProviderEventQuery {
  page?: number;
  pageSize?: number;
  status?: ProviderEventStatus;
}

export interface CreateProviderInput {
  code: string;
  name: string;
  kind: ProviderKind;
  environment: ProviderEnvironment;
  credentialReference?: string;
  webhookPath?: string;
}

export interface UpdateProviderInput {
  name?: string;
  environment?: ProviderEnvironment;
  status?: ProviderStatus;
  credentialReference?: string;
  webhookPath?: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const integrationsQueryKeys = {
  all: ["admin", "integrations"] as const,
  list: () => [...integrationsQueryKeys.all, "providers"] as const,
  detail: (id: string) =>
    [...integrationsQueryKeys.all, "provider", id] as const,
  events: (id: string, query: ProviderEventQuery) =>
    [...integrationsQueryKeys.all, "events", id, query] as const,
};

export function useProviders() {
  return useQuery({
    queryKey: integrationsQueryKeys.list(),
    queryFn: async () => {
      const { data } = await api.get<ProviderList>(
        "/admin/integrations/providers",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useProvider(id: string | undefined) {
  return useQuery({
    queryKey: integrationsQueryKeys.detail(id ?? "missing"),
    queryFn: async () => {
      const { data } = await api.get<PaymentProvider>(
        `/admin/integrations/providers/${id as string}`,
      );

      return data;
    },
    enabled: Boolean(id),
    staleTime: 10_000,
    retry: 1,
  });
}

export function useProviderEvents(
  id: string | undefined,
  query: ProviderEventQuery,
) {
  const result = useQuery({
    queryKey: integrationsQueryKeys.events(id ?? "missing", query),
    queryFn: async () => {
      const { data } = await api.get<Paginated<ProviderWebhookEvent>>(
        `/admin/integrations/providers/${id as string}/events`,
        { params: query },
      );

      return data;
    },
    enabled: Boolean(id),
    staleTime: 5_000,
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

function useProviderMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: integrationsQueryKeys.all,
      });
    },
  });
}

export function useCreateProvider() {
  return useProviderMutation(async (input: CreateProviderInput) => {
    const { data } = await api.post<PaymentProvider>(
      "/admin/integrations/providers",
      input,
    );

    return data;
  });
}

export function useUpdateProvider() {
  return useProviderMutation(
    async ({ id, input }: { id: string; input: UpdateProviderInput }) => {
      const { data } = await api.patch<PaymentProvider>(
        `/admin/integrations/providers/${id}`,
        input,
      );

      return data;
    },
  );
}

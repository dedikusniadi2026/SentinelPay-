import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export interface OutboxSummary {
  pendingEvents: number;
  publishingEvents: number;
  publishedEvents: number;
  failedEvents: number;
  deadLetterEvents: number;
  pendingDeliveries: number;
  failedDeliveries: number;
  deliveredDeliveries: number;
  deadLetterDeliveries: number;
  activeEndpoints: number;
  oldestPendingAgeSeconds: number | null;
}

export interface DeliverySummary {
  delivered: number;
  failed: number;
  deadLetter: number;
  pending: number;
  last24Hours: number;
  deliveredLast24Hours: number;
  maxAttempts: number;
}

export interface JobsOverview {
  generatedAt: string;
  status: "ok" | "attention";
  outbox: OutboxSummary;
  deliveries: DeliverySummary;
  retryable: number;
  activity: {
    lastEventAt: string | null;
    lastDeliveryAt: string | null;
  };
  runner: {
    visible: false;
    note: string;
  };
}

export interface JobQueue {
  name: string;
  label: string;
  description: string;
  pending: number;
  active: number;
  completed: number;
  failed: number;
  deadLetter: number;
  retryable: number;
  oldestPendingAgeSeconds: number | null;
  retryScope: "event" | "delivery";
}

export interface JobQueues {
  generatedAt: string;
  queues: JobQueue[];
}

export const OUTBOX_STATUSES = [
  "PENDING",
  "PUBLISHING",
  "PUBLISHED",
  "FAILED",
  "DEAD_LETTER",
] as const;

export const DELIVERY_STATUSES = [
  "PENDING",
  "DELIVERING",
  "DELIVERED",
  "FAILED",
  "DEAD_LETTER",
] as const;

export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface OutboxJob {
  id: string;
  eventType: string;
  eventVersion: number;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  availableAt: string;
  lastError: string | null;
  publishedAt: string | null;
  replayCount: number;
  createdAt: string;
  retryable: boolean;
  retryScope: "event";
}

export interface DeliveryJob {
  id: string;
  endpointId: string;
  endpointLabel: string;
  outboxEventId: string;
  eventType: string;
  eventVersion: number;
  status: DeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  lastError: string | null;
  nextAttemptAt: string;
  deliveredAt: string | null;
  replayCount: number;
  createdAt: string;
  updatedAt: string;
  retryable: boolean;
  retryScope: "delivery";
}

export interface OutboxJobQuery {
  page?: number;
  pageSize?: number;
  status?: OutboxStatus;
  eventType?: string;
}

export interface DeliveryJobQuery {
  page?: number;
  pageSize?: number;
  status?: DeliveryStatus;
  endpointId?: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const jobsQueryKeys = {
  all: ["admin", "jobs"] as const,
  overview: () => [...jobsQueryKeys.all, "overview"] as const,
  queues: () => [...jobsQueryKeys.all, "queues"] as const,
  outbox: (query: OutboxJobQuery) =>
    [...jobsQueryKeys.all, "outbox", query] as const,
  deliveries: (query: DeliveryJobQuery) =>
    [...jobsQueryKeys.all, "deliveries", query] as const,
};

export function useJobsOverview() {
  return useQuery({
    queryKey: jobsQueryKeys.overview(),
    queryFn: async () => {
      const { data } = await api.get<JobsOverview>("/admin/jobs/overview");

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useJobQueues() {
  return useQuery({
    queryKey: jobsQueryKeys.queues(),
    queryFn: async () => {
      const { data } = await api.get<JobQueues>("/admin/jobs/queues");

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useOutboxJobs(query: OutboxJobQuery) {
  const result = useQuery({
    queryKey: jobsQueryKeys.outbox(query),
    queryFn: async () => {
      const { data } = await api.get<Paginated<OutboxJob>>(
        "/admin/jobs/outbox",
        { params: query },
      );

      return data;
    },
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

export function useDeliveryJobs(query: DeliveryJobQuery) {
  const result = useQuery({
    queryKey: jobsQueryKeys.deliveries(query),
    queryFn: async () => {
      const { data } = await api.get<Paginated<DeliveryJob>>(
        "/admin/jobs/deliveries",
        { params: query },
      );

      return data;
    },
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

function useJobRetryMutation(path: (id: string) => string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.post(path(id));

      return id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: jobsQueryKeys.all });
    },
  });
}

export function useRetryOutboxJob() {
  return useJobRetryMutation((id) => `/admin/jobs/outbox/${id}/retry`);
}

export function useRetryDeliveryJob() {
  return useJobRetryMutation((id) => `/admin/jobs/deliveries/${id}/retry`);
}

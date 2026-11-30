import { useQuery } from "@tanstack/react-query";

import { api } from "../../lib/api";

interface DependencySnapshot {
  status: "ok" | "error";
  latencyMs: number | null;
}

export interface PostgresSnapshot extends DependencySnapshot {
  version: string | null;
  databaseSizeBytes: string | null;
  activeConnections: number | null;
  appliedMigrations: number | null;
  pool: {
    total: number;
    idle: number;
    waiting: number;
  };
}

export interface RedisSnapshot extends DependencySnapshot {
  version: string | null;
  usedMemory: string | null;
  connectedClients: number | null;
  uptimeSeconds: number | null;
  keys: number | null;
}

export interface InfrastructureOverview {
  checkedAt: string;
  status: "ok" | "degraded";
  runtime: {
    node: string;
    uptimeSeconds: number;
    rssBytes: number;
    environment: string;
    version: string | null;
  };
  postgres: PostgresSnapshot;
  redis: RedisSnapshot;
  backgroundWork: {
    pending: number | null;
    failed: number | null;
    deadLetter: number | null;
    lastPublishedAt: string | null;
    oldestPendingAgeSeconds: number | null;
    runnerVisible: false;
    note: string;
  };
}

export interface ServiceHealthRow {
  name: string;
  kind: string;
  status: "ok" | "error" | "unknown";
  detail: string;
  checkedBy: string;
  note?: string;
}

export interface ServiceHealth {
  generatedAt: string;
  services: ServiceHealthRow[];
}

export interface TelemetryExporter {
  name: string;
  configured: boolean;
  connected: false;
  note: string;
}

export interface ObservabilitySnapshot {
  generatedAt: string;
  exporters: TelemetryExporter[];
}

export interface HttpMetricsSnapshot {
  startedAt: string;
  uptimeSeconds: number;
  requests: {
    total: number;
    inFlight: number;
    byStatusClass: Record<string, number>;
    byMethod: Record<string, number>;
    averageDurationMs: number;
  };
  process: {
    rssBytes: number;
    heapUsedBytes: number;
  };
}

export const infrastructureQueryKeys = {
  all: ["admin", "infrastructure"] as const,
  overview: () => [...infrastructureQueryKeys.all, "overview"] as const,
  services: () => [...infrastructureQueryKeys.all, "services"] as const,
  observability: () =>
    [...infrastructureQueryKeys.all, "observability"] as const,
  metrics: () => [...infrastructureQueryKeys.all, "metrics"] as const,
};

export function useInfrastructureOverview() {
  return useQuery({
    queryKey: infrastructureQueryKeys.overview(),
    queryFn: async () => {
      const { data } = await api.get<InfrastructureOverview>(
        "/admin/infrastructure/overview",
      );

      return data;
    },
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useInfrastructureServices() {
  return useQuery({
    queryKey: infrastructureQueryKeys.services(),
    queryFn: async () => {
      const { data } = await api.get<ServiceHealth>(
        "/admin/infrastructure/services",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useObservabilityExporters() {
  return useQuery({
    queryKey: infrastructureQueryKeys.observability(),
    queryFn: async () => {
      const { data } = await api.get<ObservabilitySnapshot>(
        "/admin/infrastructure/observability",
      );

      return data;
    },
    staleTime: 30_000,
    retry: 1,
  });
}

export function useInfrastructureMetrics() {
  return useQuery({
    queryKey: infrastructureQueryKeys.metrics(),
    queryFn: async () => {
      const { data } = await api.get<HttpMetricsSnapshot>(
        "/admin/infrastructure/metrics",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type SettingType =
  | "string"
  | "email"
  | "money"
  | "integer"
  | "boolean";

export type SettingCategory =
  | "GENERAL"
  | "SECURITY"
  | "SESSION"
  | "NOTIFICATIONS"
  | "OPERATIONS"
  | "INTEGRATIONS";

export type SettingApplication = "runtime" | "advisory";

export interface ConfigurationSetting {
  key: string;
  value: unknown;
  masked: boolean;
  category: SettingCategory;
  applied: SettingApplication;
  type: SettingType | null;
  description: string | null;
  editable: boolean;
  updatedAt: string;
  updatedByEmail: string | null;
}

export interface ConfigurationHistoryEntry {
  id: string;
  configKey: string;
  previousValue: unknown;
  newValue: unknown;
  createdAt: string;
  actorEmail: string | null;
}

export interface ConfigurationHistoryQuery {
  key?: string;
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const configurationQueryKeys = {
  all: ["admin", "configuration"] as const,
  catalog: () => [...configurationQueryKeys.all, "catalog"] as const,
  history: (query: ConfigurationHistoryQuery) =>
    [...configurationQueryKeys.all, "history", query] as const,
};

export function useConfigurationCatalog() {
  return useQuery({
    queryKey: configurationQueryKeys.catalog(),
    queryFn: async () => {
      const { data } = await api.get<ConfigurationSetting[]>(
        "/admin/configuration/catalog",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useConfigurationHistory(query: ConfigurationHistoryQuery) {
  const result = useQuery({
    queryKey: configurationQueryKeys.history(query),
    queryFn: async () => {
      const { data } = await api.get<
        Paginated<ConfigurationHistoryEntry>
      >("/admin/configuration/history", { params: query });

      return data;
    },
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

export function useUpdateConfiguration() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      key,
      value,
    }: {
      key: string;
      value: string | number | boolean;
    }) => {
      const { data } = await api.patch<ConfigurationSetting>(
        `/admin/configuration/${encodeURIComponent(key)}`,
        { value },
      );

      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: configurationQueryKeys.all,
      });
    },
  });
}

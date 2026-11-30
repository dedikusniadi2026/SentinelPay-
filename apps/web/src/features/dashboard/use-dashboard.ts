import { useQuery } from "@tanstack/react-query";
import { getApiHealth } from "./dashboard-api";

export const dashboardQueryKeys = {
  all: ["dashboard"] as const,
  apiHealth: () => [...dashboardQueryKeys.all, "api-health"] as const,
};

export function useDashboard() {
  const apiHealthQuery = useQuery({
    queryKey: dashboardQueryKeys.apiHealth(),
    queryFn: getApiHealth,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
  });

  return {
    apiStatus: apiHealthQuery.data?.status ?? "unknown",
    isCheckingApi: apiHealthQuery.isPending,
    isApiError: apiHealthQuery.isError,
    refreshApiStatus: apiHealthQuery.refetch,
  };
}
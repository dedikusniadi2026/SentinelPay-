import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type RuleScope = "GLOBAL" | "CURRENCY" | "TYPE";
export type RuleCurrency = "IDR" | "USD";
export type RuleTransactionType = "TRANSFER" | "DEPOSIT" | "WITHDRAWAL";

export interface TransactionRule {
  id: string;
  name: string;
  description: string | null;
  scope: RuleScope;
  currency: RuleCurrency | null;
  transactionType: RuleTransactionType | null;
  minAmount: string | null;
  maxAmount: string | null;
  dailyLimit: string | null;
  monthlyLimit: string | null;
  perUserDailyLimit: string | null;
  active: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  priority: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RuleHistoryEntry {
  id: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  actorEmail: string | null;
}

export interface RuleSummary {
  generatedAt: string;
  enforcement: "SERVER_SIDE";
  note: string;
  total: number;
  active: number;
  scheduled: number;
  expired: number;
}

export interface RuleDetail {
  rule: TransactionRule;
  history: RuleHistoryEntry[];
}

export interface RuleQuery {
  q?: string;
  scope?: RuleScope;
  currency?: RuleCurrency;
  transactionType?: RuleTransactionType;
  active?: boolean;
  page?: number;
  pageSize?: number;
}

export interface RuleInput {
  name: string;
  description?: string | null;
  scope: RuleScope;
  currency?: RuleCurrency;
  transactionType?: RuleTransactionType;
  minAmount?: string;
  maxAmount?: string;
  dailyLimit?: string;
  monthlyLimit?: string;
  perUserDailyLimit?: string;
  active?: boolean;
  effectiveFrom?: string;
  effectiveTo?: string;
  priority?: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const rulesQueryKeys = {
  all: ["admin", "rules"] as const,
  summary: () => [...rulesQueryKeys.all, "summary"] as const,
  list: (query: RuleQuery) =>
    [...rulesQueryKeys.all, "list", query] as const,
  detail: (id: string) =>
    [...rulesQueryKeys.all, "detail", id] as const,
};

export function useRuleSummary() {
  return useQuery({
    queryKey: rulesQueryKeys.summary(),
    queryFn: async () => {
      const { data } = await api.get<RuleSummary>(
        "/admin/transaction-rules/summary",
      );

      return data;
    },
    staleTime: 10_000,
    retry: 1,
  });
}

export function useRules(query: RuleQuery) {
  const result = useQuery({
    queryKey: rulesQueryKeys.list(query),
    queryFn: async () => {
      const { data } = await api.get<Paginated<TransactionRule>>(
        "/admin/transaction-rules",
        { params: query },
      );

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

export function useRuleDetail(id: string | undefined) {
  return useQuery({
    queryKey: rulesQueryKeys.detail(id ?? "missing"),
    queryFn: async () => {
      const { data } = await api.get<RuleDetail>(
        `/admin/transaction-rules/${id as string}`,
      );

      return data;
    },
    enabled: Boolean(id),
    staleTime: 5_000,
    retry: 1,
  });
}

function useRuleMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rulesQueryKeys.all });
    },
  });
}

export function useCreateRule() {
  return useRuleMutation(async (input: RuleInput) => {
    const { data } = await api.post<TransactionRule>(
      "/admin/transaction-rules",
      input,
    );

    return data;
  });
}

export function useUpdateRule() {
  return useRuleMutation(
    async ({ id, input }: { id: string; input: RuleInput }) => {
      const { data } = await api.patch<TransactionRule>(
        `/admin/transaction-rules/${id}`,
        input,
      );

      return data;
    },
  );
}

export function useSetRuleActive() {
  return useRuleMutation(
    async ({ id, active }: { id: string; active: boolean }) => {
      const { data } = await api.patch<TransactionRule>(
        `/admin/transaction-rules/${id}/active`,
        { active },
      );

      return data;
    },
  );
}

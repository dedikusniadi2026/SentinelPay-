import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";
import type { ReviewStatus, TransactionQuery, Transfer } from "../../types/transfer";
import type { UserRole, UserStatus } from "../../types/auth";
import type { WalletStatus } from "../../types/wallet";

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalWallets: number;
  frozenWallets: number;
  totalTransfers: number;
  transfersLast24h: number;
  totalTransactions: number;
  transactionsLast24h: number;
  flaggedTransactions: number;
  securityEventsLast24h: number;
  volume24hIdr: string;
  volume24hUsd: string;
}

export interface AdminUserRow {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  walletCount: number;
  transactionCount: number;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWalletRow {
  id: string;
  name: string;
  currency: "IDR" | "USD";
  balance: string;
  status: WalletStatus;
  frozenAt: string | null;
  frozenBy: string | null;
  createdAt: string;
  userId: string;
  userEmail: string;
}

export interface AdminTransaction extends Transfer {
  userId: string;
  userEmail: string;
  reviewNote: string | null;
}

export interface AdminUserDetail {
  user: AdminUserRecord;
  wallets: Omit<AdminWalletRow, "userEmail" | "userId">[];
  transactions: AdminTransaction[];
  activeSessions: number;
}

export interface AuditLogRow {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface SecurityEventRow {
  id: string;
  userId: string | null;
  identifier: string | null;
  eventType: string;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ReconciliationReport {
  journals: number;
  unbalancedJournals: number;
  walletMismatches: number;
  totalDebits: string;
  totalCredits: string;
  balanced: boolean;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AdminUserQuery {
  q?: string;
  role?: UserRole;
  status?: UserStatus;
  page?: number;
  pageSize?: number;
}

export interface AdminWalletQuery {
  q?: string;
  status?: WalletStatus;
  currency?: "IDR" | "USD";
  page?: number;
  pageSize?: number;
}

export interface AdminTransactionQuery extends TransactionQuery {
  userId?: string;
  reviewStatus?: ReviewStatus;
}

export interface AuditQuery {
  page?: number;
  pageSize?: number;
  action?: string;
  actorUserId?: string;
}

export interface SecurityEventQuery {
  page?: number;
  pageSize?: number;
  eventType?: string;
  userId?: string;
}

export interface AdminRoleCatalogEntry {
  role: UserRole;
  level: number;
  staff: boolean;
  permissions: string[];
  memberCount: number;
}

export interface AdminRoleCatalog {
  permissions: string[];
  roles: AdminRoleCatalogEntry[];
}

export interface FraudFlaggedTransaction {
  id: string;
  reference: string;
  type: string;
  status: string;
  amount: string;
  currency: "IDR" | "USD";
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  userEmail: string;
}

export interface FraudRiskEvent {
  id: string;
  eventType: string;
  identifier: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface FraudSummary {
  generatedAt: string;
  reviewCounts: {
    flagged: number;
    unreviewed: number;
    cleared: number;
  };
  riskCounts: {
    riskEvents24h: number;
    failedSignIns24h: number;
    blockedSignIns24h: number;
  };
  riskEvents: FraudRiskEvent[];
  flaggedTransactions: FraudFlaggedTransaction[];
}

export const adminQueryKeys = {
  all: ["admin"] as const,
  stats: () => [...adminQueryKeys.all, "stats"] as const,
  users: (query: AdminUserQuery) =>
    [...adminQueryKeys.all, "users", query] as const,
  user: (userId: string) =>
    [...adminQueryKeys.all, "user", userId] as const,
  wallets: (query: AdminWalletQuery) =>
    [...adminQueryKeys.all, "wallets", query] as const,
  transactions: (query: AdminTransactionQuery) =>
    [...adminQueryKeys.all, "transactions", query] as const,
  transaction: (transactionId: string) =>
    [...adminQueryKeys.all, "transaction", transactionId] as const,
  audit: (query: AuditQuery) =>
    [...adminQueryKeys.all, "audit", query] as const,
  security: (query: SecurityEventQuery) =>
    [...adminQueryKeys.all, "security", query] as const,
  reconciliation: () =>
    [...adminQueryKeys.all, "reconciliation"] as const,
  roles: () => [...adminQueryKeys.all, "roles"] as const,
  fraud: () => [...adminQueryKeys.all, "fraud"] as const,
};

export async function getAdminStats(): Promise<AdminStats> {
  const { data } = await api.get<AdminStats>("/admin/stats");
  return data;
}

export async function getAdminUsersPage(
  query: AdminUserQuery,
): Promise<Paginated<AdminUserRow>> {
  const { data } = await api.get<Paginated<AdminUserRow>>(
    "/admin/users/page",
    { params: query },
  );

  return data;
}

export async function getAdminUser(
  userId: string,
): Promise<AdminUserDetail> {
  const { data } = await api.get<AdminUserDetail>(
    `/admin/users/${userId}`,
  );

  return data;
}

export async function updateUserStatus(
  userId: string,
  status: UserStatus,
  reason?: string,
): Promise<AdminUserRecord> {
  const { data } = await api.patch<AdminUserRecord>(
    `/admin/users/${userId}/status`,
    { status, reason },
  );

  return data;
}

export async function updateUserRole(
  userId: string,
  role: UserRole,
): Promise<AdminUserRecord> {
  const { data } = await api.patch<AdminUserRecord>(
    `/admin/users/${userId}/role`,
    { role },
  );

  return data;
}

export async function getAdminWalletsPage(
  query: AdminWalletQuery,
): Promise<Paginated<AdminWalletRow>> {
  const { data } = await api.get<Paginated<AdminWalletRow>>(
    "/admin/wallets",
    { params: query },
  );

  return data;
}

export async function updateWalletStatus(
  walletId: string,
  status: WalletStatus,
  reason?: string,
): Promise<AdminWalletRow> {
  const { data } = await api.patch<AdminWalletRow>(
    `/admin/wallets/${walletId}/status`,
    { status, reason },
  );

  return data;
}

export async function getAdminTransactionsPage(
  query: AdminTransactionQuery,
): Promise<Paginated<AdminTransaction>> {
  const { data } = await api.get<Paginated<AdminTransaction>>(
    "/admin/transactions",
    { params: query },
  );

  return data;
}

export async function getAdminTransaction(
  transactionId: string,
): Promise<AdminTransaction> {
  const { data } = await api.get<AdminTransaction>(
    `/admin/transactions/${transactionId}`,
  );

  return data;
}

export async function reviewTransaction(
  transactionId: string,
  reviewStatus: Exclude<ReviewStatus, "UNREVIEWED">,
  note?: string,
): Promise<AdminTransaction> {
  const { data } = await api.patch<AdminTransaction>(
    `/admin/transactions/${transactionId}/review`,
    { reviewStatus, note },
  );

  return data;
}

export async function reverseTransaction(
  transactionId: string,
): Promise<AdminTransaction> {
  const { data } = await api.post<AdminTransaction>(
    `/admin/transactions/${transactionId}/reverse`,
  );

  return data;
}

export async function getAuditLogs(
  query: AuditQuery,
): Promise<Paginated<AuditLogRow>> {
  const { data } = await api.get<Paginated<AuditLogRow>>(
    "/admin/audit-logs",
    { params: query },
  );

  return data;
}

export async function getSecurityEvents(
  query: SecurityEventQuery,
): Promise<Paginated<SecurityEventRow>> {
  const { data } = await api.get<Paginated<SecurityEventRow>>(
    "/admin/security-events",
    { params: query },
  );

  return data;
}

export async function getReconciliation(): Promise<ReconciliationReport> {
  const { data } = await api.get<ReconciliationReport>(
    "/admin/reconciliation",
  );

  return data;
}

export async function getAdminRoleCatalog(): Promise<AdminRoleCatalog> {
  const { data } = await api.get<AdminRoleCatalog>("/admin/roles");
  return data;
}

export async function getFraudSummary(): Promise<FraudSummary> {
  const { data } = await api.get<FraudSummary>("/admin/fraud/summary");
  return data;
}

function useAdminQuery<T>(
  queryKey: readonly unknown[],
  queryFn: () => Promise<T>,
  enabled = true,
) {
  const result = useQuery({
    queryKey,
    queryFn,
    enabled,
    staleTime: 10_000,
    retry: 1,
  });

  return {
    data: result.data,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

function useAdminPaginatedQuery<T, Q>(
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

export function useAdminStats() {
  return useAdminQuery(adminQueryKeys.stats(), getAdminStats);
}

export function useAdminUsers(query: AdminUserQuery) {
  return useAdminPaginatedQuery(
    adminQueryKeys.users(query),
    query,
    getAdminUsersPage,
  );
}

export function useAdminUser(userId: string | undefined) {
  const result = useQuery({
    queryKey: adminQueryKeys.user(userId ?? "missing"),
    queryFn: () => getAdminUser(userId as string),
    enabled: Boolean(userId),
    staleTime: 10_000,
    retry: 1,
  });

  return {
    detail: result.data,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useAdminWallets(query: AdminWalletQuery) {
  return useAdminPaginatedQuery(
    adminQueryKeys.wallets(query),
    query,
    getAdminWalletsPage,
  );
}

export function useAdminTransactions(
  query: AdminTransactionQuery,
  enabled = true,
) {
  return useAdminPaginatedQuery(
    adminQueryKeys.transactions(query),
    query,
    getAdminTransactionsPage,
    enabled,
  );
}

export function useAdminTransaction(transactionId: string | undefined) {
  const result = useQuery({
    queryKey: adminQueryKeys.transaction(transactionId ?? "missing"),
    queryFn: () => getAdminTransaction(transactionId as string),
    enabled: Boolean(transactionId),
    staleTime: 10_000,
    retry: 1,
  });

  return {
    transaction: result.data,
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useAuditLogs(query: AuditQuery, enabled = true) {
  return useAdminPaginatedQuery(
    adminQueryKeys.audit(query),
    query,
    getAuditLogs,
    enabled,
  );
}

export function useSecurityEvents(
  query: SecurityEventQuery,
  enabled = true,
) {
  return useAdminPaginatedQuery(
    adminQueryKeys.security(query),
    query,
    getSecurityEvents,
    enabled,
  );
}

export function useReconciliation(enabled = true) {
  return useAdminQuery(
    adminQueryKeys.reconciliation(),
    getReconciliation,
    enabled,
  );
}

export function useAdminRoleCatalog(enabled = true) {
  return useAdminQuery(
    adminQueryKeys.roles(),
    getAdminRoleCatalog,
    enabled,
  );
}

export function useFraudSummary(enabled = true) {
  return useAdminQuery(
    adminQueryKeys.fraud(),
    getFraudSummary,
    enabled,
  );
}

function useAdminMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: adminQueryKeys.all,
      });
    },
  });
}

export function useUpdateUserStatus() {
  return useAdminMutation(
    ({
      userId,
      status,
      reason,
    }: {
      userId: string;
      status: UserStatus;
      reason?: string;
    }) => updateUserStatus(userId, status, reason),
  );
}

export function useUpdateUserRole() {
  return useAdminMutation(
    ({ userId, role }: { userId: string; role: UserRole }) =>
      updateUserRole(userId, role),
  );
}

export function useUpdateWalletStatus() {
  return useAdminMutation(
    ({
      walletId,
      status,
      reason,
    }: {
      walletId: string;
      status: WalletStatus;
      reason?: string;
    }) => updateWalletStatus(walletId, status, reason),
  );
}

export function useReviewTransaction() {
  return useAdminMutation(
    ({
      transactionId,
      reviewStatus,
      note,
    }: {
      transactionId: string;
      reviewStatus: Exclude<ReviewStatus, "UNREVIEWED">;
      note?: string;
    }) => reviewTransaction(transactionId, reviewStatus, note),
  );
}

export function useReverseTransaction() {
  return useAdminMutation((transactionId: string) =>
    reverseTransaction(transactionId),
  );
}

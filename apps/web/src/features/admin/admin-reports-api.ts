import { useQuery } from "@tanstack/react-query";

import { api } from "../../lib/api";

export type ReportKind =
  | "financial"
  | "transactions"
  | "customers"
  | "wallets"
  | "transfers"
  | "refunds"
  | "settlements";

export type ExportableReportKind = ReportKind;

export interface ReportRangeParams {
  from: string;
  to: string;
  timeZone?: string;
}

export interface ReportRange {
  from: string;
  to: string;
  timeZone?: string;
}

export interface FinancialCurrencyRow {
  currency: "IDR" | "USD";
  completedCount: number;
  failedCount: number;
  pendingCount: number;
  reversedCount: number;
  volume: string;
  fees: string;
  deposits: string;
  withdrawals: string;
  transfers: string;
  reversals: string;
  successRate: number | null;
}

export interface FinancialReport {
  range: ReportRange;
  currencies: FinancialCurrencyRow[];
  transactionCount: number;
  completedCount: number;
  failedCount: number;
  pendingCount: number;
  reversedCount: number;
}

export interface TransactionReportRow {
  type: string;
  status: string;
  currency: "IDR" | "USD";
  count: number;
  volume: string;
  fees: string;
}

export interface TransactionReport {
  range: ReportRange;
  rows: TransactionReportRow[];
}

export interface CustomerReport {
  range: ReportRange;
  summary: {
    total: number;
    newInRange: number;
    verified: number;
    active: number;
    suspended: number;
    closed: number;
  };
  roles: { role: string; count: number }[];
}

export interface WalletReportCurrencyRow {
  currency: "IDR" | "USD";
  total: number;
  active: number;
  frozen: number;
  closed: number;
  balance: string;
  createdInRange: number;
}

export interface WalletReport {
  range: ReportRange;
  currencies: WalletReportCurrencyRow[];
}

export interface TransferReportCurrencyRow {
  currency: "IDR" | "USD";
  completed: number;
  failed: number;
  pending: number;
  reversed: number;
  volume: string;
  fees: string;
  averageTicket: string | null;
  successRate: number | null;
}

export interface TransferReport {
  range: ReportRange;
  currencies: TransferReportCurrencyRow[];
}

export interface RefundReportRow {
  currency: "IDR" | "USD";
  status: string;
  count: number;
  amount: string;
}

export interface RefundReport {
  range: ReportRange;
  rows: RefundReportRow[];
  processedByCurrency: {
    currency: "IDR" | "USD";
    count: number;
    amount: string;
  }[];
}

export interface SettlementReportRow {
  currency: "IDR" | "USD";
  status: string;
  count: number;
  totalAmount: string;
  feeTotal: string;
}

export interface SettlementReport {
  range: ReportRange;
  rows: SettlementReportRow[];
  openExceptions: number;
  totalItems: number;
  matchedItems: number;
  environment: "SANDBOX" | "PRODUCTION";
}

export interface OverviewCurrencyRow {
  currency: "IDR" | "USD";
  transactionCount: number;
  completedTransactions: number;
  volume: string;
  fees: string;
  deposits: string;
  withdrawals: string;
  transfers: string;
  walletBalance: string;
  refundedAmount: string;
  settledAmount: string;
}

export interface OverviewSeriesRow {
  day: string;
  currency: "IDR" | "USD";
  count: number;
  volume: string;
  fees: string;
}

export interface OverviewReport {
  range: ReportRange;
  currencies: OverviewCurrencyRow[];
  series: OverviewSeriesRow[];
  generatedAt: string;
}

export interface SystemHealthReport {
  status: "ok" | "degraded";
  checkedAt: string;
  runtime: {
    node: string;
    uptimeSeconds: number;
    rssBytes: number;
    environment: string;
    version: string | null;
  };
  postgres: {
    status: "ok" | "error";
    latencyMs: number | null;
    version: string | null;
    databaseSizeBytes: string | null;
    activeConnections: number | null;
    appliedMigrations: number | null;
  };
  redis: {
    status: "ok" | "error";
    latencyMs: number | null;
    version: string | null;
    usedMemory: string | null;
    connectedClients: number | null;
    uptimeSeconds: number | null;
    keys: number | null;
  };
  backgroundJobs: {
    configured: boolean;
    note: string;
  };
}

export function rangeForDays(
  days: number,
  timeZone?: string,
): ReportRangeParams {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);

  return { from: from.toISOString(), to: to.toISOString(), timeZone };
}

async function getReport<T>(
  path: string,
  range: ReportRangeParams,
): Promise<T> {
  const { data } = await api.get<T>(path, { params: range });

  return data;
}

function useReport<T>(
  kind: string,
  range: ReportRangeParams,
  path: string,
) {
  return useQuery({
    queryKey: [
      "admin",
      "reports",
      kind,
      range.from,
      range.to,
      range.timeZone ?? "UTC",
    ],
    queryFn: () => getReport<T>(path, range),
    staleTime: 30_000,
    retry: 1,
  });
}

export function useFinancialReport(range: ReportRangeParams) {
  return useReport<FinancialReport>(
    "financial",
    range,
    "/admin/reports/financial",
  );
}

export function useTransactionReport(range: ReportRangeParams) {
  return useReport<TransactionReport>(
    "transactions",
    range,
    "/admin/reports/transactions",
  );
}

export function useCustomerReport(range: ReportRangeParams) {
  return useReport<CustomerReport>(
    "customers",
    range,
    "/admin/reports/customers",
  );
}

export function useWalletReport(range: ReportRangeParams) {
  return useReport<WalletReport>(
    "wallets",
    range,
    "/admin/reports/wallets",
  );
}

export function useTransferReport(range: ReportRangeParams) {
  return useReport<TransferReport>(
    "transfers",
    range,
    "/admin/reports/transfers",
  );
}

export function useRefundReport(range: ReportRangeParams) {
  return useReport<RefundReport>(
    "refunds",
    range,
    "/admin/reports/refunds",
  );
}

export function useSettlementReport(range: ReportRangeParams) {
  return useReport<SettlementReport>(
    "settlements",
    range,
    "/admin/reports/settlements",
  );
}

export function useOverviewReport(range: ReportRangeParams) {
  return useReport<OverviewReport>(
    "overview",
    range,
    "/admin/reports/overview",
  );
}

export function useSystemHealth() {
  return useQuery({
    queryKey: ["admin", "system-health"],
    queryFn: async () => {
      const { data } = await api.get<SystemHealthReport>(
        "/admin/system/health",
      );

      return data;
    },
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: 1,
  });
}

export async function downloadAdminReport(
  kind: ReportKind,
  range: ReportRangeParams,
): Promise<{ blob: Blob; fileName: string }> {
  const response = await api.get<Blob>("/admin/reports/export", {
    params: {
      report: kind,
      from: range.from,
      to: range.to,
      timeZone: range.timeZone,
    },
    responseType: "blob",
  });

  const disposition = response.headers["content-disposition"] as
    | string
    | undefined;
  const match = disposition?.match(/filename="?([^";]+)"?/);

  return {
    blob: response.data,
    fileName: match?.[1] ?? `sentinelpay-${kind}.csv`,
  };
}
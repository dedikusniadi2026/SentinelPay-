export type ReportCurrency = "IDR" | "USD";

export interface ReportRange {
  from: string;
  to: string;
  timeZone?: string;
}

export interface FinancialCurrencyRow {
  currency: ReportCurrency;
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
  currency: ReportCurrency;
  count: number;
  volume: string;
  fees: string;
}

export interface TransactionReport {
  range: ReportRange;
  rows: TransactionReportRow[];
}

export interface CustomerSummary {
  total: number;
  newInRange: number;
  verified: number;
  active: number;
  suspended: number;
  closed: number;
}

export interface RoleCountRow {
  role: string;
  count: number;
}

export interface CustomerReport {
  range: ReportRange;
  summary: CustomerSummary;
  roles: RoleCountRow[];
}

export interface WalletReportCurrencyRow {
  currency: ReportCurrency;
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
  currency: ReportCurrency;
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
  currency: ReportCurrency;
  status: string;
  count: number;
  amount: string;
}

export interface RefundReport {
  range: ReportRange;
  rows: RefundReportRow[];
  processedByCurrency: {
    currency: ReportCurrency;
    count: number;
    amount: string;
  }[];
}

export interface SettlementReportRow {
  currency: ReportCurrency;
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
  currency: ReportCurrency;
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
  currency: ReportCurrency;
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

export interface DependencyHealth {
  status: "ok" | "error";
  latencyMs: number | null;
}

export interface PostgresHealth extends DependencyHealth {
  version: string | null;
  databaseSizeBytes: string | null;
  activeConnections: number | null;
  appliedMigrations: number | null;
}

export interface RedisHealth extends DependencyHealth {
  version: string | null;
  usedMemory: string | null;
  connectedClients: number | null;
  uptimeSeconds: number | null;
  keys: number | null;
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
  postgres: PostgresHealth;
  redis: RedisHealth;
  backgroundJobs: {
    configured: boolean;
    note: string;
  };
}
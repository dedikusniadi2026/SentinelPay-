import type { CsvCell } from "../common/csv/csv.js";
import { toCsv } from "../common/csv/csv.js";
import type { ReportKind } from "./dto/reports.dto.js";
import type {
  CustomerReport,
  FinancialReport,
  RefundReport,
  ReportRange,
  SettlementReport,
  TransactionReport,
  TransferReport,
  WalletReport,
} from "./reports.types.js";

export function financialCsv(report: FinancialReport): string {
  return toCsv(
    [
      "Currency",
      "Completed",
      "Failed",
      "Pending",
      "Reversed",
      "Success rate %",
      "Volume",
      "Fees",
      "Deposits",
      "Withdrawals",
      "Transfers",
      "Reversals",
    ],
    report.currencies.map((row) => [
      row.currency,
      row.completedCount,
      row.failedCount,
      row.pendingCount,
      row.reversedCount,
      row.successRate ?? "",
      row.volume,
      row.fees,
      row.deposits,
      row.withdrawals,
      row.transfers,
      row.reversals,
    ]),
  );
}

export function transactionsCsv(report: TransactionReport): string {
  return toCsv(
    ["Type", "Status", "Currency", "Count", "Volume", "Fees"],
    report.rows.map((row) => [
      row.type,
      row.status,
      row.currency,
      row.count,
      row.volume,
      row.fees,
    ]),
  );
}

export function customersCsv(report: CustomerReport): string {
  const rows: CsvCell[][] = [
    ["Customers", "Total", report.summary.total],
    ["Customers", "New in range", report.summary.newInRange],
    ["Customers", "Email verified", report.summary.verified],
    ["Customers", "Active", report.summary.active],
    ["Customers", "Suspended", report.summary.suspended],
    ["Customers", "Closed", report.summary.closed],
    ...report.roles.map((row) => ["Users by role", row.role, row.count]),
  ];

  return toCsv(["Section", "Key", "Value"], rows);
}

export function walletsCsv(report: WalletReport): string {
  return toCsv(
    [
      "Currency",
      "Wallets",
      "Active",
      "Frozen",
      "Closed",
      "Balance",
      "Created in range",
    ],
    report.currencies.map((row) => [
      row.currency,
      row.total,
      row.active,
      row.frozen,
      row.closed,
      row.balance,
      row.createdInRange,
    ]),
  );
}

export function transfersCsv(report: TransferReport): string {
  return toCsv(
    [
      "Currency",
      "Completed",
      "Failed",
      "Pending",
      "Reversed",
      "Volume",
      "Fees",
      "Average ticket",
      "Success rate %",
    ],
    report.currencies.map((row) => [
      row.currency,
      row.completed,
      row.failed,
      row.pending,
      row.reversed,
      row.volume,
      row.fees,
      row.averageTicket ?? "",
      row.successRate ?? "",
    ]),
  );
}

export function refundsCsv(report: RefundReport): string {
  return toCsv(
    ["Currency", "Status", "Count", "Amount"],
    report.rows.map((row) => [
      row.currency,
      row.status,
      row.count,
      row.amount,
    ]),
  );
}

export function settlementsCsv(report: SettlementReport): string {
  const rows: CsvCell[][] = report.rows.map((row) => [
    row.currency,
    row.status,
    row.count,
    row.totalAmount,
    row.feeTotal,
  ]);

  rows.push(
    ["ALL", "Open exceptions", report.openExceptions, "", ""],
    ["ALL", "Settlement items", report.totalItems, "", ""],
    ["ALL", "Matched items", report.matchedItems, "", ""],
    ["ALL", "Environment", report.environment, "", ""],
  );

  return toCsv(
    ["Currency", "Status", "Count", "Total amount", "Fee total"],
    rows,
  );
}

export function reportFileName(
  kind: ReportKind,
  range: ReportRange,
): string {
  const day = (iso: string) => iso.slice(0, 10);

  return `sentinelpay-${kind}_${day(range.from)}_${day(range.to)}.csv`;
}
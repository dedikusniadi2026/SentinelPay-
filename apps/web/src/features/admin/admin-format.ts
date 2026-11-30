import type { ReviewStatus, TransactionStatus, TransactionType } from "../../types/transfer";
import type { UserRole, UserStatus } from "../../types/auth";
import type { WalletStatus } from "../../types/wallet";

export type BadgeTone = "positive" | "negative" | "neutral";

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatAdminDate(value: string | null): string {
  if (!value) {
    return "—";
  }

  return dateFormatter.format(new Date(value));
}

export const userStatusTone: Record<UserStatus, BadgeTone> = {
  ACTIVE: "positive",
  SUSPENDED: "neutral",
  CLOSED: "negative",
};

export const roleTone: Record<UserRole, BadgeTone> = {
  CUSTOMER: "neutral",
  ADMIN: "positive",
  SUPER_ADMIN: "positive",
  SECURITY_ADMIN: "positive",
  SUPPORT: "positive",
  SUPPORT_AGENT: "positive",
  SUPPORT_MANAGER: "positive",
  FINANCE: "positive",
  FINANCE_OFFICER: "positive",
  FINANCE_MANAGER: "positive",
  TREASURY: "positive",
  OPERATIONS: "positive",
  OPERATIONS_MANAGER: "positive",
  COMPLIANCE: "positive",
  COMPLIANCE_MANAGER: "positive",
  FRAUD_ANALYST: "positive",
  RISK_ANALYST: "positive",
  RISK_MANAGER: "positive",
  AUDITOR: "positive",
  SYSTEM_ADMIN: "positive",
  DEVELOPER: "positive",
};

export const walletStatusTone: Record<WalletStatus, BadgeTone> = {
  ACTIVE: "positive",
  FROZEN: "neutral",
  CLOSED: "negative",
};

export const transactionStatusTone: Record<TransactionStatus, BadgeTone> = {
  COMPLETED: "positive",
  PENDING: "neutral",
  FAILED: "negative",
  REVERSED: "neutral",
};

export const reviewStatusTone: Record<ReviewStatus, BadgeTone> = {
  UNREVIEWED: "neutral",
  CLEARED: "positive",
  FLAGGED: "negative",
};

export const transactionTypeLabels: Record<TransactionType, string> = {
  TRANSFER: "Transfer",
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  REVERSAL: "Reversal",
};

export function formatMetadata(
  metadata: Record<string, unknown> | null,
): string {
  if (!metadata || Object.keys(metadata).length === 0) {
    return "—";
  }

  return JSON.stringify(metadata);
}

export function formatBytes(value: string | number | null): string {
  if (value === null) return "—";

  const bytes = typeof value === "string" ? Number(value) : value;

  if (!Number.isFinite(bytes) || bytes < 0) return "—";

  if (bytes < 1024) return `${Math.round(bytes)} B`;

  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let unit = 0;

  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }

  return `${size.toFixed(1)} ${units[unit]}`;
}

export function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";

  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m`;
}

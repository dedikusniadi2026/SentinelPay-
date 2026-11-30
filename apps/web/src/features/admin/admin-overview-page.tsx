import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  LifeBuoy,
  RefreshCw,
  RotateCcw,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import {
  useAdminStats,
  useAdminTransactions,
  useAuditLogs,
  useReconciliation,
  useSecurityEvents,
  type SecurityEventRow,
} from "./admin-api";
import { formatMoney } from "../../lib/money";
import { displayNameFromEmail } from "../../lib/display-name";
import { can } from "../../lib/permissions";
import type { Permission, UserRole } from "../../types/auth";
import { useAuth } from "../auth/auth-context";

interface Shortcut {
  key: string;
  label: string;
  hint: string;
  path: string;
  permission: Permission;
  icon: LucideIcon;
}

const SHORTCUTS: Shortcut[] = [
  {
    key: "users",
    label: "User management",
    hint: "Accounts, roles and account status",
    path: "/admin/users",
    permission: "customers:read",
    icon: Users,
  },
  {
    key: "roles",
    label: "Roles & permissions",
    hint: "Access matrix and staff assignments",
    path: "/admin/roles",
    permission: "roles:read",
    icon: KeyRound,
  },
  {
    key: "audit",
    label: "Audit logs",
    hint: "Actor-level record of every action",
    path: "/admin/audit",
    permission: "audit:read",
    icon: ClipboardList,
  },
  {
    key: "transactions",
    label: "Transfer monitoring",
    hint: "Review and investigate movements",
    path: "/admin/transactions",
    permission: "transactions:read",
    icon: ArrowLeftRight,
  },
  {
    key: "support",
    label: "Support desk",
    hint: "Customer conversations and cases",
    path: "/admin/support",
    permission: "support:read",
    icon: LifeBuoy,
  },
  {
    key: "kyc",
    label: "Identity review",
    hint: "Verification queue and decisions",
    path: "/admin/kyc",
    permission: "kyc:read",
    icon: BadgeCheck,
  },
  {
    key: "fraud",
    label: "Fraud & risk",
    hint: "Alerts, scoring and investigations",
    path: "/admin/fraud",
    permission: "fraud:read",
    icon: ShieldAlert,
  },
  {
    key: "compliance",
    label: "Compliance cases",
    hint: "AML reviews and escalations",
    path: "/admin/compliance",
    permission: "compliance:read",
    icon: ShieldCheck,
  },
  {
    key: "refunds",
    label: "Refund approvals",
    hint: "Requests awaiting finance action",
    path: "/admin/refunds",
    permission: "refunds:read",
    icon: RotateCcw,
  },
  {
    key: "reconciliation",
    label: "Reconciliation",
    hint: "Ledger balance and integrity checks",
    path: "/admin/reconciliation",
    permission: "reports:read",
    icon: Scale,
  },
  {
    key: "security",
    label: "Security events",
    hint: "Authentication and session activity",
    path: "/admin/security",
    permission: "security:read",
    icon: Activity,
  },
  {
    key: "system",
    label: "System configuration",
    hint: "Platform settings and controls",
    path: "/admin/system",
    permission: "system:read",
    icon: Server,
  },
];

const ROLE_SHORTCUT_ORDER: Partial<Record<UserRole, string[]>> = {
  SUPPORT: ["support", "users", "kyc", "transactions"],
  SUPPORT_AGENT: ["support", "users", "kyc", "transactions"],
  SUPPORT_MANAGER: ["support", "users", "kyc", "audit"],
  FINANCE: ["reconciliation", "refunds", "transactions", "kyc"],
  FINANCE_OFFICER: ["reconciliation", "refunds", "transactions", "kyc"],
  FINANCE_MANAGER: ["reconciliation", "refunds", "transactions", "audit"],
  TREASURY: ["reconciliation", "transactions", "refunds", "users"],
  FRAUD_ANALYST: ["fraud", "security", "compliance", "kyc"],
  RISK_ANALYST: ["fraud", "security", "compliance", "kyc"],
  RISK_MANAGER: ["fraud", "security", "compliance", "audit"],
  COMPLIANCE: ["compliance", "kyc", "fraud", "audit"],
  COMPLIANCE_MANAGER: ["compliance", "kyc", "fraud", "audit"],
  ADMIN: ["users", "roles", "audit", "system"],
  SUPER_ADMIN: ["users", "roles", "audit", "system"],
  SECURITY_ADMIN: ["security", "audit", "system", "users"],
  SYSTEM_ADMIN: ["system", "security", "audit", "users"],
};

const DEFAULT_SHORTCUT_ORDER = [
  "users",
  "transactions",
  "reconciliation",
  "support",
];

type KpiTone = "positive" | "warning" | "danger" | "neutral";

interface Kpi {
  label: string;
  value: string;
  meta: string;
  tone?: KpiTone;
}

type SecurityTab = "all" | "failed" | "critical";

const FAILED_EVENTS = new Set([
  "LOGIN_FAILED",
  "LOGIN_BLOCKED",
  "MFA_CHALLENGE_FAILED",
  "STEP_UP_FAILED",
  "ACCOUNT_LOCKED",
]);

const CRITICAL_EVENTS = new Set([
  "PASSWORD_RESET_REQUESTED",
  "PASSWORD_RESET_COMPLETED",
  "PASSWORD_CHANGED",
  "EMAIL_CHANGED",
  "ROLE_CHANGED",
  "ACCOUNT_STATUS_CHANGED",
  "WALLET_STATUS_CHANGED",
  "MFA_DISABLED",
  "MFA_RECOVERY_CODES_REGENERATED",
  "MFA_RECOVERY_CODE_USED",
  "SUSPICIOUS_LOGIN_NEW_DEVICE",
  "SUSPICIOUS_LOGIN_NEW_IP",
]);

const SECURITY_TABS: { key: SecurityTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "failed", label: "Failed" },
  { key: "critical", label: "Critical" },
];

const countFormatter = new Intl.NumberFormat("en-US");
const clockFormatter = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const fullDateFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});
const relativeFormatter = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});

function isFinanceRole(role: string): boolean {
  return role.includes("FINANCE") || role === "TREASURY";
}

function isRiskRole(role: string): boolean {
  return (
    role.includes("RISK") ||
    role.includes("FRAUD") ||
    role.includes("COMPLIANCE")
  );
}

function formatCount(value: number): string {
  return countFormatter.format(value);
}

function relativeTime(iso: string, now: number): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);

  if (minutes < 1) {
    return "just now";
  }

  if (minutes < 60) {
    return relativeFormatter.format(-minutes, "minute");
  }

  const hours = Math.round(minutes / 60);

  if (hours < 24) {
    return relativeFormatter.format(-hours, "hour");
  }

  return relativeFormatter.format(-Math.round(hours / 24), "day");
}

function isLocalAddress(ip: string | null): boolean {
  if (!ip) {
    return false;
  }

  return (
    ip === "::1" ||
    ip === "localhost" ||
    ip.startsWith("127.") ||
    ip.startsWith("::ffff:127.") ||
    ip === "0.0.0.0"
  );
}

function describeDevice(userAgent: string | null): string {
  if (!userAgent) {
    return "Web";
  }

  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Web";

  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad|iPod/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";

  return os ? `${browser} · ${os}` : browser;
}

function locationLabel(ip: string | null): string {
  if (isLocalAddress(ip)) {
    return "Sandbox / Local";
  }

  return ip ?? "Unknown";
}

function eventUserLabel(event: SecurityEventRow): string {
  if (event.identifier?.includes("@")) {
    const name = displayNameFromEmail(event.identifier);

    if (name) {
      return name;
    }
  }

  const reference = event.userId ?? event.identifier ?? event.id;
  return `User •••• ${reference.slice(-4)}`;
}

function eventEmail(event: SecurityEventRow): string | null {
  return event.identifier?.includes("@") ? event.identifier : null;
}

function eventTone(
  eventType: string,
): "success" | "warning" | "danger" | "gold" {
  if (FAILED_EVENTS.has(eventType)) {
    return "danger";
  }

  if (eventType.startsWith("EMAIL_VERIFICATION")) {
    return "gold";
  }

  if (CRITICAL_EVENTS.has(eventType)) {
    return "warning";
  }

  if (
    eventType === "LOGIN_SUCCESS" ||
    eventType === "EMAIL_VERIFIED" ||
    eventType === "STEP_UP_VERIFIED" ||
    eventType.startsWith("MFA_") ||
    eventType === "TRANSACTION_PIN_SET"
  ) {
    return "success";
  }

  return "warning";
}

function matchesSecurityTab(eventType: string, tab: SecurityTab): boolean {
  if (tab === "all") {
    return true;
  }

  if (tab === "failed") {
    return FAILED_EVENTS.has(eventType);
  }

  return CRITICAL_EVENTS.has(eventType);
}

export function AdminOverviewPage() {
  const { user } = useAuth();
  const role = user?.role;

  const canViewSecurity = can(user, "security:read");
  const canViewWallets = can(user, "wallets:read");
  const canViewTransactions = can(user, "transactions:read");
  const canViewAudit = can(user, "audit:read");

  const [securityTab, setSecurityTab] = useState<SecurityTab>("all");
  const [overviewNow] = useState(() => Date.now());

  const { data: stats, isLoading, isError, refetch } = useAdminStats();

  const {
    data: pendingTransfers,
    isLoading: isPendingLoading,
    refetch: refetchPending,
  } = useAdminTransactions(
    { status: "PENDING", page: 1, pageSize: 1 },
    canViewTransactions,
  );

  const {
    data: failedTransfers,
    isLoading: isFailedLoading,
    refetch: refetchFailed,
  } = useAdminTransactions(
    { status: "FAILED", page: 1, pageSize: 1 },
    canViewTransactions,
  );

  const {
    data: reconciliation,
    isLoading: isReconciliationLoading,
    isError: isReconciliationError,
    refetch: refetchReconciliation,
  } = useReconciliation();

  const {
    items: securityEvents,
    isLoading: isSecurityLoading,
    isError: isSecurityError,
    refetch: refetchSecurity,
  } = useSecurityEvents({ page: 1, pageSize: 30 }, canViewSecurity);

  const {
    total: auditTotal,
    isLoading: isAuditLoading,
    refetch: refetchAudit,
  } = useAuditLogs({ page: 1, pageSize: 1 }, canViewAudit);

  const order =
    (role && ROLE_SHORTCUT_ORDER[role]) ?? DEFAULT_SHORTCUT_ORDER;

  const shortcuts = order
    .map((key) => SHORTCUTS.find((item) => item.key === key))
    .filter((item): item is Shortcut => Boolean(item))
    .filter((item) => can(user, item.permission))
    .slice(0, 4);

  const pendingTotal = pendingTransfers?.total;
  const failedTotal = failedTransfers?.total;
  const activeRate =
    stats && stats.totalUsers > 0
      ? Math.round((stats.activeUsers / stats.totalUsers) * 100)
      : null;

  const statValue = (value: number | undefined) =>
    isLoading ? "…" : value === undefined ? "—" : formatCount(value);

  const moneyValue = (value: string | undefined, currency: "IDR" | "USD") =>
    isLoading ? "…" : value === undefined ? "—" : formatMoney(value, currency);

  const registeredMeta = stats
    ? `${formatCount(stats.activeUsers)} active${
        activeRate === null ? "" : ` (${activeRate}%)`
      }`
    : "Total customer accounts";

  const kpis: Kpi[] = isFinanceRole(role ?? "")
    ? [
        {
          label: "Pending transfers",
          value: statValue(pendingTotal),
          meta:
            pendingTotal && pendingTotal > 0
              ? "Awaiting review or settlement"
              : "Nothing awaiting action",
          tone: pendingTotal && pendingTotal > 0 ? "warning" : "positive",
        },
        {
          label: "Failed transfers",
          value: statValue(failedTotal),
          meta:
            failedTotal && failedTotal > 0
              ? "Require investigation"
              : "No terminal failures",
          tone: failedTotal && failedTotal > 0 ? "danger" : "positive",
        },
        {
          label: "IDR settled · 24h",
          value: moneyValue(stats?.volume24hIdr, "IDR"),
          meta: "Completed settlements",
        },
        {
          label: "USD settled · 24h",
          value: moneyValue(stats?.volume24hUsd, "USD"),
          meta: "Completed settlements",
        },
      ]
    : isRiskRole(role ?? "")
      ? [
          {
            label: "Flagged transactions",
            value: statValue(stats?.flaggedTransactions),
            meta:
              stats && stats.flaggedTransactions > 0
                ? "Open risk signals"
                : "No open risk signals",
            tone:
              stats && stats.flaggedTransactions > 0 ? "danger" : "positive",
          },
          {
            label: "Security events · 24h",
            value: statValue(stats?.securityEventsLast24h),
            meta: "Authentication and session activity",
          },
          {
            label: "Pending transfers",
            value: statValue(pendingTotal),
            meta:
              pendingTotal && pendingTotal > 0
                ? "Held for review"
                : "Nothing held for review",
            tone: pendingTotal && pendingTotal > 0 ? "warning" : "positive",
          },
          {
            label: "Failed transfers",
            value: statValue(failedTotal),
            meta:
              failedTotal && failedTotal > 0
                ? "Terminal failures"
                : "No terminal failures",
            tone: failedTotal && failedTotal > 0 ? "danger" : "positive",
          },
        ]
      : role?.includes("SUPPORT")
        ? [
            {
              label: "Registered users",
              value: statValue(stats?.totalUsers),
              meta: registeredMeta,
            },
            {
              label: "Transactions · 24h",
              value: statValue(stats?.transactionsLast24h),
              meta:
                pendingTotal && pendingTotal > 0
                  ? `${formatCount(pendingTotal)} pending review`
                  : "Platform-wide activity",
              tone: pendingTotal && pendingTotal > 0 ? "warning" : "neutral",
            },
            {
              label: "Pending transfers",
              value: statValue(pendingTotal),
              meta: "May generate tickets",
              tone: pendingTotal && pendingTotal > 0 ? "warning" : "neutral",
            },
            {
              label: "Total wallets",
              value: statValue(stats?.totalWallets),
              meta:
                stats && stats.frozenWallets > 0
                  ? `${formatCount(stats.frozenWallets)} frozen`
                  : "All wallets active",
              tone:
                stats && stats.frozenWallets > 0 ? "warning" : "positive",
            },
          ]
        : [
            {
              label: "Registered users",
              value: statValue(stats?.totalUsers),
              meta: registeredMeta,
            },
            {
              label: "Total wallets",
              value: statValue(stats?.totalWallets),
              meta:
                stats && stats.frozenWallets > 0
                  ? `${formatCount(stats.frozenWallets)} frozen`
                  : "All wallets active",
              tone:
                stats && stats.frozenWallets > 0 ? "warning" : "positive",
            },
            {
              label: "Transactions · 24h",
              value: statValue(stats?.transactionsLast24h),
              meta:
                pendingTotal && pendingTotal > 0
                  ? `${formatCount(pendingTotal)} pending review`
                  : "Platform-wide activity",
              tone: pendingTotal && pendingTotal > 0 ? "warning" : "neutral",
            },
            {
              label: "Flagged transactions",
              value: statValue(stats?.flaggedTransactions),
              meta:
                stats && stats.flaggedTransactions > 0
                  ? "Requires investigation"
                  : "No open risk signals",
              tone:
                stats && stats.flaggedTransactions > 0
                  ? "danger"
                  : "positive",
            },
          ];

  function shortcutCount(key: string): string | null {
    switch (key) {
      case "users":
        return stats ? `${formatCount(stats.totalUsers)} accounts` : null;
      case "audit":
        return canViewAudit && !isAuditLoading && auditTotal > 0
          ? `${formatCount(auditTotal)} actions logged`
          : null;
      case "transactions":
        return pendingTotal && pendingTotal > 0
          ? `${formatCount(pendingTotal)} pending review`
          : null;
      case "security":
        return stats
          ? `${formatCount(stats.securityEventsLast24h)} events · 24h`
          : null;
      case "reconciliation":
        return reconciliation
          ? reconciliation.balanced
            ? "Ledger balanced"
            : `${formatCount(reconciliation.unbalancedJournals)} unbalanced`
          : null;
      default:
        return null;
    }
  }

  const since = overviewNow - 86_400_000;
  const recentSecurityEvents = securityEvents.filter(
    (event) => new Date(event.createdAt).getTime() >= since,
  );
  const filteredSecurityEvents = recentSecurityEvents.filter((event) =>
    matchesSecurityTab(event.eventType, securityTab),
  );
  const securityTabCounts: Record<SecurityTab, number> = {
    all: recentSecurityEvents.length,
    failed: recentSecurityEvents.filter((event) =>
      matchesSecurityTab(event.eventType, "failed"),
    ).length,
    critical: recentSecurityEvents.filter((event) =>
      matchesSecurityTab(event.eventType, "critical"),
    ).length,
  };

  const healthTone = isError
    ? "down"
    : isReconciliationError
      ? "review"
      : reconciliation && !reconciliation.balanced
        ? "review"
        : "healthy";
  const healthLabel = isError
    ? "Metrics unavailable"
    : isReconciliationError
      ? "Ledger status unavailable"
      : reconciliation && !reconciliation.balanced
        ? "Ledger needs review"
        : "All systems operational";

  const isBusy =
    isLoading ||
    isPendingLoading ||
    isFailedLoading ||
    isReconciliationLoading ||
    isSecurityLoading ||
    isAuditLoading;

  async function refreshOverview() {
    await Promise.all([
      refetch(),
      refetchPending(),
      refetchFailed(),
      refetchReconciliation(),
      refetchSecurity(),
      refetchAudit(),
    ]);
  }

  return (
    <div className="ap-overview">
      {isError && (
        <div className="ap-alert">
          <AlertCircle size={16} strokeWidth={1.8} />
          <span>Unable to load platform metrics.</span>
          <button type="button" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}

      <section className="ap-hero" aria-label="Platform health">
        <div className="ap-hero-head">
          <div>
            <p className="ap-hero-eyebrow">Platform health · Live</p>
            <h1 className="ap-hero-title">Platform overview</h1>
          </div>

          <div className="ap-hero-head-right">
            <span className={`ap-hero-status is-${healthTone}`}>
              <span className="ap-hero-status-dot" />
              {healthLabel}
            </span>

            <span className="ap-hero-window">Last 24 hours</span>

            <button
              type="button"
              className="ap-hero-refresh"
              onClick={() => void refreshOverview()}
              disabled={isBusy}
            >
              <RefreshCw
                size={13}
                strokeWidth={2}
                className={isBusy ? "sp-loading-icon" : undefined}
              />
              Refresh
            </button>
          </div>
        </div>

        <div className="ap-hero-grid">
          <article className="ap-hero-signal">
            <span className="ap-hero-signal-label">
              Platform volume · Last 24h
            </span>
            <strong className="ap-hero-signal-value">
              {moneyValue(stats?.volume24hIdr, "IDR")}
            </strong>
            <span className="ap-hero-signal-sub">
              {moneyValue(stats?.volume24hUsd, "USD")}
            </span>
            <span className="ap-hero-signal-note">
              Completed settlements · IDR and USD
            </span>
          </article>

          <article className="ap-hero-signal">
            <span className="ap-hero-signal-label">Ledger integrity</span>

            {isReconciliationLoading && (
              <strong className="ap-hero-signal-value">Checking…</strong>
            )}

            {!isReconciliationLoading && isReconciliationError && (
              <>
                <strong className="ap-hero-signal-value">Unavailable</strong>
                <button
                  type="button"
                  className="ap-hero-inline-link"
                  onClick={() => void refetchReconciliation()}
                >
                  Retry check
                </button>
              </>
            )}

            {reconciliation && (
              <>
                <div className="ap-hero-state">
                  <strong className="ap-hero-signal-value">
                    {reconciliation.balanced ? "Balanced" : "Review"}
                  </strong>
                  <span
                    className={`ap-state-pill ${
                      reconciliation.balanced ? "is-positive" : "is-negative"
                    }`}
                  >
                    {reconciliation.balanced ? "Balanced" : "Needs review"}
                  </span>
                </div>

                <div className="ap-hero-mini">
                  <span>Unbalanced journals</span>
                  <strong
                    className={
                      reconciliation.unbalancedJournals > 0 ? "is-bad" : ""
                    }
                  >
                    {formatCount(reconciliation.unbalancedJournals)}
                  </strong>
                </div>

                <div className="ap-hero-mini">
                  <span>Wallet mismatches</span>
                  <strong
                    className={
                      reconciliation.walletMismatches > 0 ? "is-bad" : ""
                    }
                  >
                    {formatCount(reconciliation.walletMismatches)}
                  </strong>
                </div>
              </>
            )}
          </article>

          <article className="ap-hero-signal">
            <span className="ap-hero-signal-label">Security · Last 24h</span>
            <strong className="ap-hero-signal-value">
              {statValue(stats?.securityEventsLast24h)}
            </strong>
            <span className="ap-hero-signal-note">
              Authentication, account and access events
            </span>

            <div className="ap-hero-mini">
              <span>Frozen wallets</span>
              <strong>{statValue(stats?.frozenWallets)}</strong>
            </div>

            <div className="ap-hero-mini">
              <span>Flagged transactions</span>
              <strong>{statValue(stats?.flaggedTransactions)}</strong>
            </div>
          </article>
        </div>
      </section>

      <section className="ap-kpi-grid" aria-label="Key indicators">
        {kpis.map((kpi) => (
          <article className="ap-kpi" key={kpi.label}>
            <span className="ap-kpi-label">{kpi.label}</span>
            <strong className="ap-kpi-value">{kpi.value}</strong>
            <span className="ap-kpi-meta">
              <span
                className={`ap-kpi-dot is-${kpi.tone ?? "neutral"}`}
                aria-hidden="true"
              />
              {kpi.meta}
            </span>
          </article>
        ))}
      </section>

      {shortcuts.length > 0 && (
        <section aria-label="Quick actions">
          <h2 className="ap-overview-label">Quick actions</h2>

          <div className="ap-shortcuts">
            {shortcuts.map((shortcut) => {
              const Icon = shortcut.icon;
              const count = shortcutCount(shortcut.key);

              return (
                <Link
                  key={shortcut.key}
                  to={shortcut.path}
                  className="ap-shortcut"
                >
                  <span className="ap-shortcut-top">
                    <span className="ap-shortcut-icon">
                      <Icon size={15} strokeWidth={1.9} />
                    </span>
                    <ArrowUpRight
                      size={14}
                      strokeWidth={2}
                      className="ap-shortcut-arrow"
                    />
                  </span>

                  <strong>{shortcut.label}</strong>
                  <span className="ap-shortcut-hint">{shortcut.hint}</span>

                  {count && <span className="ap-shortcut-count">{count}</span>}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="ap-signal-grid">
        <section className="ap-signal-card" aria-label="Wallet monitor">
          <div className="ap-signal-head">
            <h2 className="ap-signal-title">Wallet monitor</h2>
            <Wallet size={16} strokeWidth={1.9} className="ap-signal-icon" />
          </div>

          <dl className="ap-signal-list">
            <div className="ap-signal-row">
              <dt>Total wallets</dt>
              <dd>{statValue(stats?.totalWallets)}</dd>
            </div>
            <div className="ap-signal-row">
              <dt>Frozen wallets</dt>
              <dd>{statValue(stats?.frozenWallets)}</dd>
            </div>
            <div className="ap-signal-row">
              <dt>Total transactions</dt>
              <dd>{statValue(stats?.totalTransactions)}</dd>
            </div>
          </dl>

          {canViewWallets && (
            <Link to="/admin/wallets" className="ap-signal-link">
              Open wallet monitor
              <ArrowRight size={12} strokeWidth={2} />
            </Link>
          )}
        </section>

        <section className="ap-signal-card" aria-label="Volume last 24 hours">
          <div className="ap-signal-head">
            <h2 className="ap-signal-title">Volume · last 24h</h2>
            <Activity size={16} strokeWidth={1.9} className="ap-signal-icon" />
          </div>

          <dl className="ap-signal-list">
            <div className="ap-signal-row">
              <dt>IDR settled</dt>
              <dd>{moneyValue(stats?.volume24hIdr, "IDR")}</dd>
            </div>
            <div className="ap-signal-row">
              <dt>USD settled</dt>
              <dd>{moneyValue(stats?.volume24hUsd, "USD")}</dd>
            </div>
            <div className="ap-signal-row">
              <dt>Security events · 24h</dt>
              <dd>{statValue(stats?.securityEventsLast24h)}</dd>
            </div>
          </dl>

          {canViewTransactions && (
            <Link to="/admin/transactions" className="ap-signal-link">
              Open transfer monitoring
              <ArrowRight size={12} strokeWidth={2} />
            </Link>
          )}
        </section>

        <section className="ap-signal-card" aria-label="Ledger integrity">
          <div className="ap-signal-head">
            <h2 className="ap-signal-title">Ledger integrity</h2>
            <Scale size={16} strokeWidth={1.9} className="ap-signal-icon" />
          </div>

          {isReconciliationLoading && (
            <div className="pg-empty pg-empty--compact">
              <RefreshCw size={18} className="sp-loading-icon" />
              <span>Checking the ledger…</span>
            </div>
          )}

          {!isReconciliationLoading && isReconciliationError && (
            <div className="pg-empty pg-empty--compact">
              <AlertCircle size={18} strokeWidth={1.8} />
              <span>Reconciliation report unavailable.</span>
              <button
                type="button"
                className="sp-button"
                onClick={() => void refetchReconciliation()}
              >
                Try again
              </button>
            </div>
          )}

          {reconciliation && (
            <>
              <div className="ap-signal-state">
                <span>State</span>
                <span
                  className={`ap-state-pill ${
                    reconciliation.balanced ? "is-positive" : "is-negative"
                  }`}
                >
                  {reconciliation.balanced ? "Balanced" : "Needs review"}
                </span>
              </div>

              <dl className="ap-signal-list">
                <div className="ap-signal-row">
                  <dt>Journals</dt>
                  <dd>{formatCount(reconciliation.journals)}</dd>
                </div>
                <div className="ap-signal-row">
                  <dt>Unbalanced journals</dt>
                  <dd>{formatCount(reconciliation.unbalancedJournals)}</dd>
                </div>
                <div className="ap-signal-row">
                  <dt>Wallet mismatches</dt>
                  <dd>{formatCount(reconciliation.walletMismatches)}</dd>
                </div>
              </dl>

              <Link to="/admin/reconciliation" className="ap-signal-link">
                View full report
                <ArrowRight size={12} strokeWidth={2} />
              </Link>
            </>
          )}
        </section>
      </div>

      {canViewSecurity && (
        <section className="ap-security" aria-label="Recent security events">
          <div className="ap-security-head">
            <div>
              <h2 className="ap-security-title">Recent security events</h2>
              <p className="ap-security-sub">
                Authentication, account and access activity · last 24 hours
              </p>
            </div>

            <div className="ap-security-actions">
              <Link to="/admin/security" className="ap-security-link">
                View security center
                <ArrowUpRight size={12} strokeWidth={2} />
              </Link>

              <button
                type="button"
                className="ap-security-refresh"
                onClick={() => void refetchSecurity()}
                disabled={isSecurityLoading}
                aria-label="Refresh security events"
              >
                <RefreshCw
                  size={14}
                  strokeWidth={2}
                  className={isSecurityLoading ? "sp-loading-icon" : undefined}
                />
              </button>
            </div>
          </div>

          <div
            className="ap-security-tabs"
            role="tablist"
            aria-label="Filter security events"
          >
            {SECURITY_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={securityTab === tab.key}
                className={`ap-security-tab ${
                  securityTab === tab.key ? "is-active" : ""
                }`}
                onClick={() => setSecurityTab(tab.key)}
              >
                {tab.label}
                <span>{securityTabCounts[tab.key]}</span>
              </button>
            ))}
          </div>

          {isSecurityLoading && (
            <div className="pg-empty pg-empty--compact">
              <RefreshCw size={18} className="sp-loading-icon" />
              <span>Loading security events…</span>
            </div>
          )}

          {!isSecurityLoading && isSecurityError && (
            <div className="pg-empty pg-empty--compact">
              <AlertCircle size={18} strokeWidth={1.8} />
              <span>Unable to load security events.</span>
              <button
                type="button"
                className="sp-button"
                onClick={() => void refetchSecurity()}
              >
                Try again
              </button>
            </div>
          )}

          {!isSecurityLoading &&
            !isSecurityError &&
            filteredSecurityEvents.length === 0 && (
              <div className="ap-security-empty">
                <CheckCircle2 size={20} strokeWidth={1.8} />
                <div>
                  <strong>
                    {securityTab === "critical"
                      ? "No critical security events in last 24h"
                      : securityTab === "failed"
                        ? "No failed sign-ins in last 24h"
                        : "No security events in last 24h"}
                  </strong>
                  <span>
                    {securityTab === "all"
                      ? "The platform has not recorded security activity today."
                      : "Nothing in this category requires attention right now."}
                  </span>
                </div>
              </div>
            )}

          {!isSecurityLoading &&
            !isSecurityError &&
            filteredSecurityEvents.length > 0 && (
              <ul className="ap-security-list">
                {filteredSecurityEvents.map((event) => {
                  const email = eventEmail(event);
                  const location = locationLabel(event.ipAddress);

                  return (
                    <li
                      key={event.id}
                      className="ap-security-row"
                      title={`Event ${event.id}${
                        event.userId ? ` · User ${event.userId}` : ""
                      }`}
                    >
                      <span
                        className={`ap-event-type is-${eventTone(
                          event.eventType,
                        )}`}
                        title={event.eventType}
                      >
                        {event.eventType}
                      </span>

                      <span className="ap-security-user">
                        <strong>{eventUserLabel(event)}</strong>
                        {email && <span>{email}</span>}
                      </span>

                      <span className="ap-security-context">
                        <span>{describeDevice(event.userAgent)}</span>
                        <span>{location}</span>
                      </span>

                      <span
                        className="ap-security-time"
                        title={fullDateFormatter.format(
                          new Date(event.createdAt),
                        )}
                      >
                        <strong>
                          {clockFormatter.format(new Date(event.createdAt))}
                        </strong>
                        <span>{relativeTime(event.createdAt, overviewNow)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      )}
    </div>
  );
}

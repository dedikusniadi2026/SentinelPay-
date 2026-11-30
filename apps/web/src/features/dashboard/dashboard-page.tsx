import { Link } from "react-router";
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Landmark,
  Layers,
  PiggyBank,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { useI18n } from "../../lib/i18n";
import { useDashboard } from "./use-dashboard";
import { useWallets } from "../wallets/use-wallets";
import { useTransfers } from "../transactions/use-transfers";
import { useSavingsGoals } from "../savings-goals/savings-goals-api";
import { useNotifications } from "../notifications/use-notifications";
import { MoneyFlowChart } from "./money-flow-chart";
import {
  formatMoney,
  minorUnitsToAmount,
  sumMinorUnits,
  toMinorUnits,
} from "../../lib/money";
import { displayNameFromEmail } from "../../lib/display-name";
import type {
  TransactionStatus,
  TransactionType,
  Transfer,
} from "../../types/transfer";
import type { AppNotificationType } from "../../types/notification";
import type { SavingsGoal } from "../../types/savings-goal";
import type { Wallet as WalletModel } from "../../types/wallet";
import "../shared/pages.css";
import "./dashboard.css";

const statusLabels: Record<TransactionStatus, string> = {
  COMPLETED: "Completed",
  PENDING: "Pending",
  FAILED: "Failed",
  REVERSED: "Reversed",
};

const typeLabels: Record<TransactionType, string> = {
  TRANSFER: "Transfer",
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  REVERSAL: "Reversal",
};

const transferDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const messageDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const todayFormatter = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const goalDayFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
});

const goalMonthFormatter = new Intl.DateTimeFormat("id-ID", {
  month: "short",
});

const dayFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
});

const SPARK_DAYS = 14;
const ACTIVITY_DAYS = SPARK_DAYS * 2;

interface ActivityBucket {
  date: Date;
  total: bigint;
  count: number;
}

interface CashBucket {
  date: Date;
  inflow: bigint;
  outflow: bigint;
}

const dayMs = 86_400_000;

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function bucketIndex(date: Date, start: number, days: number) {
  const createdAt = new Date(date);
  createdAt.setHours(0, 0, 0, 0);
  const index = Math.round((createdAt.getTime() - start) / dayMs);
  return index >= 0 && index < days ? index : -1;
}

function buildActivity(transfers: Transfer[], days: number): ActivityBucket[] {
  const today = startOfToday();
  const buckets: ActivityBucket[] = Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - (days - 1 - index));
    return { date, total: 0n, count: 0 };
  });

  const start = buckets[0].date.getTime();

  for (const transfer of transfers) {
    const index = bucketIndex(new Date(transfer.createdAt), start, days);

    if (index >= 0) {
      buckets[index].count += 1;
      buckets[index].total += toMinorUnits(transfer.amount);
    }
  }

  return buckets;
}

function buildCashflow(transfers: Transfer[], days: number): CashBucket[] {
  const today = startOfToday();
  const buckets: CashBucket[] = Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - (days - 1 - index));
    return { date, inflow: 0n, outflow: 0n };
  });

  const start = buckets[0].date.getTime();

  for (const transfer of transfers) {
    if (transfer.currency !== "IDR") {
      continue;
    }

    if (transfer.type !== "DEPOSIT" && transfer.type !== "WITHDRAWAL") {
      continue;
    }

    const index = bucketIndex(new Date(transfer.createdAt), start, days);

    if (index < 0) {
      continue;
    }

    if (transfer.type === "DEPOSIT") {
      buckets[index].inflow += toMinorUnits(transfer.amount);
    } else {
      buckets[index].outflow += toMinorUnits(transfer.amount);
    }
  }

  return buckets;
}

function sumBuckets(buckets: ActivityBucket[]): bigint {
  return buckets.reduce((total, bucket) => total + bucket.total, 0n);
}

function countBuckets(buckets: ActivityBucket[]): number {
  return buckets.reduce((total, bucket) => total + bucket.count, 0);
}

function percentChange(current: bigint, previous: bigint): number | null {
  if (previous === 0n) {
    return null;
  }

  return Number(((current - previous) * 10_000n) / previous) / 100;
}

function formatDelta(delta: number | null): string | null {
  if (delta === null) {
    return null;
  }

  return `${delta > 0 ? "+" : ""}${delta.toFixed(2)}%`;
}

function goalProgress(goal: SavingsGoal): number {
  const target = toMinorUnits(goal.targetAmount);

  if (target <= 0n) {
    return 0;
  }

  const percent = Number((toMinorUnits(goal.balance) * 100n) / target);
  return Math.max(0, Math.min(100, percent));
}

function barHeight(value: bigint, max: bigint): string {
  if (value <= 0n || max <= 0n) {
    return "0%";
  }

  return `${Math.max(3, Number((value * 100n) / max))}%`;
}

function notificationIcon(type: AppNotificationType) {
  if (type === "SECURITY" || type === "LOGIN") {
    return ShieldCheck;
  }

  if (
    type === "TRANSFER" ||
    type === "DEPOSIT" ||
    type === "WITHDRAWAL" ||
    type === "REFUND"
  ) {
    return ArrowLeftRight;
  }

  return Bell;
}

function pendingTotals(transfers: Transfer[]) {
  return transfers
    .filter((transfer) => transfer.status === "PENDING")
    .reduce((totals, transfer) => {
      const current = totals.get(transfer.currency) ?? 0n;
      totals.set(transfer.currency, current + toMinorUnits(transfer.amount));
      return totals;
    }, new Map<string, bigint>());
}

interface SparklineProps {
  values: number[];
}

function Sparkline({ values }: SparklineProps) {
  const width = 220;
  const height = 56;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;

  const points = values.map((value, index) => {
    const x = index * step;
    const y = height - 4 - (value / max) * (height - 10);
    return [x, y] as const;
  });

  const line = points
    .map(
      ([x, y], index) =>
        `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`,
    )
    .join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;

  return (
    <svg
      className="spd-spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="spd-spark-area" d={area} />
      <path className="spd-spark-line" d={line} />
    </svg>
  );
}

export function DashboardPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { apiStatus, isCheckingApi, isApiError, refreshApiStatus } =
    useDashboard();

  const {
    wallets,
    isLoading: isWalletsLoading,
    isError: isWalletsError,
    refetch: refreshWallets,
  } = useWallets();

  const {
    transfers,
    isLoading: isTransfersLoading,
    isError: isTransfersError,
    refetch: refreshTransfers,
  } = useTransfers();

  const {
    goals,
    isLoading: isGoalsLoading,
    isError: isGoalsError,
    refetch: refreshGoals,
  } = useSavingsGoals();

  const {
    notifications,
    isLoading: isNotificationsLoading,
    isError: isNotificationsError,
  } = useNotifications();

  const goalWalletIds = new Set(
    goals.map((goal) => goal.walletId).filter(Boolean),
  );

  const activeWallets = wallets.filter(
    (wallet) => wallet.status === "ACTIVE",
  );

  function totalFor(currency: "IDR" | "USD", list = wallets) {
    return sumMinorUnits(
      list
        .filter((wallet) => wallet.currency === currency)
        .map((wallet) => wallet.balance),
    );
  }

  const totalIdrMinor = totalFor("IDR");
  const totalUsdMinor = totalFor("USD");
  const availableIdrMinor = totalFor("IDR", activeWallets);
  const availableUsdMinor = totalFor("USD", activeWallets);

  const totalIdr = minorUnitsToAmount(totalIdrMinor);
  const totalUsd = minorUnitsToAmount(totalUsdMinor);
  const availableIdr = minorUnitsToAmount(availableIdrMinor);
  const availableUsd = minorUnitsToAmount(availableUsdMinor);

  const pending = pendingTotals(transfers);
  const pendingIdr = minorUnitsToAmount(pending.get("IDR") ?? 0n);
  const pendingUsd = minorUnitsToAmount(pending.get("USD") ?? 0n);

  const recentTransfers = transfers.slice(0, 5);
  const recentActivity = notifications.slice(0, 4);

  const allActivity = buildActivity(transfers, ACTIVITY_DAYS);
  const idrActivity = buildActivity(
    transfers.filter((transfer) => transfer.currency === "IDR"),
    ACTIVITY_DAYS,
  );

  const recentCount = countBuckets(allActivity.slice(SPARK_DAYS));
  const previousCount = countBuckets(allActivity.slice(0, SPARK_DAYS));
  const countDelta = percentChange(BigInt(recentCount), BigInt(previousCount));

  const idrRecent = sumBuckets(idrActivity.slice(SPARK_DAYS));
  const idrPrevious = sumBuckets(idrActivity.slice(0, SPARK_DAYS));
  const volumeDelta = percentChange(idrRecent, idrPrevious);

  const volumeSpark = idrActivity
    .slice(SPARK_DAYS)
    .map((bucket) => Number(bucket.total));

  const cashflow = buildCashflow(transfers, SPARK_DAYS);
  const inflowIdr = cashflow.reduce((total, bucket) => total + bucket.inflow, 0n);
  const outflowIdr = cashflow.reduce(
    (total, bucket) => total + bucket.outflow,
    0n,
  );
  const netIdr = inflowIdr - outflowIdr;
  const cashMax = cashflow.reduce((max, bucket) => {
    const bucketMax =
      bucket.inflow > bucket.outflow ? bucket.inflow : bucket.outflow;
    return bucketMax > max ? bucketMax : max;
  }, 0n);

  const walletRows: WalletModel[] = [...activeWallets]
    .sort((a, b) => {
      const aGoal = goalWalletIds.has(a.id) ? 1 : 0;
      const bGoal = goalWalletIds.has(b.id) ? 1 : 0;

      if (aGoal !== bGoal) {
        return aGoal - bGoal;
      }

      return toMinorUnits(b.balance) > toMinorUnits(a.balance) ? 1 : -1;
    })
    .slice(0, 5);

  const primaryWallet =
    activeWallets.find(
      (wallet) => wallet.currency === "IDR" && !goalWalletIds.has(wallet.id),
    ) ?? activeWallets[0];

  const fundingPath = primaryWallet
    ? `/wallets/${primaryWallet.id}`
    : "/wallets";

  const upcomingGoals = [...goals]
    .filter((goal) => goal.status === "ACTIVE")
    .sort((a, b) => {
      const aTime = a.targetDate
        ? new Date(a.targetDate).getTime()
        : Number.MAX_SAFE_INTEGER;
      const bTime = b.targetDate
        ? new Date(b.targetDate).getTime()
        : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    })
    .slice(0, 3);

  const displayName = displayNameFromEmail(user?.email ?? "");
  const isBusy = isWalletsLoading || isTransfersLoading || isCheckingApi;

  async function refreshDashboard() {
    await Promise.all([
      refreshApiStatus(),
      refreshWallets(),
      refreshTransfers(),
      refreshGoals(),
    ]);
  }

  const status = isCheckingApi
    ? "checking"
    : apiStatus === "online"
      ? "online"
      : "offline";

  const countDeltaLabel = formatDelta(countDelta);
  const volumeDeltaLabel = formatDelta(volumeDelta);

  return (
    <div className="spd-page">
      <header className="spd-head">
        <div className="spd-head-text">
          <p className="spd-eyebrow">{t("Portfolio overview")}</p>
          <h1 className="spd-head-title">
            {displayName
              ? t("Welcome back, {name}", { name: displayName })
              : t("Welcome back")}
          </h1>
          <p className="spd-head-sub">
            {t("A precise view of your balances, flows, and obligations.")}
          </p>
        </div>

        <div className="spd-head-actions">
          <span className="spd-date-chip">
            <Landmark size={13} strokeWidth={1.9} />
            {todayFormatter.format(new Date())}
          </span>
          <button
            type="button"
            className="spd-refresh"
            onClick={() => void refreshDashboard()}
            disabled={isBusy}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={isBusy ? "sp-loading-icon" : undefined}
            />
            {t("Refresh")}
          </button>
        </div>
      </header>

      <section className="spd-hero" aria-label={t("Balance summary")}>
        <div className="spd-hero-main">
          <div className="spd-hero-top">
            <span className="spd-hero-label">{t("Total balance")}</span>
            <span className={`spd-live is-${status}`}>
              <span className="spd-live-dot" />
              {isCheckingApi
                ? t("Checking connection")
                : apiStatus === "online"
                  ? t("Ledger connected")
                  : t("Connection issue")}
            </span>
          </div>

          <div className="spd-hero-balances">
            <div className="spd-hero-balance">
              <span className="spd-hero-currency">IDR</span>
              <strong className="spd-hero-amount">
                {isWalletsLoading
                  ? "…"
                  : isWalletsError
                    ? t("Unavailable")
                    : formatMoney(totalIdr, "IDR")}
              </strong>
              {volumeDeltaLabel && (
                <span
                  className={`spd-delta is-${volumeDelta !== null && volumeDelta >= 0 ? "up" : "down"}`}
                >
                  {volumeDelta !== null && volumeDelta >= 0 ? (
                    <ArrowUpRight size={12} strokeWidth={2.2} />
                  ) : (
                    <ArrowDownRight size={12} strokeWidth={2.2} />
                  )}
                  {volumeDeltaLabel} {t("vs prior period")}
                </span>
              )}
            </div>

            <div className="spd-hero-balance spd-hero-balance--usd">
              <span className="spd-hero-currency">USD</span>
              <strong className="spd-hero-amount">
                {isWalletsLoading
                  ? "…"
                  : isWalletsError
                    ? t("Unavailable")
                    : formatMoney(totalUsd, "USD")}
              </strong>
              <span className="spd-hero-caption">
                {t("{count} active wallets", { count: activeWallets.length })}
              </span>
            </div>
          </div>

          <dl className="spd-hero-stats">
            <div>
              <dt>{t("Available")}</dt>
              <dd>
                {formatMoney(availableIdr, "IDR")}
                <span>{formatMoney(availableUsd, "USD")}</span>
              </dd>
            </div>
            <div>
              <dt>{t("Pending settlement")}</dt>
              <dd>
                {formatMoney(pendingIdr, "IDR")}
                <span>{formatMoney(pendingUsd, "USD")}</span>
              </dd>
            </div>
            <div>
              <dt>{t("Transfers · 14 days")}</dt>
              <dd>
                {recentCount}
                <span>
                  {countDeltaLabel
                    ? `${countDeltaLabel} ${t("vs prior period")}`
                    : t("No prior activity")}
                </span>
              </dd>
            </div>
          </dl>

          <Sparkline values={volumeSpark} />
        </div>

        <div className="spd-hero-side">
          <span className="spd-hero-side-label">{t("Move money")}</span>
          <div className="spd-hero-actions">
            <Link to="/transfers" className="spd-action is-primary">
              <span className="spd-action-icon">
                <ArrowLeftRight size={17} strokeWidth={1.9} />
              </span>
              <span>
                <strong>{t("Send Money")}</strong>
                <em>{t("Between your wallets")}</em>
              </span>
            </Link>

            <Link to={fundingPath} className="spd-action">
              <span className="spd-action-icon">
                <ArrowDownLeft size={17} strokeWidth={1.9} />
              </span>
              <span>
                <strong>{t("Add Money")}</strong>
                <em>{t("Deposit to a wallet")}</em>
              </span>
            </Link>

            <Link to={fundingPath} className="spd-action">
              <span className="spd-action-icon">
                <ArrowUpRight size={17} strokeWidth={1.9} />
              </span>
              <span>
                <strong>{t("Withdraw")}</strong>
                <em>{t("To an external account")}</em>
              </span>
            </Link>

            <Link to="/transactions" className="spd-action">
              <span className="spd-action-icon">
                <Layers size={17} strokeWidth={1.9} />
              </span>
              <span>
                <strong>{t("Transactions")}</strong>
                <em>{t("Full ledger")}</em>
              </span>
            </Link>
          </div>
        </div>
      </section>

      <div className="spd-grid">
        <div className="spd-main">
          <section className="spd-card spd-table-card">
            <div className="spd-card-head">
              <div>
                <h2 className="spd-card-title">
                  {t("Recent transactions")}
                </h2>
                <p className="spd-card-sub">
                  {t("Your latest money movements")}
                </p>
              </div>

              <Link to="/transactions" className="spd-link">
                {t("View all")}
                <ArrowUpRight size={13} strokeWidth={2} />
              </Link>
            </div>

            {isTransfersLoading && (
              <div className="spd-empty">
                <RefreshCw size={20} className="sp-loading-icon" />
                <span>{t("Loading activity…")}</span>
              </div>
            )}

            {!isTransfersLoading && isTransfersError && (
              <div className="spd-empty">
                <strong>{t("Unable to load activity")}</strong>
                <span>{t("Please refresh to try again.")}</span>
                <button
                  type="button"
                  className="spd-refresh"
                  onClick={() => void refreshTransfers()}
                >
                  {t("Try again")}
                </button>
              </div>
            )}

            {!isTransfersLoading &&
              !isTransfersError &&
              recentTransfers.length === 0 && (
                <div className="spd-empty">
                  <ArrowLeftRight size={22} strokeWidth={1.7} />
                  <strong>{t("No activity yet")}</strong>
                  <span>{t("Your transfers will appear here.")}</span>
                </div>
              )}

            {!isTransfersLoading &&
              !isTransfersError &&
              recentTransfers.length > 0 && (
                <div className="spd-table-wrap">
                  <table className="spd-table pg-table--stack">
                    <thead>
                      <tr>
                        <th>{t("Transaction")}</th>
                        <th>{t("Date")}</th>
                        <th>{t("Amount")}</th>
                        <th>{t("Status")}</th>
                        <th aria-hidden="true" />
                      </tr>
                    </thead>

                    <tbody>
                      {recentTransfers.map((transfer) => {
                        const isOutgoing =
                          transfer.type === "WITHDRAWAL" ||
                          transfer.type === "REVERSAL";
                        const isIncoming = transfer.type === "DEPOSIT";

                        return (
                          <tr key={transfer.id}>
                            <td data-label={t("Transaction")}>
                              <Link
                                to={`/transactions/${transfer.id}`}
                                className="spd-tx"
                              >
                                <span className="spd-tx-icon">
                                  <ArrowLeftRight size={15} strokeWidth={1.9} />
                                </span>
                                <span className="spd-tx-text">
                                  <strong>
                                    {transfer.fromWalletName ?? t("External")}{" "}
                                    →{" "}
                                    {transfer.toWalletName ?? t("External")}
                                  </strong>
                                  <span>
                                    {t(typeLabels[transfer.type])}
                                    {transfer.reference
                                      ? ` · ${transfer.reference}`
                                      : ""}
                                  </span>
                                </span>
                              </Link>
                            </td>

                            <td data-label={t("Date")}>
                              <span className="spd-tx-date">
                                {transferDateFormatter.format(
                                  new Date(transfer.createdAt),
                                )}
                              </span>
                            </td>

                            <td data-label={t("Amount")}>
                              <strong
                                className={`spd-tx-amount ${
                                  isIncoming
                                    ? "is-in"
                                    : isOutgoing
                                      ? "is-out"
                                      : ""
                                }`}
                              >
                                {isIncoming ? "+" : isOutgoing ? "−" : ""}
                                {formatMoney(
                                  transfer.amount,
                                  transfer.currency,
                                )}
                              </strong>
                            </td>

                            <td data-label={t("Status")}>
                              <span
                                className={`spd-status is-${transfer.status.toLowerCase()}`}
                              >
                                <span className="spd-status-dot" />
                                {t(statusLabels[transfer.status])}
                              </span>
                            </td>

                            <td className="spd-tx-action">
                              <Link
                                to={`/transactions/${transfer.id}`}
                                aria-label={t("View transaction details")}
                              >
                                <ArrowUpRight size={14} strokeWidth={2} />
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
          </section>

          <div className="spd-lower">
            <section className="spd-card spd-cashflow">
              <div className="spd-card-head">
                <div>
                  <h2 className="spd-card-title">
                    {t("Income & expenses")}
                  </h2>
                  <p className="spd-card-sub">
                    {t("External deposits and withdrawals · 14 days · IDR")}
                  </p>
                </div>

                <span className="spd-chip">{t("Last 14 days")}</span>
              </div>

              {isTransfersLoading ? (
                <div className="spd-empty spd-empty--sm">
                  <RefreshCw size={18} className="sp-loading-icon" />
                </div>
              ) : isTransfersError ? (
                <div className="spd-empty spd-empty--sm">
                  <strong>{t("Activity unavailable")}</strong>
                  <button
                    type="button"
                    className="spd-refresh"
                    onClick={() => void refreshTransfers()}
                  >
                    {t("Retry")}
                  </button>
                </div>
              ) : (
                <>
                  <dl className="spd-cash-summary">
                    <div>
                      <dt>
                        <span className="spd-cash-dot is-in" />
                        {t("Income")}
                      </dt>
                      <dd>{formatMoney(minorUnitsToAmount(inflowIdr), "IDR")}</dd>
                    </div>
                    <div>
                      <dt>
                        <span className="spd-cash-dot is-out" />
                        {t("Expenses")}
                      </dt>
                      <dd>
                        {formatMoney(minorUnitsToAmount(outflowIdr), "IDR")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Net flow")}</dt>
                      <dd
                        className={
                          netIdr < 0n ? "spd-cash-net is-negative" : "spd-cash-net"
                        }
                      >
                        {netIdr > 0n ? "+" : netIdr < 0n ? "−" : ""}
                        {formatMoney(minorUnitsToAmount(
                          netIdr < 0n ? -netIdr : netIdr,
                        ), "IDR")}
                      </dd>
                    </div>
                  </dl>

                  {cashMax === 0n ? (
                    <div className="spd-cash-empty">
                      <span>
                        {t(
                          "No external deposits or withdrawals in this period.",
                        )}
                      </span>
                      <span>
                        {t(
                          "Internal transfers between your wallets are not counted as income or expenses.",
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="spd-cash-bars" aria-hidden="true">
                      {cashflow.map((bucket) => (
                        <div
                          className="spd-cash-col"
                          key={bucket.date.toISOString()}
                        >
                          <div className="spd-cash-pair">
                            <span
                              className="spd-cash-bar is-in"
                              style={{
                                height: barHeight(bucket.inflow, cashMax),
                              }}
                            />
                            <span
                              className="spd-cash-bar is-out"
                              style={{
                                height: barHeight(bucket.outflow, cashMax),
                              }}
                            />
                          </div>
                          <span className="spd-cash-day">
                            {dayFormatter.format(bucket.date)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="spd-card spd-flow">
              <div className="spd-card-head">
                <div>
                  <h2 className="spd-card-title">{t("Transfer volume")}</h2>
                  <p className="spd-card-sub">
                    {t("Wallet movement over time")}
                  </p>
                </div>
              </div>

              {isTransfersLoading ? (
                <div className="sp-chart-empty">
                  <RefreshCw size={20} className="sp-loading-icon" />
                  <span>{t("Loading activity…")}</span>
                </div>
              ) : isTransfersError ? (
                <div className="sp-chart-empty">
                  <strong>{t("Activity unavailable")}</strong>
                  <span>{t("We could not load your transfer history.")}</span>
                </div>
              ) : (
                <MoneyFlowChart transfers={transfers} />
              )}
            </section>
          </div>
        </div>

        <aside className="spd-rail" aria-label={t("Your overview")}>
          <section className="spd-card spd-wallets">
            <div className="spd-card-head">
              <div>
                <h2 className="spd-card-title">{t("My wallets")}</h2>
                <p className="spd-card-sub">
                  {t("Balances across your wallets")}
                </p>
              </div>

              <Link to="/wallets" className="spd-link">
                {t("Manage")}
              </Link>
            </div>

            {isWalletsLoading && (
              <div className="spd-empty spd-empty--sm">
                <RefreshCw size={18} className="sp-loading-icon" />
              </div>
            )}

            {!isWalletsLoading && isWalletsError && (
              <div className="spd-empty spd-empty--sm">
                <strong>{t("Wallets unavailable")}</strong>
                <button
                  type="button"
                  className="spd-refresh"
                  onClick={() => void refreshWallets()}
                >
                  {t("Retry")}
                </button>
              </div>
            )}

            {!isWalletsLoading && !isWalletsError && walletRows.length === 0 && (
              <div className="spd-empty spd-empty--sm">
                <Wallet size={20} strokeWidth={1.7} />
                <strong>{t("No wallets yet")}</strong>
                <Link to="/wallets" className="spd-link">
                  {t("Create a wallet")}
                </Link>
              </div>
            )}

            {!isWalletsLoading &&
              !isWalletsError &&
              walletRows.map((wallet) => (
                <Link
                  to={`/wallets/${wallet.id}`}
                  className="spd-wallet"
                  key={wallet.id}
                >
                  <span className="spd-wallet-icon">
                    <Wallet size={15} strokeWidth={1.9} />
                  </span>
                  <span className="spd-wallet-main">
                    <span className="spd-wallet-name">{wallet.name}</span>
                    <span className="spd-wallet-meta">
                      {wallet.currency} ·{" "}
                      {t(wallet.status === "ACTIVE" ? "Active" : "Inactive")}
                    </span>
                  </span>
                  <strong className="spd-wallet-value">
                    {formatMoney(wallet.balance, wallet.currency)}
                  </strong>
                </Link>
              ))}
          </section>

          <section className="spd-card spd-goals-card">
            <div className="spd-card-head">
              <div>
                <h2 className="spd-card-title">{t("Savings goals")}</h2>
                <p className="spd-card-sub">{t("Progress toward targets")}</p>
              </div>

              <Link
                to="/savings-goals"
                className="spd-icon-link"
                aria-label={t("Add savings goal")}
              >
                <Plus size={15} strokeWidth={2.2} />
              </Link>
            </div>

            {isGoalsLoading && (
              <div className="spd-empty spd-empty--sm">
                <RefreshCw size={18} className="sp-loading-icon" />
              </div>
            )}

            {!isGoalsLoading && isGoalsError && (
              <div className="spd-empty spd-empty--sm">
                <strong>{t("Goals unavailable")}</strong>
                <button
                  type="button"
                  className="spd-refresh"
                  onClick={() => void refreshGoals()}
                >
                  {t("Retry")}
                </button>
              </div>
            )}

            {!isGoalsLoading && !isGoalsError && upcomingGoals.length === 0 && (
              <div className="spd-empty spd-empty--sm">
                <PiggyBank size={20} strokeWidth={1.7} />
                <strong>{t("No goals yet")}</strong>
                <span>{t("Plan ahead and track your progress.")}</span>
                <Link to="/savings-goals" className="spd-link">
                  {t("Create a goal")}
                </Link>
              </div>
            )}

            {!isGoalsLoading && !isGoalsError && upcomingGoals.length > 0 && (
              <div className="spd-goals">
                {upcomingGoals.map((goal) => {
                  const target = goal.targetDate
                    ? new Date(goal.targetDate)
                    : null;
                  const progress = goalProgress(goal);

                  return (
                    <Link
                      to="/savings-goals"
                      className="spd-goal"
                      key={goal.id}
                    >
                      <span className="spd-goal-date">
                        <strong>
                          {target ? goalDayFormatter.format(target) : "—"}
                        </strong>
                        <span>
                          {target
                            ? goalMonthFormatter.format(target)
                            : t("Anytime")}
                        </span>
                      </span>

                      <span className="spd-goal-main">
                        <span className="spd-goal-top">
                          <strong>{goal.name}</strong>
                          <span>{progress}%</span>
                        </span>

                        <span className="spd-goal-bar">
                          <span
                            className="spd-goal-fill"
                            style={{ width: `${progress}%` }}
                          />
                        </span>

                        <span className="spd-goal-amount">
                          {formatMoney(goal.balance, goal.currency)} /{" "}
                          {formatMoney(goal.targetAmount, goal.currency)}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section className="spd-card spd-activity">
            <div className="spd-card-head">
              <div>
                <h2 className="spd-card-title">{t("Recent activity")}</h2>
                <p className="spd-card-sub">{t("Account updates")}</p>
              </div>

              <Link to="/notifications" className="spd-link">
                {t("Inbox")}
              </Link>
            </div>

            {isNotificationsLoading && (
              <div className="spd-empty spd-empty--sm">
                <RefreshCw size={18} className="sp-loading-icon" />
              </div>
            )}

            {!isNotificationsLoading && isNotificationsError && (
              <div className="spd-empty spd-empty--sm">
                <strong>{t("Messages unavailable")}</strong>
                <Link to="/notifications" className="spd-link">
                  {t("Open inbox")}
                </Link>
              </div>
            )}

            {!isNotificationsLoading &&
              !isNotificationsError &&
              recentActivity.length === 0 && (
                <div className="spd-empty spd-empty--sm">
                  <Bell size={20} strokeWidth={1.7} />
                  <strong>{t("No messages yet")}</strong>
                  <span>{t("Account updates will show up here.")}</span>
                </div>
              )}

            {!isNotificationsLoading &&
              !isNotificationsError &&
              recentActivity.length > 0 && (
                <div className="spd-activity-list">
                  {recentActivity.map((message) => {
                    const Icon = notificationIcon(message.type);

                    return (
                      <Link
                        to="/notifications"
                        className="spd-activity-row"
                        key={message.id}
                      >
                        <span
                          className={`spd-activity-icon is-${message.type.toLowerCase()}`}
                        >
                          <Icon size={15} strokeWidth={1.9} />
                        </span>

                        <span className="spd-activity-body">
                          <strong>{message.title}</strong>
                          <span>
                            {messageDateFormatter.format(
                              new Date(message.createdAt),
                            )}
                          </span>
                        </span>

                        {!message.readAt && (
                          <span
                            className="spd-unread"
                            aria-label={t("Unread")}
                          />
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
          </section>

          {isApiError && (
            <p className="spd-api-note">
              <ShieldCheck size={14} strokeWidth={1.9} />
              {t("Health check failed. Some features may be unavailable.")}
            </p>
          )}
        </aside>
      </div>

      <footer className="spd-footer">
        <span>© {new Date().getFullYear()} SentinelPay</span>
        <span>
          <ShieldCheck size={12} strokeWidth={1.8} />
          {t("Secure financial workspace")}
        </span>
      </footer>
    </div>
  );
}

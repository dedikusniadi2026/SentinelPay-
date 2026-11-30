import { useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Flag,
  RefreshCw,
  Send,
  Wallet,
} from "lucide-react";

import { formatMoney } from "../../lib/money";
import { useSpendingOverview } from "./insights-api";
import "../shared/pages.css";

const dayFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
});

export function InsightsPage() {
  const [days, setDays] = useState(30);
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const { overview, isLoading, isError, refetch } =
    useSpendingOverview(days);

  const currency =
    overview?.currencies.find(
      (entry) => entry.currency === selectedCurrency,
    ) ?? overview?.currencies[0];
  const daily = (overview?.daily ?? []).filter(
    (point) => point.currency === currency?.currency,
  );
  const maxOutflow = daily.reduce((max, point) => {
    const value = Number(point.withdrawals);
    return value > max ? value : max;
  }, 0);

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL INSIGHTS</p>
          <h1 className="sp-page-title">Spending Analytics</h1>
          <p className="sp-page-description">
            Real aggregates from your completed transactions. Nothing is
            estimated or simulated.
          </p>
        </div>

        <div className="pg-header-actions">
          {(overview?.currencies.length ?? 0) > 1 && (
            <select
              className="pg-select"
              value={currency?.currency ?? ""}
              onChange={(event) =>
                setSelectedCurrency(event.target.value)
              }
              aria-label="Currency"
            >
              {overview?.currencies.map((entry) => (
                <option key={entry.currency} value={entry.currency}>
                  {entry.currency}
                </option>
              ))}
            </select>
          )}

          <select
            className="pg-select"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            aria-label="Lookback window"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </select>

          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={isLoading ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>
      </section>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Calculating your spending…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load spending analytics</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && overview && !currency && (
        <div className="pg-empty">
          <BarChart3 size={22} strokeWidth={1.7} />
          <strong>No completed transactions in this window</strong>
          <span>
            Make a deposit, transfer or withdrawal to see analytics here.
          </span>
        </div>
      )}

      {!isLoading && !isError && overview && currency && (
        <>
          <section className="pg-stat-grid">
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--green">
                <ArrowDownLeft size={16} strokeWidth={2} />
              </span>
              <span className="pg-stat-label">Deposits</span>
              <span className="pg-stat-value">
                {formatMoney(currency.deposits, currency.currency)}
              </span>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--amber">
                <ArrowUpRight size={16} strokeWidth={2} />
              </span>
              <span className="pg-stat-label">Withdrawals</span>
              <span className="pg-stat-value">
                {formatMoney(currency.withdrawals, currency.currency)}
              </span>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--violet">
                <Send size={16} strokeWidth={2} />
              </span>
              <span className="pg-stat-label">Internal transfers</span>
              <span className="pg-stat-value">
                {formatMoney(currency.transfers, currency.currency)}
              </span>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--blue">
                <Wallet size={16} strokeWidth={2} />
              </span>
              <span className="pg-stat-label">External net flow</span>
              <span className="pg-stat-value">
                {formatMoney(currency.externalNetFlow, currency.currency)}
              </span>
            </article>
          </section>

          <p className="pg-helper">
            Withdrawal fees paid:{" "}
            {formatMoney(currency.withdrawalFees, currency.currency)} ·
            Average daily outflow:{" "}
            {formatMoney(
              currency.averageDailyOutflow,
              currency.currency,
            )}{" "}
            · Completed transactions: {currency.transactionCount}
          </p>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <CalendarDays size={16} strokeWidth={1.9} /> Daily outflow
              </h2>
              <span className="pg-helper">
                {overview.period.from} → {overview.period.to}
              </span>
            </div>

            {daily.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <span>No daily activity in this window.</span>
              </div>
            ) : (
              <div className="pg-stack">
                {daily.map((point) => {
                  const outflow = Number(point.withdrawals);
                  const width =
                    maxOutflow > 0
                      ? Math.max(2, Math.round((outflow / maxOutflow) * 100))
                      : 0;

                  return (
                    <div key={`${point.date}-${point.currency}`}>
                      <div className="pg-panel-head pg-panel-head--spaced">
                        <span className="pg-helper">
                          {dayFormatter.format(
                            new Date(`${point.date}T00:00:00Z`),
                          )}
                        </span>
                        <span className="pg-helper">
                          {formatMoney(point.withdrawals, point.currency)}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        style={{
                          background: "var(--surface-2)",
                          borderRadius: 999,
                          height: 8,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            background:
                              outflow > 0
                                ? "var(--brand-accent)"
                                : "transparent",
                            height: "100%",
                            width: `${width}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <Send size={16} strokeWidth={1.9} /> Top transfer destinations
              </h2>
            </div>

            {overview.topDestinations.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <span>No completed transfers in this window.</span>
              </div>
            ) : (
              <dl className="pg-detail-list">
                {overview.topDestinations.map((destination) => (
                  <div
                    className="pg-detail-row"
                    key={destination.walletId}
                  >
                    <dt>{destination.walletName}</dt>
                    <dd>
                      {formatMoney(destination.total, destination.currency)} ·{" "}
                      {destination.transferCount} transfer
                      {destination.transferCount === 1 ? "" : "s"}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <Flag size={16} strokeWidth={1.9} /> Risk activity
              </h2>
            </div>
            <dl className="pg-detail-list">
              <div className="pg-detail-row">
                <dt>Busiest day</dt>
                <dd>
                  {overview.busiestDay
                    ? `${overview.busiestDay.date} · ${overview.busiestDay.transactionCount} transactions`
                    : "No activity"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Transactions flagged for review</dt>
                <dd>{overview.flaggedTransactions}</dd>
              </div>
            </dl>
          </section>
        </>
      )}
    </>
  );
}

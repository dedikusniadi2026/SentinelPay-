import {
  AlertCircle,
  ArrowRight,
  Flag,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";

import { useFraudSummary } from "./admin-api";
import { formatAdminDate } from "./admin-format";
import { formatMoney } from "../../lib/money";
import "../shared/pages.css";
import "./admin.css";

export function AdminFraudPage() {
  const { data, isLoading, isError, refetch } = useFraudSummary();

  const statCards = [
    {
      label: "Flagged transactions",
      value: data?.reviewCounts.flagged,
      icon: Flag,
      tone: "amber",
    },
    {
      label: "Awaiting review",
      value: data?.reviewCounts.unreviewed,
      icon: ShieldAlert,
      tone: "violet",
    },
    {
      label: "Failed sign-ins · 24h",
      value: data?.riskCounts.failedSignIns24h,
      icon: LogIn,
      tone: "blue",
    },
    {
      label: "Blocked sign-ins · 24h",
      value: data?.riskCounts.blockedSignIns24h,
      icon: ShieldCheck,
      tone: "green",
    },
  ];

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">RISK OPERATIONS</p>
          <h1 className="sp-page-title">Fraud & Risk Monitoring</h1>
          <p className="sp-page-description">
            Flagged transfers, review backlog and authentication risk signals
            in one place.
          </p>
        </div>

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
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        This view is read-only. Open a transfer to clear or flag it; every
        review action is recorded in the audit log.
      </p>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading risk signals…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load risk data</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && data && (
        <>
          <section className="pg-stat-grid">
            {statCards.map(({ label, value, icon: Icon, tone }) => (
              <article key={label} className="pg-stat-card">
                <span className={`pg-stat-icon pg-stat-icon--${tone}`}>
                  <Icon size={16} strokeWidth={1.9} />
                </span>
                <span className="pg-stat-label">{label}</span>
                <strong className="pg-stat-value">{value ?? "—"}</strong>
              </article>
            ))}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Flagged transfer queue</h2>
              <span className="pg-note">
                {data.flaggedTransactions.length} shown
              </span>
            </div>

            {data.flaggedTransactions.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <Flag size={20} strokeWidth={1.7} />
                <span>No transfers are currently flagged.</span>
              </div>
            ) : (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th scope="col">Transfer</th>
                      <th scope="col">Account</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Note</th>
                      <th scope="col">Flagged at</th>
                      <th scope="col">
                        <span className="pg-visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.flaggedTransactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td>
                          <strong className="pg-table-mono">
                            {transaction.reference}
                          </strong>
                          <span className="pg-table-sub">
                            {transaction.type}
                          </span>
                        </td>
                        <td>{transaction.userEmail}</td>
                        <td className="pg-table-amount">
                          {formatMoney(
                            transaction.amount,
                            transaction.currency,
                          )}
                        </td>
                        <td className="pg-table-sub">
                          {transaction.reviewNote ?? "—"}
                        </td>
                        <td className="pg-table-date">
                          {formatAdminDate(transaction.reviewedAt)}
                        </td>
                        <td className="pg-table-action">
                          <Link
                            to={`/admin/transactions/${transaction.id}`}
                            className="sp-text-link"
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <Link to="/admin/transactions" className="sp-text-link">
              Open transfer monitor
              <ArrowRight size={12} strokeWidth={2} />
            </Link>
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                Authentication risk · last 7 days
              </h2>
              <span className="pg-note">
                {data.riskCounts.riskEvents24h} in the last 24h
              </span>
            </div>

            {data.riskEvents.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <ShieldCheck size={20} strokeWidth={1.7} />
                <span>No risk events recorded in the last 7 days.</span>
              </div>
            ) : (
              <ul className="pg-activity-list">
                {data.riskEvents.map((event) => (
                  <li key={event.id}>
                    <div className="pg-activity-row">
                      <span className="ap-event-type is-warning">
                        {event.eventType}
                      </span>
                      <span className="pg-activity-main">
                        <strong>{event.identifier ?? "Unknown identity"}</strong>
                        <span>{formatAdminDate(event.createdAt)}</span>
                      </span>
                      <span className="pg-session-meta">
                        {event.ipAddress ?? "no IP"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

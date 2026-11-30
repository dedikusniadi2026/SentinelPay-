import { useState } from "react";
import {
  Activity,
  AlertCircle,
  Clock,
  Database,
  RefreshCw,
  ServerCog,
  Timer,
  TriangleAlert,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import {
  useFailedAttempts,
  useMetricsSnapshot,
  useRuntimeStatus,
} from "./admin-compliance-api";
import { formatAdminDate } from "./admin-format";
import "../shared/pages.css";
import "./admin.css";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";

  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes;
  let unit = 0;

  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }

  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatDuration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m`;
}

export function AdminOperationsPage() {
  const { user } = useAuth();
  const canViewInfra = can(user, "system:read");
  const canViewAttempts = can(user, "transactions:read");
  const [code, setCode] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);

  const metrics = useMetricsSnapshot(canViewInfra);
  const runtime = useRuntimeStatus(canViewInfra);
  const attempts = useFailedAttempts(
    {
      code: code.trim() || undefined,
      q: search.trim() || undefined,
      page,
      pageSize: 25,
    },
  );

  const requests = metrics.metrics?.requests;
  const statusEntries = Object.entries(requests?.byStatusClass ?? {});
  const methodEntries = Object.entries(requests?.byMethod ?? {});

  async function refreshAll() {
    setFeedback(null);

    try {
      await Promise.all([
        metrics.refetch(),
        runtime.refetch(),
        attempts.refetch(),
      ]);
    } catch (error) {
      setFeedback(
        getApiErrorMessage(error, "Unable to refresh operational data."),
      );
    }
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">OPERATIONS</p>
          <h1 className="sp-page-title">Operations & Monitoring</h1>
          <p className="sp-page-description">
            In-process request metrics, runtime dependencies and failed money
            movement attempts.
          </p>
        </div>

        <button
          type="button"
          className="sp-button"
          onClick={() => void refreshAll()}
          disabled={
            metrics.isFetching || runtime.isFetching || attempts.isFetching
          }
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={
              metrics.isFetching ? "sp-loading-icon" : undefined
            }
          />
          Refresh
        </button>
      </section>

      <p className="pg-feedback pg-feedback--info">
        <Activity size={15} strokeWidth={2} />
        Metrics are collected per API process and reset when the process
        restarts. No external metrics backend is configured in this
        environment.
      </p>

      {feedback && (
        <div className="pg-feedback pg-feedback--error" role="alert">
          {feedback}
        </div>
      )}

      {metrics.metrics && requests && (
        <>
          <section className="pg-stat-grid">
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--blue">
                <Activity size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Requests handled</span>
              <strong className="pg-stat-value">{requests.total}</strong>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--green">
                <Timer size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Average latency</span>
              <strong className="pg-stat-value">
                {requests.averageDurationMs} ms
              </strong>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--red">
                <TriangleAlert size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Server errors (5xx)</span>
              <strong className="pg-stat-value">
                {requests.byStatusClass["5xx"] ?? 0}
              </strong>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--violet">
                <Clock size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Process uptime</span>
              <strong className="pg-stat-value">
                {formatDuration(metrics.metrics.uptimeSeconds)}
              </strong>
            </article>
          </section>

          <div className="pg-grid-2">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Response classes</h2>
                <span className="pg-note">
                  {requests.inFlight} in flight
                </span>
              </div>
              <dl className="pg-detail-list">
                {statusEntries.map(([statusClass, count]) => (
                  <div className="pg-detail-row" key={statusClass}>
                    <dt>{statusClass}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>

              <h3 className="pg-panel-title">By method</h3>
              <dl className="pg-detail-list">
                {methodEntries.length === 0 && (
                  <div className="pg-detail-row">
                    <dt>No requests recorded yet</dt>
                    <dd>—</dd>
                  </div>
                )}
                {methodEntries.map(([method, count]) => (
                  <div className="pg-detail-row" key={method}>
                    <dt>{method}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Runtime</h2>
                <ServerCog size={17} strokeWidth={1.9} />
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Heap used</dt>
                  <dd>{formatBytes(metrics.metrics.process.heapUsedBytes)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Resident memory</dt>
                  <dd>{formatBytes(metrics.metrics.process.rssBytes)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Metrics since</dt>
                  <dd>{formatAdminDate(metrics.metrics.startedAt)}</dd>
                </div>
              </dl>

              {runtime.status && (
                <>
                  <h3 className="pg-panel-title">Database pool</h3>
                  <dl className="pg-detail-list">
                    <div className="pg-detail-row">
                      <dt>Total connections</dt>
                      <dd>{runtime.status.databasePool.total}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>Idle</dt>
                      <dd>{runtime.status.databasePool.idle}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>Waiting</dt>
                      <dd>{runtime.status.databasePool.waiting}</dd>
                    </div>
                  </dl>

                  <h3 className="pg-panel-title">Background jobs</h3>
                  <p className="pg-note">
                    <Database size={13} strokeWidth={1.9} aria-hidden="true" />{" "}
                    {runtime.status.backgroundJobs.runnerConfigured
                      ? "Queue workers are configured."
                      : runtime.status.backgroundJobs.note}
                  </p>
                </>
              )}

              {runtime.isLoading && (
                <div className="pg-empty pg-empty--compact">
                  <RefreshCw size={18} className="sp-loading-icon" />
                  <span>Loading runtime status…</span>
                </div>
              )}

              {runtime.isError && (
                <div className="pg-empty pg-empty--compact">
                  <AlertCircle size={20} strokeWidth={1.8} />
                  <span>Unable to load runtime status.</span>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {!canViewInfra && (
        <p className="pg-feedback pg-feedback--info">
          <ServerCog size={15} strokeWidth={2} />
          In-process metrics and runtime details require the system:read
          permission. Failed attempt monitoring is shown below.
        </p>
      )}

      {canViewAttempts && (
        <section className="pg-panel">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title">Failed money movements</h2>
          <span className="pg-note">{attempts.total} recorded</span>
        </div>

        <p className="pg-helper">
          Failed transfers and withdrawals are recorded with their error code so
          operations can spot repeated or suspicious failures.
        </p>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="attempt-code">
              Error code
            </label>
            <input
              id="attempt-code"
              className="pg-input"
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setPage(1);
              }}
              placeholder="e.g. INSUFFICIENT_FUNDS"
            />
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="attempt-search">
              Search
            </label>
            <input
              id="attempt-search"
              className="pg-input"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Email or message"
            />
          </div>
        </div>

        {attempts.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading failed attempts…</span>
          </div>
        )}

        {!attempts.isLoading && attempts.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load failed attempts.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void attempts.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!attempts.isLoading && !attempts.isError && attempts.items.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <TriangleAlert size={20} strokeWidth={1.7} />
            <span>No failed attempts match these filters.</span>
          </div>
        )}

        {!attempts.isLoading && !attempts.isError && attempts.items.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Type</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Wallet</th>
                  <th scope="col">Failure</th>
                </tr>
              </thead>
              <tbody>
                {attempts.items.map((row) => (
                  <tr key={row.id}>
                    <td className="pg-table-date">
                      {formatAdminDate(row.createdAt)}
                    </td>
                    <td>{row.email ?? "Unknown"}</td>
                    <td className="pg-table-sub">{row.type}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                    <td className="pg-table-sub">
                      {row.walletName ?? "—"}
                    </td>
                    <td>
                      <strong className="pg-table-mono">
                        {row.failureCode}
                      </strong>
                      <span className="pg-table-sub">
                        {row.failureMessage}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {attempts.totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              Previous
            </button>
            <span className="pg-helper">
              Page {attempts.page} of {attempts.totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(attempts.totalPages, current + 1),
                )
              }
              disabled={page >= attempts.totalPages}
            >
              Next
            </button>
          </div>
        )}
        </section>
      )}
    </>
  );
}

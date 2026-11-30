import { useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Layers,
  RefreshCw,
  RotateCcw,
  Workflow,
} from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate, formatUptime } from "./admin-format";
import {
  useDeliveryJobs,
  useJobQueues,
  useJobsOverview,
  useOutboxJobs,
  useRetryDeliveryJob,
  useRetryOutboxJob,
  type DeliveryJobQuery,
  type DeliveryStatus,
  type OutboxJobQuery,
  type OutboxStatus,
} from "./admin-jobs-api";

type TabKey = "queues" | "outbox" | "deliveries";

const TABS: { key: TabKey; label: string }[] = [
  { key: "queues", label: "Queues" },
  { key: "outbox", label: "Outbox jobs" },
  { key: "deliveries", label: "Webhook deliveries" },
];

const STATUS_TONE: Record<string, string> = {
  PENDING: "neutral",
  PUBLISHING: "neutral",
  DELIVERING: "neutral",
  PUBLISHED: "positive",
  DELIVERED: "positive",
  FAILED: "negative",
  DEAD_LETTER: "negative",
};

function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`pg-badge pg-badge--${STATUS_TONE[value] ?? "neutral"}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}

export function AdminJobsPage() {
  const { user } = useAuth();
  const canRetry = can(user, "jobs:retry");

  const [tab, setTab] = useState<TabKey>("queues");
  const [outboxQuery, setOutboxQuery] = useState<OutboxJobQuery>({
    page: 1,
    pageSize: 20,
  });
  const [deliveryQuery, setDeliveryQuery] = useState<DeliveryJobQuery>({
    page: 1,
    pageSize: 20,
  });

  const overview = useJobsOverview();
  const queues = useJobQueues();
  const outbox = useOutboxJobs(outboxQuery);
  const deliveries = useDeliveryJobs(deliveryQuery);
  const retryOutbox = useRetryOutboxJob();
  const retryDelivery = useRetryDeliveryJob();

  const data = overview.data;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">PLATFORM OPERATIONS</p>
          <h1 className="sp-page-title">Background jobs &amp; queues</h1>
          <p className="sp-page-description">
            The transactional outbox and webhook delivery backlog, backed by
            their real tables. Retries are queued for the standalone worker.
          </p>
        </div>
        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => {
              void overview.refetch();
              void queues.refetch();
              void outbox.refetch();
              void deliveries.refetch();
            }}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={overview.isFetching ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>
      </section>

      {overview.isPending && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading queue health…</span>
        </div>
      )}

      {overview.isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load queue health</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void overview.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          <section className="pg-stat-grid">
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--green">
                <Workflow size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Queue status</span>
              <strong className="pg-stat-value">
                <span
                  className={`pg-badge pg-badge--${
                    data.status === "ok" ? "positive" : "negative"
                  }`}
                >
                  {data.status}
                </span>
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--amber">
                <Layers size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Pending outbox events</span>
              <strong className="pg-stat-value">
                {data.outbox.pendingEvents}
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--violet">
                <AlertCircle size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Retryable jobs</span>
              <strong className="pg-stat-value">{data.retryable}</strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--blue">
                <RefreshCw size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Oldest pending age</span>
              <strong className="pg-stat-value">
                {formatUptime(data.outbox.oldestPendingAgeSeconds)}
              </strong>
            </article>
          </section>

          <div className="pg-tabs" role="tablist" aria-label="Job sections">
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`pg-tab${tab === key ? " is-active" : ""}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "queues" && (
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Queues</h2>
                <span className="pg-note">
                  Read {formatAdminDate(data.generatedAt)}
                </span>
              </div>

              {queues.isPending && (
                <div className="pg-empty pg-empty--compact">
                  <RefreshCw size={18} className="sp-loading-icon" />
                  <span>Loading queues…</span>
                </div>
              )}

              {queues.isError && (
                <div className="pg-empty pg-empty--compact">
                  <AlertCircle size={18} strokeWidth={1.8} />
                  <span>Unable to load queues.</span>
                  <button
                    type="button"
                    className="sp-button"
                    onClick={() => void queues.refetch()}
                  >
                    Try again
                  </button>
                </div>
              )}

              {queues.data && (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th>Queue</th>
                        <th>Pending</th>
                        <th>Active</th>
                        <th>Completed</th>
                        <th>Failed</th>
                        <th>Dead letter</th>
                        <th>Oldest pending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queues.data.queues.map((queue) => (
                        <tr key={queue.name}>
                          <td className="pg-table-main">
                            {queue.label}
                            <span className="pg-table-sub">
                              {queue.description}
                            </span>
                          </td>
                          <td>{queue.pending}</td>
                          <td>{queue.active}</td>
                          <td>{queue.completed}</td>
                          <td>{queue.failed}</td>
                          <td>{queue.deadLetter}</td>
                          <td>
                            {formatUptime(queue.oldestPendingAgeSeconds)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "outbox" && (
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Outbox jobs</h2>
                <label className="pg-filter">
                  <span className="pg-label">Status</span>
                  <select
                    className="pg-select"
                    value={outboxQuery.status ?? ""}
                    onChange={(event) =>
                      setOutboxQuery((current) => ({
                        ...current,
                        status: (event.target.value || undefined) as
                          | OutboxStatus
                          | undefined,
                        page: 1,
                      }))
                    }
                  >
                    <option value="">All statuses</option>
                    {(
                      [
                        "PENDING",
                        "PUBLISHING",
                        "PUBLISHED",
                        "FAILED",
                        "DEAD_LETTER",
                      ] as OutboxStatus[]
                    ).map((status) => (
                      <option key={status} value={status}>
                        {status.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {outbox.isLoading && (
                <div className="pg-empty pg-empty--compact">
                  <RefreshCw size={18} className="sp-loading-icon" />
                  <span>Loading outbox jobs…</span>
                </div>
              )}

              {outbox.isError && (
                <div className="pg-empty pg-empty--compact">
                  <AlertCircle size={18} strokeWidth={1.8} />
                  <span>Unable to load outbox jobs.</span>
                  <button
                    type="button"
                    className="sp-button"
                    onClick={() => void outbox.refetch()}
                  >
                    Try again
                  </button>
                </div>
              )}

              {!outbox.isLoading &&
                !outbox.isError &&
                outbox.items.length === 0 && (
                  <div className="pg-empty pg-empty--compact">
                    <Layers size={18} strokeWidth={1.8} />
                    <span>No outbox jobs match this filter.</span>
                  </div>
                )}

              {outbox.items.length > 0 && (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th>Created</th>
                        <th>Event</th>
                        <th>Aggregate</th>
                        <th>Status</th>
                        <th>Attempts</th>
                        <th>Last error</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {outbox.items.map((job) => (
                        <tr key={job.id}>
                          <td>{formatAdminDate(job.createdAt)}</td>
                          <td className="pg-table-main">
                            {job.eventType}
                            <span className="pg-table-sub">
                              v{job.eventVersion}
                            </span>
                          </td>
                          <td>
                            {job.aggregateType}
                            <span className="pg-table-sub">
                              {job.aggregateId}
                            </span>
                          </td>
                          <td>
                            <StatusBadge value={job.status} />
                          </td>
                          <td>{job.attempts}</td>
                          <td className="pg-table-sub">
                            {job.lastError ?? "—"}
                          </td>
                          <td>
                            {canRetry && job.retryable ? (
                              <button
                                type="button"
                                className="sp-button"
                                disabled={
                                  retryOutbox.isPending &&
                                  retryOutbox.variables === job.id
                                }
                                onClick={() =>
                                  retryOutbox.mutate(job.id)
                                }
                              >
                                <RotateCcw size={14} strokeWidth={2} />
                                Retry
                              </button>
                            ) : (
                              <span className="pg-table-sub">
                                {job.retryable ? "Requires jobs:retry" : "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {outbox.items.length > 0 && (
                <div
                  className="pg-header-actions"
                  role="navigation"
                  aria-label="Outbox pagination"
                >
                  <button
                    type="button"
                    className="sp-button"
                    disabled={outbox.page <= 1 || outbox.isFetching}
                    onClick={() =>
                      setOutboxQuery((current) => ({
                        ...current,
                        page: Math.max(1, (current.page ?? 1) - 1),
                      }))
                    }
                  >
                    <ChevronLeft size={15} strokeWidth={2} />
                    Previous
                  </button>
                  <span className="pg-note">
                    Page {outbox.page} of {outbox.totalPages} · {outbox.total}{" "}
                    jobs
                  </span>
                  <button
                    type="button"
                    className="sp-button"
                    disabled={
                      outbox.page >= outbox.totalPages || outbox.isFetching
                    }
                    onClick={() =>
                      setOutboxQuery((current) => ({
                        ...current,
                        page: Math.min(
                          outbox.totalPages,
                          (current.page ?? 1) + 1,
                        ),
                      }))
                    }
                  >
                    Next
                    <ChevronRight size={15} strokeWidth={2} />
                  </button>
                </div>
              )}

              {retryOutbox.isError && (
                <p className="pg-feedback pg-feedback--error" role="alert">
                  {getApiErrorMessage(retryOutbox.error)}
                </p>
              )}
            </section>
          )}

          {tab === "deliveries" && (
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Webhook deliveries</h2>
                <label className="pg-filter">
                  <span className="pg-label">Status</span>
                  <select
                    className="pg-select"
                    value={deliveryQuery.status ?? ""}
                    onChange={(event) =>
                      setDeliveryQuery((current) => ({
                        ...current,
                        status: (event.target.value || undefined) as
                          | DeliveryStatus
                          | undefined,
                        page: 1,
                      }))
                    }
                  >
                    <option value="">All statuses</option>
                    {(
                      [
                        "PENDING",
                        "DELIVERING",
                        "DELIVERED",
                        "FAILED",
                        "DEAD_LETTER",
                      ] as DeliveryStatus[]
                    ).map((status) => (
                      <option key={status} value={status}>
                        {status.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {deliveries.isLoading && (
                <div className="pg-empty pg-empty--compact">
                  <RefreshCw size={18} className="sp-loading-icon" />
                  <span>Loading deliveries…</span>
                </div>
              )}

              {deliveries.isError && (
                <div className="pg-empty pg-empty--compact">
                  <AlertCircle size={18} strokeWidth={1.8} />
                  <span>Unable to load webhook deliveries.</span>
                  <button
                    type="button"
                    className="sp-button"
                    onClick={() => void deliveries.refetch()}
                  >
                    Try again
                  </button>
                </div>
              )}

              {!deliveries.isLoading &&
                !deliveries.isError &&
                deliveries.items.length === 0 && (
                  <div className="pg-empty pg-empty--compact">
                    <Workflow size={18} strokeWidth={1.8} />
                    <span>No webhook deliveries match this filter.</span>
                  </div>
                )}

              {deliveries.items.length > 0 && (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th>Created</th>
                        <th>Endpoint</th>
                        <th>Event</th>
                        <th>Status</th>
                        <th>Attempts</th>
                        <th>Response</th>
                        <th>Next attempt</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {deliveries.items.map((job) => (
                        <tr key={job.id}>
                          <td>{formatAdminDate(job.createdAt)}</td>
                          <td className="pg-table-main">
                            {job.endpointLabel}
                          </td>
                          <td>
                            {job.eventType}
                            <span className="pg-table-sub">
                              v{job.eventVersion}
                            </span>
                          </td>
                          <td>
                            <StatusBadge value={job.status} />
                          </td>
                          <td>{job.attempts}</td>
                          <td>{job.responseStatus ?? "—"}</td>
                          <td>{formatAdminDate(job.nextAttemptAt)}</td>
                          <td>
                            {canRetry && job.retryable ? (
                              <button
                                type="button"
                                className="sp-button"
                                disabled={
                                  retryDelivery.isPending &&
                                  retryDelivery.variables === job.id
                                }
                                onClick={() =>
                                  retryDelivery.mutate(job.id)
                                }
                              >
                                <RotateCcw size={14} strokeWidth={2} />
                                Retry
                              </button>
                            ) : (
                              <span className="pg-table-sub">
                                {job.retryable ? "Requires jobs:retry" : "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {deliveries.items.length > 0 && (
                <div
                  className="pg-header-actions"
                  role="navigation"
                  aria-label="Delivery pagination"
                >
                  <button
                    type="button"
                    className="sp-button"
                    disabled={deliveries.page <= 1 || deliveries.isFetching}
                    onClick={() =>
                      setDeliveryQuery((current) => ({
                        ...current,
                        page: Math.max(1, (current.page ?? 1) - 1),
                      }))
                    }
                  >
                    <ChevronLeft size={15} strokeWidth={2} />
                    Previous
                  </button>
                  <span className="pg-note">
                    Page {deliveries.page} of {deliveries.totalPages} ·{" "}
                    {deliveries.total} deliveries
                  </span>
                  <button
                    type="button"
                    className="sp-button"
                    disabled={
                      deliveries.page >= deliveries.totalPages ||
                      deliveries.isFetching
                    }
                    onClick={() =>
                      setDeliveryQuery((current) => ({
                        ...current,
                        page: Math.min(
                          deliveries.totalPages,
                          (current.page ?? 1) + 1,
                        ),
                      }))
                    }
                  >
                    Next
                    <ChevronRight size={15} strokeWidth={2} />
                  </button>
                </div>
              )}

              {retryDelivery.isError && (
                <p className="pg-feedback pg-feedback--error" role="alert">
                  {getApiErrorMessage(retryDelivery.error)}
                </p>
              )}
            </section>
          )}

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Worker</h2>
            </div>
            <p className="pg-note">{data.runner.note}</p>
            <dl className="pg-detail-list">
              <div className="pg-detail-row">
                <dt>Last outbox event</dt>
                <dd>
                  {data.activity.lastEventAt
                    ? formatAdminDate(data.activity.lastEventAt)
                    : "No events recorded"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Last delivery update</dt>
                <dd>
                  {data.activity.lastDeliveryAt
                    ? formatAdminDate(data.activity.lastDeliveryAt)
                    : "No deliveries recorded"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Active webhook endpoints</dt>
                <dd>{data.outbox.activeEndpoints}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Delivered · last 24h</dt>
                <dd>{data.deliveries.deliveredLast24Hours}</dd>
              </div>
            </dl>
          </section>
        </>
      )}
    </>
  );
}

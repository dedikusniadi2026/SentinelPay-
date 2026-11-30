import {
  AlertCircle,
  Activity,
  Database,
  Eye,
  Gauge,
  RefreshCw,
  Server,
} from "lucide-react";

import {
  formatAdminDate,
  formatBytes,
  formatUptime,
} from "./admin-format";
import {
  useInfrastructureMetrics,
  useInfrastructureOverview,
  useInfrastructureServices,
  useObservabilityExporters,
} from "./admin-infrastructure-api";

function statusTone(status: string): "positive" | "negative" | "neutral" {
  if (status === "ok") return "positive";
  if (status === "error") return "negative";

  return "neutral";
}

export function AdminInfrastructurePage() {
  const overview = useInfrastructureOverview();
  const services = useInfrastructureServices();
  const exporters = useObservabilityExporters();
  const metrics = useInfrastructureMetrics();

  function refreshAll() {
    void overview.refetch();
    void services.refetch();
    void exporters.refetch();
    void metrics.refetch();
  }

  const data = overview.data;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">PLATFORM OPERATIONS</p>
          <h1 className="sp-page-title">Infrastructure &amp; observability</h1>
          <p className="sp-page-description">
            Live dependency checks, process metrics and telemetry interfaces.
            Nothing on this page reports data that was not measured by the
            running API.
          </p>
        </div>
        <div className="pg-header-actions">
          <button type="button" className="sp-button" onClick={refreshAll}>
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={overview.isFetching ? "sp-loading-icon" : undefined}
            />
            Re-check
          </button>
        </div>
      </section>

      {overview.isPending && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Checking infrastructure…</span>
        </div>
      )}

      {overview.isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load infrastructure status</strong>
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
                <Activity size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Platform status</span>
              <strong className="pg-stat-value">
                <span
                  className={`pg-badge pg-badge--${statusTone(data.status)}`}
                >
                  {data.status}
                </span>
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--blue">
                <Server size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Process uptime</span>
              <strong className="pg-stat-value">
                {formatUptime(data.runtime.uptimeSeconds)}
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--violet">
                <Database size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">PostgreSQL latency</span>
              <strong className="pg-stat-value">
                {data.postgres.latencyMs === null
                  ? "—"
                  : `${data.postgres.latencyMs} ms`}
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--amber">
                <Gauge size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Redis latency</span>
              <strong className="pg-stat-value">
                {data.redis.latencyMs === null
                  ? "—"
                  : `${data.redis.latencyMs} ms`}
              </strong>
            </article>
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Services</h2>
              <span className="pg-note">
                Checked {formatAdminDate(data.checkedAt)}
              </span>
            </div>

            {services.isPending && (
              <div className="pg-empty pg-empty--compact">
                <RefreshCw size={18} className="sp-loading-icon" />
                <span>Loading service checks…</span>
              </div>
            )}

            {services.isError && (
              <div className="pg-empty pg-empty--compact">
                <AlertCircle size={18} strokeWidth={1.8} />
                <span>Unable to load service checks.</span>
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => void services.refetch()}
                >
                  Try again
                </button>
              </div>
            )}

            {services.data && (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Kind</th>
                      <th>Status</th>
                      <th>Detail</th>
                      <th>Checked by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {services.data.services.map((service) => (
                      <tr key={service.name}>
                        <td className="pg-table-main">
                          {service.name}
                          {service.note && (
                            <span className="pg-table-sub">{service.note}</span>
                          )}
                        </td>
                        <td>{service.kind}</td>
                        <td>
                          <span
                            className={`pg-badge pg-badge--${statusTone(
                              service.status,
                            )}`}
                          >
                            {service.status}
                          </span>
                        </td>
                        <td>{service.detail}</td>
                        <td className="pg-table-sub">{service.checkedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="pg-grid-2">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">PostgreSQL</h2>
                <span
                  className={`pg-badge pg-badge--${statusTone(
                    data.postgres.status,
                  )}`}
                >
                  {data.postgres.status}
                </span>
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Version</dt>
                  <dd>{data.postgres.version ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Database size</dt>
                  <dd>{formatBytes(data.postgres.databaseSizeBytes)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Active connections</dt>
                  <dd>{data.postgres.activeConnections ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Applied migrations</dt>
                  <dd>{data.postgres.appliedMigrations ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Pool · total / idle / waiting</dt>
                  <dd>
                    {data.postgres.pool.total} / {data.postgres.pool.idle} /{" "}
                    {data.postgres.pool.waiting}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Redis</h2>
                <span
                  className={`pg-badge pg-badge--${statusTone(
                    data.redis.status,
                  )}`}
                >
                  {data.redis.status}
                </span>
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Version</dt>
                  <dd>{data.redis.version ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Used memory</dt>
                  <dd>{data.redis.usedMemory ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Connected clients</dt>
                  <dd>{data.redis.connectedClients ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Uptime</dt>
                  <dd>{formatUptime(data.redis.uptimeSeconds)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Keys</dt>
                  <dd>{data.redis.keys ?? "—"}</dd>
                </div>
              </dl>
            </section>
          </div>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <Eye size={16} strokeWidth={1.9} /> Telemetry exporters
              </h2>
              <span className="pg-note">
                {exporters.data
                  ? `Read ${formatAdminDate(exporters.data.generatedAt)}`
                  : "Reading interfaces"}
              </span>
            </div>

            {exporters.isPending && (
              <div className="pg-empty pg-empty--compact">
                <RefreshCw size={18} className="sp-loading-icon" />
                <span>Loading exporter interfaces…</span>
              </div>
            )}

            {exporters.isError && (
              <div className="pg-empty pg-empty--compact">
                <AlertCircle size={18} strokeWidth={1.8} />
                <span>Unable to load exporter interfaces.</span>
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => void exporters.refetch()}
                >
                  Try again
                </button>
              </div>
            )}

            {exporters.data && (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>Exporter</th>
                      <th>Configured</th>
                      <th>Connected</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exporters.data.exporters.map((exporter) => (
                      <tr key={exporter.name}>
                        <td className="pg-table-main">{exporter.name}</td>
                        <td>
                          <span
                            className={`pg-badge pg-badge--${
                              exporter.configured ? "positive" : "neutral"
                            }`}
                          >
                            {exporter.configured ? "Configured" : "Not configured"}
                          </span>
                        </td>
                        <td>
                          <span className="pg-badge pg-badge--negative">
                            Not connected
                          </span>
                        </td>
                        <td className="pg-table-sub">{exporter.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="pg-note">
              Configured means the related environment variable is present. It
              does not mean telemetry is being shipped; no exporter is started
              by this application.
            </p>
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">In-process metrics</h2>
              <span className="pg-note">
                Since {metrics.data ? formatAdminDate(metrics.data.startedAt) : "—"}
              </span>
            </div>

            {metrics.isPending && (
              <div className="pg-empty pg-empty--compact">
                <RefreshCw size={18} className="sp-loading-icon" />
                <span>Loading metrics…</span>
              </div>
            )}

            {metrics.isError && (
              <div className="pg-empty pg-empty--compact">
                <AlertCircle size={18} strokeWidth={1.8} />
                <span>Unable to load metrics.</span>
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => void metrics.refetch()}
                >
                  Try again
                </button>
              </div>
            )}

            {metrics.data && (
              <div className="pg-grid-2">
                <dl className="pg-detail-list">
                  <div className="pg-detail-row">
                    <dt>Requests</dt>
                    <dd>{metrics.data.requests.total}</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>In flight</dt>
                    <dd>{metrics.data.requests.inFlight}</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Average duration</dt>
                    <dd>{metrics.data.requests.averageDurationMs} ms</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>RSS</dt>
                    <dd>{formatBytes(metrics.data.process.rssBytes)}</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Heap used</dt>
                    <dd>{formatBytes(metrics.data.process.heapUsedBytes)}</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Process uptime</dt>
                    <dd>{formatUptime(metrics.data.uptimeSeconds)}</dd>
                  </div>
                </dl>

                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th>Status class</th>
                        <th>Requests</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(metrics.data.requests.byStatusClass).map(
                        ([statusClass, count]) => (
                          <tr key={statusClass}>
                            <td className="pg-table-main">{statusClass}</td>
                            <td>{count}</td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Background work</h2>
            </div>
            <dl className="pg-detail-list">
              <div className="pg-detail-row">
                <dt>Pending outbox events</dt>
                <dd>{data.backgroundWork.pending ?? "—"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Failed events</dt>
                <dd>{data.backgroundWork.failed ?? "—"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Dead-letter events</dt>
                <dd>{data.backgroundWork.deadLetter ?? "—"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Last published</dt>
                <dd>
                  {data.backgroundWork.lastPublishedAt
                    ? formatAdminDate(data.backgroundWork.lastPublishedAt)
                    : "No published events recorded"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Oldest pending age</dt>
                <dd>
                  {data.backgroundWork.oldestPendingAgeSeconds === null
                    ? "—"
                    : formatUptime(
                        data.backgroundWork.oldestPendingAgeSeconds,
                      )}
                </dd>
              </div>
            </dl>
            <p className="pg-note">{data.backgroundWork.note}</p>
          </section>
        </>
      )}
    </>
  );
}

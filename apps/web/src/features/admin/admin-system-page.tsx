import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  Zap,
} from "lucide-react";

import { formatAdminDate } from "./admin-format";
import { useSystemHealth } from "./admin-reports-api";

function formatBytes(value: string | null): string {
  if (value === null) return "—";

  const bytes = Number(value);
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

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";

  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m`;
}

export function AdminSystemPage() {
  const health = useSystemHealth();
  const data = health.data;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">System health</h1>
          <p className="sp-page-description">
            Live dependency checks for the database, cache and background
            workers.
          </p>
        </div>
      </section>

      <div className="pg-toolbar">
        <span className="pg-note">
          {data
            ? `Checked ${formatAdminDate(data.checkedAt)}`
            : "Checking platform dependencies…"}
        </span>
        <button
          type="button"
          className="sp-button"
          onClick={() => void health.refetch()}
          disabled={health.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={health.isFetching ? "sp-loading-icon" : undefined}
          />
          {health.isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {health.isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load system health</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void health.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                {data.status === "ok"
                  ? "All dependencies operational"
                  : "Degraded dependencies"}
              </h2>
              {data.status === "ok" ? (
                <CheckCircle2 size={18} strokeWidth={1.9} />
              ) : (
                <AlertCircle size={18} strokeWidth={1.9} />
              )}
            </div>
            <p className="pg-note">
              PostgreSQL reports{" "}
              <strong>{data.postgres.status}</strong> and Redis reports{" "}
              <strong>{data.redis.status}</strong>. This view is
              read-only; it does not change platform state.
            </p>
          </section>

          <section className="pg-stat-grid">
            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--blue">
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
              <span className="pg-stat-icon pg-stat-icon--green">
                <Zap size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Redis latency</span>
              <strong className="pg-stat-value">
                {data.redis.latencyMs === null
                  ? "—"
                  : `${data.redis.latencyMs} ms`}
              </strong>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--violet">
                <HardDrive size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">Applied migrations</span>
              <strong className="pg-stat-value">
                {data.postgres.appliedMigrations ?? "—"}
              </strong>
            </article>

            <article className="pg-stat-card">
              <span className="pg-stat-icon pg-stat-icon--amber">
                <Clock size={16} strokeWidth={1.9} />
              </span>
              <span className="pg-stat-label">API uptime</span>
              <strong className="pg-stat-value">
                {formatDuration(data.runtime.uptimeSeconds)}
              </strong>
            </article>
          </section>

          <div className="pg-grid-2">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">PostgreSQL</h2>
                <Database size={16} strokeWidth={1.8} />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Status</dt>
                  <dd>{data.postgres.status}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Version</dt>
                  <dd title={data.postgres.version ?? undefined}>
                    {data.postgres.version
                      ? data.postgres.version.split(" ").slice(0, 2).join(" ")
                      : "—"}
                  </dd>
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
                  <dt>Migrations</dt>
                  <dd>{data.postgres.appliedMigrations ?? "—"}</dd>
                </div>
              </dl>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Redis</h2>
                <Server size={16} strokeWidth={1.8} />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Status</dt>
                  <dd>{data.redis.status}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Version</dt>
                  <dd>{data.redis.version ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Memory in use</dt>
                  <dd>{data.redis.usedMemory ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Connected clients</dt>
                  <dd>{data.redis.connectedClients ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Keys</dt>
                  <dd>{data.redis.keys ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Uptime</dt>
                  <dd>{formatDuration(data.redis.uptimeSeconds)}</dd>
                </div>
              </dl>
            </section>
          </div>

          <div className="pg-grid-2">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">API runtime</h2>
                <Server size={16} strokeWidth={1.8} />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Node.js</dt>
                  <dd>{data.runtime.node}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Environment</dt>
                  <dd>{data.runtime.environment}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Service version</dt>
                  <dd>{data.runtime.version ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Resident memory</dt>
                  <dd>{formatBytes(String(data.runtime.rssBytes))}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Uptime</dt>
                  <dd>{formatDuration(data.runtime.uptimeSeconds)}</dd>
                </div>
              </dl>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Background jobs</h2>
                <Clock size={16} strokeWidth={1.8} />
              </div>
              <p className="pg-note">
                {data.backgroundJobs.configured
                  ? "Queue workers are configured."
                  : data.backgroundJobs.note}
              </p>
              <p className="pg-note">
                No job, queue or dead-letter metrics are exposed because this
                deployment does not run a background worker.
              </p>
            </section>
          </div>
        </>
      )}
    </>
  );
}
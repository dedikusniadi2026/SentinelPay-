import { useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router";

import { useAuditLogs } from "./admin-api";
import { formatAdminDate, formatMetadata } from "./admin-format";

const PAGE_SIZE = 25;

const auditActions = [
  { value: "USER_STATUS_CHANGED", label: "User status changed" },
  { value: "USER_ROLE_CHANGED", label: "User role changed" },
  { value: "WALLET_STATUS_CHANGED", label: "Wallet status changed" },
  { value: "TRANSACTION_REVIEWED", label: "Transaction reviewed" },
  { value: "TRANSACTION_REVERSED", label: "Transaction reversed" },
];

function TargetLink({
  type,
  id,
}: {
  type: string | null;
  id: string | null;
}) {
  if (!id) {
    return <span className="pg-table-sub">—</span>;
  }

  const path =
    type === "USER"
      ? `/admin/users/${id}`
      : type === "TRANSACTION"
        ? `/admin/transactions/${id}`
        : null;

  return (
    <span>
      <span className="pg-table-sub">{type ?? "TARGET"}</span>
      {path ? (
        <Link to={path} className="sp-text-link pg-table-mono">
          {id.slice(0, 8).toUpperCase()}
        </Link>
      ) : (
        <span className="pg-table-mono">{id.slice(0, 8).toUpperCase()}</span>
      )}
    </span>
  );
}

export function AdminAuditPage() {
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);

  const {
    items: logs,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAuditLogs({
    action: actionFilter || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">Audit logs</h1>
          <p className="sp-page-description">
            Immutable record of privileged actions taken by administrators and
            system workers.
          </p>
        </div>
      </section>

      <section className="pg-panel">
      <div className="pg-toolbar">
        <label className="pg-filter">
          <span className="pg-label">Action</span>
          <select
            className="pg-select"
            value={actionFilter}
            onChange={(event) => {
              setActionFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All actions</option>
            {auditActions.map((action) => (
              <option key={action.value} value={action.value}>
                {action.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="sp-button"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw size={15} strokeWidth={2} />
          Refresh
        </button>
      </div>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading audit trail…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load the audit trail</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && logs.length === 0 && (
        <div className="pg-empty">
          <ClipboardList size={22} strokeWidth={1.7} />
          <strong>No audit entries</strong>
          <span>Administrative actions will appear here.</span>
        </div>
      )}

      {!isLoading && !isError && logs.length > 0 && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Target</th>
                  <th scope="col">Metadata</th>
                  <th scope="col">IP address</th>
                  <th scope="col">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <strong>{log.action}</strong>
                      <span className="pg-table-sub">
                        {log.id.slice(0, 8).toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {log.actorUserId ? (
                        <Link
                          to={`/admin/users/${log.actorUserId}`}
                          className="sp-text-link pg-table-mono"
                        >
                          {log.actorUserId.slice(0, 8).toUpperCase()}
                        </Link>
                      ) : (
                        <span className="pg-table-sub">System</span>
                      )}
                    </td>
                    <td>
                      <TargetLink type={log.targetType} id={log.targetId} />
                    </td>
                    <td>
                      <span
                        className="pg-metadata pg-table-mono"
                        title={formatMetadata(log.metadata)}
                      >
                        {formatMetadata(log.metadata)}
                      </span>
                    </td>
                    <td className="pg-table-mono">{log.ipAddress ?? "—"}</td>
                    <td className="pg-table-date">
                      {formatAdminDate(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="pg-header-actions"
            role="navigation"
            aria-label="Audit log pagination"
          >
            <button
              type="button"
              className="sp-button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || isFetching}
            >
              <ChevronLeft size={15} strokeWidth={2} />
              Previous
            </button>
            <span className="pg-note">
              Page {page} of {totalPages} · {total} entries
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={page >= totalPages || isFetching}
            >
              Next
              <ChevronRight size={15} strokeWidth={2} />
            </button>
          </div>
        </>
      )}
      </section>
    </>
  );
}

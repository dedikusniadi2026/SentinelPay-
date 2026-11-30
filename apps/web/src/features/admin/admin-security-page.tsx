import { useState } from "react";
import {
  Activity,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router";

import { useSecurityEvents } from "./admin-api";
import { formatAdminDate, formatMetadata } from "./admin-format";

const PAGE_SIZE = 25;

const eventTypes = [
  { value: "LOGIN_SUCCESS", label: "Login success" },
  { value: "LOGIN_FAILED", label: "Login failed" },
  { value: "LOGIN_BLOCKED", label: "Login blocked" },
  { value: "PASSWORD_CHANGED", label: "Password changed" },
  { value: "PASSWORD_RESET_REQUESTED", label: "Password reset requested" },
  { value: "PASSWORD_RESET_COMPLETED", label: "Password reset completed" },
  { value: "EMAIL_VERIFICATION_REQUESTED", label: "Email verification requested" },
  { value: "EMAIL_VERIFIED", label: "Email verified" },
  { value: "ACCOUNT_STATUS_CHANGED", label: "Account status changed" },
  { value: "ROLE_CHANGED", label: "Role changed" },
];

export function AdminSecurityPage() {
  const [eventFilter, setEventFilter] = useState("");
  const [page, setPage] = useState(1);

  const {
    items: events,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useSecurityEvents({
    eventType: eventFilter || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">Security events</h1>
          <p className="sp-page-description">
            Audit sign-in attempts, credential changes and account protection
            activity across the platform.
          </p>
        </div>
      </section>

      <section className="pg-panel">
      <div className="pg-toolbar">
        <label className="pg-filter">
          <span className="pg-label">Event type</span>
          <select
            className="pg-select"
            value={eventFilter}
            onChange={(event) => {
              setEventFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All events</option>
            {eventTypes.map((eventType) => (
              <option key={eventType.value} value={eventType.value}>
                {eventType.label}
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
          <span>Loading security events…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load security events</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && events.length === 0 && (
        <div className="pg-empty">
          <Activity size={22} strokeWidth={1.7} />
          <strong>No security events</strong>
          <span>Authentication and account events will appear here.</span>
        </div>
      )}

      {!isLoading && !isError && events.length > 0 && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Identity</th>
                  <th scope="col">IP address</th>
                  <th scope="col">User agent</th>
                  <th scope="col">Metadata</th>
                  <th scope="col">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <strong>{event.eventType}</strong>
                      <span className="pg-table-sub">
                        {event.id.slice(0, 8).toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {event.userId ? (
                        <Link
                          to={`/admin/users/${event.userId}`}
                          className="sp-text-link pg-table-mono"
                        >
                          {event.identifier ?? event.userId.slice(0, 8)}
                        </Link>
                      ) : (
                        <span className="pg-table-mono">
                          {event.identifier ?? "Unknown"}
                        </span>
                      )}
                    </td>
                    <td className="pg-table-mono">{event.ipAddress ?? "—"}</td>
                    <td>
                      <span
                        className="pg-metadata pg-table-mono"
                        title={event.userAgent ?? undefined}
                      >
                        {event.userAgent ?? "—"}
                      </span>
                    </td>
                    <td>
                      <span
                        className="pg-metadata pg-table-mono"
                        title={formatMetadata(event.metadata)}
                      >
                        {formatMetadata(event.metadata)}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(event.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="pg-header-actions"
            role="navigation"
            aria-label="Security event pagination"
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
              Page {page} of {totalPages} · {total} events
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

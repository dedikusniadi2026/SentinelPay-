import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import type {
  PrivacyRequestStatus,
  PrivacyRequestType,
} from "../privacy/privacy-api";
import {
  useAccessLogs,
  useAdminPrivacyRequests,
  useDecideErasure,
  usePrivacySummary,
  useRetentionPolicies,
  useRunRetention,
  type AdminPrivacyRequestRow,
  type RetentionRunResponse,
} from "./admin-privacy-api";
import "../shared/pages.css";
import "./admin.css";

function requestStatusTone(
  status: PrivacyRequestStatus,
): "positive" | "negative" | "neutral" {
  if (status === "COMPLETED") return "positive";
  if (status === "REJECTED") return "negative";
  return "neutral";
}

export function AdminPrivacyPage() {
  const { user } = useAuth();
  const { t, formatDateTime } = useI18n();
  const canManage = can(user, "privacy:manage");

  const summary = usePrivacySummary();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<
    PrivacyRequestStatus | ""
  >("");
  const [typeFilter, setTypeFilter] = useState<PrivacyRequestType | "">(
    "ERASURE",
  );
  const requests = useAdminPrivacyRequests({
    page,
    pageSize: 10,
    status: statusFilter || undefined,
    type: typeFilter || undefined,
  });

  const retention = useRetentionPolicies();
  const runRetention = useRunRetention();
  const [retentionResult, setRetentionResult] =
    useState<RetentionRunResponse | null>(null);
  const [confirmExecute, setConfirmExecute] = useState(false);

  const [selected, setSelected] = useState<AdminPrivacyRequestRow | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [confirmProcess, setConfirmProcess] = useState(false);
  const decide = useDecideErasure();

  const [accessPage, setAccessPage] = useState(1);
  const accessLogs = useAccessLogs(accessPage);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function selectRequest(row: AdminPrivacyRequestRow) {
    setSelected(row);
    setDecisionNote("");
    setConfirmProcess(false);
    setError(null);
  }

  async function handleDecision(action: "PROCESS" | "REJECT") {
    if (!selected) return;
    setError(null);
    setNotice(null);

    try {
      await decide.mutateAsync({
        requestId: selected.id,
        action,
        note: decisionNote.trim(),
      });
      setSelected(null);
      setNotice(
        t(action === "PROCESS" ? "Request processed." : "Request rejected."),
      );
      void requests.refetch();
      void summary.refetch();
    } catch (decisionError) {
      setError(
        getApiErrorMessage(
          decisionError,
          "Unable to record the privacy decision.",
        ),
      );
    }
  }

  async function handleRetention(execute: boolean) {
    setError(null);
    setNotice(null);

    try {
      const result = await runRetention.mutateAsync({ execute });
      setRetentionResult(result);
      setConfirmExecute(false);

      const deleted = result.results.reduce(
        (total, item) => total + item.deleted,
        0,
      );
      setNotice(
        t(
          execute
            ? "Retention executed: {deleted} record(s) removed."
            : "Dry run completed: {deleted} record(s) would be removed.",
          { deleted },
        ),
      );
    } catch (retentionError) {
      setError(
        getApiErrorMessage(
          retentionError,
          "Unable to run retention policies.",
        ),
      );
    }
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">GOVERNANCE</p>
          <h1 className="sp-page-title">{t("Privacy & Retention")}</h1>
          <p className="sp-page-description">
            {t(
              "Data subject requests, retention policy execution and sensitive access evidence.",
            )}
          </p>
        </div>
      </section>

      <div aria-live="polite" role="status">
        {notice && (
          <p className="pg-feedback pg-feedback--success">
            <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
            {notice}
          </p>
        )}
      </div>

      {error && (
        <p className="pg-feedback pg-feedback--error" role="alert">
          <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
          {error}
        </p>
      )}

      <section className="pg-stat-grid" aria-label={t("Privacy operations")}>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--amber">
            <Clock size={16} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="pg-stat-label">{t("Pending erasure")}</span>
          <strong className="pg-stat-value">
            {summary.summary?.pendingErasure ?? "—"}
          </strong>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--blue">
            <ShieldCheck size={16} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="pg-stat-label">{t("Pending export")}</span>
          <strong className="pg-stat-value">
            {summary.summary?.pendingExport ?? "—"}
          </strong>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--green">
            <CheckCircle2 size={16} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="pg-stat-label">{t("Completed · 30 days")}</span>
          <strong className="pg-stat-value">
            {summary.summary?.completedLast30Days ?? "—"}
          </strong>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--violet">
            <Eye size={16} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="pg-stat-label">{t("Access events · 24h")}</span>
          <strong className="pg-stat-value">
            {summary.summary?.accessEvents24h ?? "—"}
          </strong>
        </article>
      </section>

      <section className="pg-panel" aria-labelledby="admin-requests-heading">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title" id="admin-requests-heading">
            {t("Requests")}
          </h2>
          <span className="pg-note">{requests.total} total</span>
        </div>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="admin-request-type">
              {t("Type")}
            </label>
            <select
              id="admin-request-type"
              className="pg-select"
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value as PrivacyRequestType | "");
                setPage(1);
              }}
            >
              <option value="">{t("All")}</option>
              <option value="ERASURE">Erasure</option>
              <option value="EXPORT">Export</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="admin-request-status">
              {t("Status")}
            </label>
            <select
              id="admin-request-status"
              className="pg-select"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as PrivacyRequestStatus | "",
                );
                setPage(1);
              }}
            >
              <option value="">{t("All")}</option>
              <option value="PENDING">Pending</option>
              <option value="PROCESSING">Processing</option>
              <option value="COMPLETED">Completed</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {requests.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
            <span>{t("Loading…")}</span>
          </div>
        )}

        {!requests.isLoading && requests.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>{t("Unable to load data.")}</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void requests.refetch()}
            >
              {t("Try again")}
            </button>
          </div>
        )}

        {!requests.isLoading &&
          !requests.isError &&
          requests.items.length === 0 && (
            <div className="pg-empty pg-empty--compact">
              <ShieldCheck size={20} strokeWidth={1.7} aria-hidden="true" />
              <span>{t("No requests yet.")}</span>
            </div>
          )}

        {!requests.isLoading &&
          !requests.isError &&
          requests.items.length > 0 && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <caption className="pg-visually-hidden">
                  {t("Erasure and export requests")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("Reference")}</th>
                    <th scope="col">{t("Requester")}</th>
                    <th scope="col">{t("Type")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col">{t("Submitted")}</th>
                    <th scope="col">{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.items.map((row) => {
                    const decidable =
                      row.requestType === "ERASURE" &&
                      (row.status === "PENDING" ||
                        row.status === "PROCESSING");
                    const isSelected = selected?.id === row.id;

                    return (
                      <tr key={row.id}>
                        <td className="pg-table-mono">{row.reference}</td>
                        <td>{row.userEmail}</td>
                        <td>{row.requestType}</td>
                        <td>
                          <span
                            className={`pg-badge pg-badge--${requestStatusTone(row.status)}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="pg-table-date">
                          {formatDateTime(row.createdAt)}
                        </td>
                        <td>
                          {decidable && canManage ? (
                            <button
                              type="button"
                              className="sp-button"
                              onClick={() => selectRequest(row)}
                              aria-expanded={isSelected}
                            >
                              {t("Process")}
                            </button>
                          ) : (
                            <span className="pg-table-sub">
                              {row.resolutionNote ?? "—"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

        {requests.totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={requests.page <= 1}
            >
              {t("Previous")}
            </button>
            <span className="pg-helper">
              {t("Page {page} of {total}", {
                page: requests.page,
                total: requests.totalPages,
              })}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(requests.totalPages, current + 1),
                )
              }
              disabled={requests.page >= requests.totalPages}
            >
              {t("Next")}
            </button>
          </div>
        )}

        {selected && (
          <div className="pg-panel" aria-labelledby="decision-heading">
            <div className="pg-panel-head">
              <h3 className="pg-panel-title" id="decision-heading">
                {t("Process")} {selected.reference}
              </h3>
              <span className="pg-note">{selected.userEmail}</span>
            </div>

            <p className="pg-note">{selected.reason}</p>
            <p className="pg-helper">
              {t(
                "Processing anonymises removable identity fields while retaining financial and ledger records. The decision is audited with your account.",
              )}
            </p>

            <div className="pg-field">
              <label className="pg-label" htmlFor="decision-note">
                {t("Decision note")}
              </label>
              <textarea
                id="decision-note"
                className="pg-textarea"
                rows={3}
                minLength={3}
                maxLength={500}
                value={decisionNote}
                onChange={(event) => setDecisionNote(event.target.value)}
                placeholder={t("Explain the decision (minimum 3 characters).")}
              />
            </div>

            <label className="pg-check-row" htmlFor="confirm-process">
              <input
                id="confirm-process"
                type="checkbox"
                checked={confirmProcess}
                onChange={(event) => setConfirmProcess(event.target.checked)}
              />
              {t(
                "I confirm the requester identity was verified and financial records will be retained.",
              )}
            </label>

            <div className="pg-panel-actions">
              <button
                type="button"
                className="sp-button sp-button--primary"
                onClick={() => void handleDecision("PROCESS")}
                disabled={
                  decide.isPending ||
                  decisionNote.trim().length < 3 ||
                  !confirmProcess
                }
              >
                {decide.isPending ? (
                  <RefreshCw
                    size={14}
                    className="sp-loading-icon"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" />
                )}
                {t("Process")}
              </button>
              <button
                type="button"
                className="sp-button sp-button--secondary"
                onClick={() => void handleDecision("REJECT")}
                disabled={decide.isPending || decisionNote.trim().length < 3}
              >
                <XCircle size={14} strokeWidth={2} aria-hidden="true" />
                {t("Reject")}
              </button>
              <button
                type="button"
                className="sp-button"
                onClick={() => setSelected(null)}
                disabled={decide.isPending}
              >
                {t("Cancel")}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="pg-panel" aria-labelledby="retention-heading">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title" id="retention-heading">
            {t("Retention policies")}
          </h2>
          <Database size={17} strokeWidth={1.9} aria-hidden="true" />
        </div>

        <p className="pg-helper">
          {t(
            "Retention deletes only the enabled non-financial categories you confirm. Financial and ledger tables are excluded.",
          )}
        </p>

        {retention.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
            <span>{t("Loading…")}</span>
          </div>
        )}

        {!retention.isLoading && retention.isError && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
            {t("Unable to load data.")}
          </p>
        )}

        {!retention.isLoading && !retention.isError && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <caption className="pg-visually-hidden">
                {t("Retention policies")}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("Data category")}</th>
                  <th scope="col">{t("Legal basis")}</th>
                  <th scope="col">{t("Retention days")}</th>
                  <th scope="col">{t("Status")}</th>
                  <th scope="col">{t("Last run")}</th>
                </tr>
              </thead>
              <tbody>
                {retention.policies.map((policy) => (
                  <tr key={policy.dataCategory}>
                    <td>
                      <span className="pg-table-main">
                        {policy.dataCategory}
                      </span>
                      <span className="pg-table-sub">{policy.description}</span>
                    </td>
                    <td>{policy.legalBasis}</td>
                    <td>{policy.retentionDays ?? "—"}</td>
                    <td>
                      <span
                        className={`pg-badge ${
                          policy.enabled && policy.action === "DELETE"
                            ? "pg-badge--positive"
                            : "pg-badge--neutral"
                        }`}
                      >
                        {policy.enabled
                          ? policy.action
                          : t("Retention is disabled for this policy.")}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {policy.lastRunAt
                        ? formatDateTime(policy.lastRunAt)
                        : "—"}
                      {policy.lastRunDeleted !== null && (
                        <span className="pg-table-sub">
                          {policy.lastRunDeleted} deleted
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManage && (
          <>
            <label className="pg-check-row" htmlFor="confirm-retention">
              <input
                id="confirm-retention"
                type="checkbox"
                checked={confirmExecute}
                onChange={(event) => setConfirmExecute(event.target.checked)}
              />
              {t(
                "Confirm retention execution for enabled policies. This deletes eligible non-financial records and cannot be undone.",
              )}
            </label>

            <div className="pg-panel-actions">
              <button
                type="button"
                className="sp-button sp-button--secondary"
                onClick={() => void handleRetention(false)}
                disabled={runRetention.isPending}
              >
                {t("Dry run")}
              </button>
              <button
                type="button"
                className="sp-button sp-button--primary"
                onClick={() => void handleRetention(true)}
                disabled={runRetention.isPending || !confirmExecute}
              >
                {runRetention.isPending ? (
                  <RefreshCw
                    size={14}
                    className="sp-loading-icon"
                    aria-hidden="true"
                  />
                ) : (
                  <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                )}
                {t("Run retention now")}
              </button>
            </div>
          </>
        )}

        {!canManage && (
          <p className="pg-feedback pg-feedback--info" role="status">
            <ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
            {t("Retention execution requires the privacy:manage permission.")}
          </p>
        )}

        {retentionResult && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <caption className="pg-visually-hidden">
                {retentionResult.execute ? "Retention execution" : "Dry run"} results
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("Data category")}</th>
                  <th scope="col">{t("Retention days")}</th>
                  <th scope="col">{t("Records")}</th>
                  <th scope="col">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {retentionResult.results.map((result) => (
                  <tr key={result.dataCategory}>
                    <td>{result.dataCategory}</td>
                    <td>{result.retentionDays}</td>
                    <td>{result.deleted}</td>
                    <td className="pg-table-sub">
                      {result.tables
                        .map((table) => `${table.table}: ${table.deleted}`)
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pg-panel" aria-labelledby="access-log-heading">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title" id="access-log-heading">
            {t("Access logs")}
          </h2>
          <span className="pg-note">{accessLogs.total} events</span>
        </div>

        <p className="pg-helper">
          {t(
            "Every export, erasure and privileged review of personal data writes an access record with actor, purpose and record count.",
          )}
        </p>

        {accessLogs.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
            <span>{t("Loading…")}</span>
          </div>
        )}

        {!accessLogs.isLoading && accessLogs.isError && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
            {t("Unable to load data.")}
          </p>
        )}

        {!accessLogs.isLoading &&
          !accessLogs.isError &&
          accessLogs.items.length === 0 && (
            <div className="pg-empty pg-empty--compact">
              <Eye size={20} strokeWidth={1.7} aria-hidden="true" />
              <span>{t("No entries.")}</span>
            </div>
          )}

        {!accessLogs.isLoading &&
          !accessLogs.isError &&
          accessLogs.items.length > 0 && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <caption className="pg-visually-hidden">
                  {t("Data access log")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("When")}</th>
                    <th scope="col">{t("Actor")}</th>
                    <th scope="col">{t("Resource")}</th>
                    <th scope="col">{t("Actions")}</th>
                    <th scope="col">{t("Purpose")}</th>
                    <th scope="col">{t("Records")}</th>
                  </tr>
                </thead>
                <tbody>
                  {accessLogs.items.map((log) => (
                    <tr key={log.id}>
                      <td className="pg-table-date">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td>
                        {log.actorRole ?? "—"}
                        <span className="pg-table-sub">
                          {log.actorUserId
                            ? `${log.actorUserId.slice(0, 8)}…`
                            : "System"}
                        </span>
                      </td>
                      <td>{log.resource}</td>
                      <td>{log.action}</td>
                      <td>{log.purpose}</td>
                      <td>{log.recordCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        {accessLogs.totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setAccessPage((current) => Math.max(1, current - 1))
              }
              disabled={accessLogs.page <= 1}
            >
              {t("Previous")}
            </button>
            <span className="pg-helper">
              {t("Page {page} of {total}", {
                page: accessLogs.page,
                total: accessLogs.totalPages,
              })}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setAccessPage((current) =>
                  Math.min(accessLogs.totalPages, current + 1),
                )
              }
              disabled={accessLogs.page >= accessLogs.totalPages}
            >
              {t("Next")}
            </button>
          </div>
        )}
      </section>
    </>
  );
}

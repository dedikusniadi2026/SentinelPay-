import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sun,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { useAdminUsers } from "./admin-api";
import { formatAdminDate } from "./admin-format";
import {
  downloadComplianceExport,
  useAddCaseNote,
  useAlertsPage,
  useCaseDetail,
  useCasesPage,
  useComplianceSummary,
  useCreateCase,
  useFreezeAccount,
  useReviewAlert,
  useUnfreezeAccount,
  useUpdateCase,
  type AlertRow,
  type CasePriority,
  type CaseStatus,
  type CaseType,
} from "./admin-compliance-api";
import "../shared/pages.css";
import "./admin.css";

type Tab = "alerts" | "cases";

type Feedback = { tone: "success" | "error"; message: string } | null;

const severityTone: Record<string, string> = {
  CRITICAL: "pg-badge--negative",
  HIGH: "pg-badge--negative",
  MEDIUM: "pg-badge--neutral",
  LOW: "pg-badge--positive",
};

const statusTone: Record<string, string> = {
  OPEN: "pg-badge--negative",
  INVESTIGATING: "pg-badge--neutral",
  RESOLVED: "pg-badge--positive",
  DISMISSED: "pg-badge--neutral",
  CLOSED: "pg-badge--positive",
};

function AccountActionPanel({
  userId,
  email,
}: {
  userId: string;
  email: string;
}) {
  const { user } = useAuth();
  const canManage = can(user, "compliance:manage");
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const freeze = useFreezeAccount();
  const unfreeze = useUnfreezeAccount();

  if (!canManage) {
    return null;
  }

  function run(action: "freeze" | "unfreeze") {
    if (!reason.trim()) {
      setFeedback({
        tone: "error",
        message: "A reason is required for account status changes.",
      });
      return;
    }

    const mutation = action === "freeze" ? freeze : unfreeze;

    mutation.mutate(
      { userId, reason: reason.trim() },
      {
        onSuccess: () => {
          setReason("");
          setFeedback({
            tone: "success",
            message:
              action === "freeze"
                ? `${email} is frozen and all sessions were revoked.`
                : `${email} is active again.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to change this account status.",
            ),
          });
        },
      },
    );
  }

  return (
    <div className="pg-form">
      <div className="pg-field">
        <label className="pg-label" htmlFor="account-action-reason">
          Account action reason
        </label>
        <input
          id="account-action-reason"
          className="pg-input"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          placeholder="Document why this account is being frozen or restored"
        />
        <span className="pg-helper">
          Freezing suspends the customer and revokes every active session. You
          cannot freeze your own account or an account at or above your role
          level.
        </span>
      </div>

      <div className="pg-panel-actions">
        <button
          type="button"
          className="sp-button sp-button--secondary"
          onClick={() => run("freeze")}
          disabled={freeze.isPending}
        >
          <Snowflake size={14} strokeWidth={2} />
          {freeze.isPending ? "Freezing…" : "Freeze account"}
        </button>
        <button
          type="button"
          className="sp-button"
          onClick={() => run("unfreeze")}
          disabled={unfreeze.isPending}
        >
          <Sun size={14} strokeWidth={2} />
          {unfreeze.isPending ? "Restoring…" : "Restore account"}
        </button>
      </div>

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}

function AlertsPanel() {
  const { user } = useAuth();
  const canManage = can(user, "compliance:manage");
  const [status, setStatus] = useState("OPEN");
  const [severity, setSeverity] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AlertRow | null>(null);
  const [nextStatus, setNextStatus] = useState<
    "OPEN" | "INVESTIGATING" | "RESOLVED" | "DISMISSED"
  >("INVESTIGATING");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const review = useReviewAlert();

  const alerts = useAlertsPage({
    status: status || undefined,
    severity: severity || undefined,
    q: search.trim() || undefined,
    page,
    pageSize: 25,
  });

  function handleReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selected) {
      return;
    }

    setFeedback(null);

    review.mutate(
      {
        alertId: selected.id,
        status: nextStatus,
        resolutionNote: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          setSelected(null);
          setNote("");
          setFeedback({
            tone: "success",
            message: `Alert ${selected.reference} updated.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update this alert.",
            ),
          });
        },
      },
    );
  }

  return (
    <>
      {selected && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <div>
              <h2 className="pg-panel-title">
                Alert {selected.reference}
              </h2>
              <p className="pg-panel-hint">
                {selected.ruleCode} · {selected.email}
                {selected.transactionReference
                  ? ` · ${selected.transactionReference}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              className="sp-button"
              onClick={() => {
                setSelected(null);
                setFeedback(null);
              }}
            >
              Close
            </button>
          </div>

          <form className="pg-form" onSubmit={handleReview}>
            <div className="pg-field">
              <label className="pg-label" htmlFor="alert-status">
                New status
              </label>
              <select
                id="alert-status"
                className="pg-select"
                value={nextStatus}
                onChange={(event) =>
                  setNextStatus(
                    event.target.value as
                      | "OPEN"
                      | "INVESTIGATING"
                      | "RESOLVED"
                      | "DISMISSED",
                  )
                }
              >
                <option value="INVESTIGATING">Investigating</option>
                <option value="RESOLVED">Resolved</option>
                <option value="DISMISSED">Dismissed</option>
                <option value="OPEN">Open</option>
              </select>
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="alert-note">
                Resolution note
              </label>
              <textarea
                id="alert-note"
                className="pg-textarea"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
              />
            </div>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={review.isPending}
              >
                {review.isPending ? "Saving…" : "Update alert"}
              </button>
            </div>
          </form>

          <AccountActionPanel
            userId={selected.userId}
            email={selected.email}
          />
        </section>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title">AML alerts</h2>
          <span className="pg-note">{alerts.total} total</span>
        </div>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="alert-filter-status">
              Status
            </label>
            <select
              id="alert-filter-status"
              className="pg-select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="OPEN">Open</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
              <option value="">All statuses</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="alert-filter-severity">
              Severity
            </label>
            <select
              id="alert-filter-severity"
              className="pg-select"
              value={severity}
              onChange={(event) => {
                setSeverity(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="alert-search">
              Search
            </label>
            <input
              id="alert-search"
              className="pg-input"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Reference, email or rule"
            />
          </div>
        </div>

        {alerts.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading alerts…</span>
          </div>
        )}

        {!alerts.isLoading && alerts.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load alerts.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void alerts.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!alerts.isLoading && !alerts.isError && alerts.items.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <ShieldCheck size={20} strokeWidth={1.7} />
            <span>No alerts match these filters.</span>
          </div>
        )}

        {!alerts.isLoading && !alerts.isError && alerts.items.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Rule</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {alerts.items.map((alert) => (
                  <tr key={alert.id}>
                    <td>
                      <strong className="pg-table-mono">
                        {alert.reference}
                      </strong>
                      <span className="pg-table-sub">
                        score {alert.riskScore}
                      </span>
                    </td>
                    <td>{alert.email}</td>
                    <td className="pg-table-sub">{alert.ruleCode}</td>
                    <td>
                      <span
                        className={`pg-badge ${
                          severityTone[alert.severity] ?? "pg-badge--neutral"
                        }`}
                      >
                        {alert.severity}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`pg-badge ${
                          statusTone[alert.status] ?? "pg-badge--neutral"
                        }`}
                      >
                        {alert.status}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(alert.createdAt)}
                    </td>
                    <td className="pg-table-action">
                      {canManage ? (
                        <button
                          type="button"
                          className="sp-text-link"
                          onClick={() => {
                            setSelected(alert);
                            setNextStatus(
                              alert.status === "OPEN"
                                ? "INVESTIGATING"
                                : "RESOLVED",
                            );
                            setNote(alert.resolutionNote ?? "");
                            setFeedback(null);
                          }}
                        >
                          Review
                        </button>
                      ) : (
                        <span className="pg-table-sub">
                          {alert.assignedToEmail ?? "Read-only"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {alerts.totalPages > 1 && (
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
              Page {alerts.page} of {alerts.totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(alerts.totalPages, current + 1),
                )
              }
              disabled={page >= alerts.totalPages}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}

function CaseDetailPanel({
  caseId,
  onClose,
}: {
  caseId: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const canManage = can(user, "compliance:manage");
  const { detail, isLoading, isError, refetch } = useCaseDetail(caseId);
  const updateCase = useUpdateCase();
  const addNote = useAddCaseNote();
  const [status, setStatus] = useState<CaseStatus | "">("");
  const [priority, setPriority] = useState<CasePriority | "">("");
  const [noteBody, setNoteBody] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  function handleUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    updateCase.mutate(
      {
        caseId,
        status: status || undefined,
        priority: priority || undefined,
      },
      {
        onSuccess: () => {
          setStatus("");
          setPriority("");
          setFeedback({ tone: "success", message: "Case updated." });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to update the case."),
          });
        },
      },
    );
  }

  function handleNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    addNote.mutate(
      { caseId, body: noteBody.trim() },
      {
        onSuccess: () => {
          setNoteBody("");
          setFeedback({ tone: "success", message: "Note added." });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to add the note."),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">
            Case {detail?.reference ?? caseId.slice(0, 8)}
          </h2>
          <p className="pg-panel-hint">
            {detail
              ? `${detail.email} · ${detail.caseType} · opened by ${
                  detail.createdByEmail ?? "staff"
                }`
              : "Loading case…"}
          </p>
        </div>
        <button type="button" className="sp-button" onClick={onClose}>
          Close
        </button>
      </div>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading case…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load this case.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {detail && (
        <>
          <dl className="pg-detail-list">
            <div className="pg-detail-row">
              <dt>Status</dt>              <dd>
                <span
                  className={`pg-badge ${
                    statusTone[detail.status] ?? "pg-badge--neutral"
                  }`}
                >
                  {detail.status}
                </span>
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Priority</dt>
              <dd>{detail.priority}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Summary</dt>
              <dd>{detail.summary}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Assigned to</dt>
              <dd>{detail.assignedToEmail ?? "Unassigned"}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Opened</dt>
              <dd>{formatAdminDate(detail.createdAt)}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Closed</dt>
              <dd>{formatAdminDate(detail.closedAt)}</dd>
            </div>
          </dl>

          {canManage && (
            <div className="pg-grid-2">
            <form className="pg-form" onSubmit={handleUpdate}>
              <h3 className="pg-panel-title">Update case</h3>

              <div className="pg-form-row">
                <div className="pg-field">
                  <label className="pg-label" htmlFor="case-status">
                    Status
                  </label>
                  <select
                    id="case-status"
                    className="pg-select"
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as CaseStatus | "")
                    }
                  >
                    <option value="">Keep {detail.status}</option>
                    <option value="OPEN">Open</option>
                    <option value="INVESTIGATING">Investigating</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>

                <div className="pg-field">
                  <label className="pg-label" htmlFor="case-priority">
                    Priority
                  </label>
                  <select
                    id="case-priority"
                    className="pg-select"
                    value={priority}
                    onChange={(event) =>
                      setPriority(event.target.value as CasePriority | "")
                    }
                  >
                    <option value="">Keep {detail.priority}</option>
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="pg-panel-actions">
                <button
                  type="submit"
                  className="sp-button sp-button--primary"
                  disabled={
                    updateCase.isPending || (!status && !priority)
                  }
                >
                  {updateCase.isPending ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>

            <form className="pg-form" onSubmit={handleNote}>
              <h3 className="pg-panel-title">Investigation note</h3>

              <div className="pg-field">
                <label className="pg-label" htmlFor="case-note">
                  Note
                </label>
                <textarea
                  id="case-note"
                  className="pg-textarea"
                  value={noteBody}
                  onChange={(event) => setNoteBody(event.target.value)}
                  maxLength={2000}
                  required
                />
              </div>

              <div className="pg-panel-actions">
                <button
                  type="submit"
                  className="sp-button sp-button--primary"
                  disabled={addNote.isPending || !noteBody.trim()}
                >
                  {addNote.isPending ? "Adding…" : "Add note"}
                </button>
              </div>
            </form>
            </div>
          )}

          {detail.notes.length > 0 && (
            <ul className="pg-case-notes">
              {detail.notes.map((caseNote) => (
                <li key={caseNote.id} className="pg-case-note">
                  <div className="pg-case-note-meta">
                    <strong>{caseNote.authorEmail ?? "Staff"}</strong>
                    <span>{formatAdminDate(caseNote.createdAt)}</span>
                  </div>
                  <p>{caseNote.body}</p>
                </li>
              ))}
            </ul>
          )}

          <AccountActionPanel userId={detail.userId} email={detail.email} />
        </>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}
    </section>
  );
}

function CasesPanel() {
  const { user } = useAuth();
  const canManage = can(user, "compliance:manage");
  const [status, setStatus] = useState("OPEN");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userId, setUserId] = useState("");
  const [caseType, setCaseType] = useState<CaseType>("AML");
  const [priority, setPriority] = useState<CasePriority>("NORMAL");
  const [summary, setSummary] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  const cases = useCasesPage({
    status: status || undefined,
    q: search.trim() || undefined,
    page,
    pageSize: 25,
  });
  const createCase = useCreateCase();
  const customers = useAdminUsers({ q: userSearch.trim(), pageSize: 20 });

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    createCase.mutate(
      { userId, caseType, priority, summary: summary.trim() },
      {
        onSuccess: (created) => {
          setShowCreate(false);
          setSummary("");
          setUserId("");
          setSelectedCaseId(created.id);
          setFeedback({
            tone: "success",
            message: `Case ${created.reference} opened.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to open the case."),
          });
        },
      },
    );
  }

  return (
    <>
      <div className="pg-toolbar">
        <span className="pg-note">{cases.total} cases</span>
        {canManage && (
          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={() => {
              setShowCreate((current) => !current);
              setFeedback(null);
            }}
          >
            <FolderOpen size={14} strokeWidth={2} />
            {showCreate ? "Cancel" : "Open case"}
          </button>
        )}
      </div>

      {canManage && showCreate && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Open a compliance case</h2>
          </div>

          <form className="pg-form" onSubmit={handleCreate}>
            <div className="pg-field">
              <label className="pg-label" htmlFor="case-customer-search">
                Find customer
              </label>
              <input
                id="case-customer-search"
                className="pg-input"
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder="Search by email"
              />
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="case-customer">
                Customer
              </label>
              <select
                id="case-customer"
                className="pg-select"
                value={userId}
                onChange={(event) => setUserId(event.target.value)}
                required
              >
                <option value="">Select a customer</option>
                {customers.items.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.email} ({customer.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="case-type">
                  Case type
                </label>
                <select
                  id="case-type"
                  className="pg-select"
                  value={caseType}
                  onChange={(event) =>
                    setCaseType(event.target.value as CaseType)
                  }
                >
                  <option value="AML">AML</option>
                  <option value="FRAUD">Fraud</option>
                  <option value="KYC">KYC</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="case-priority-new">
                  Priority
                </label>
                <select
                  id="case-priority-new"
                  className="pg-select"
                  value={priority}
                  onChange={(event) =>
                    setPriority(event.target.value as CasePriority)
                  }
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="case-summary">
                Summary
              </label>
              <textarea
                id="case-summary"
                className="pg-textarea"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                maxLength={500}
                required
              />
            </div>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={createCase.isPending || !userId}
              >
                {createCase.isPending ? "Opening…" : "Open case"}
              </button>
            </div>
          </form>
        </section>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}

      {selectedCaseId && (
        <CaseDetailPanel
          caseId={selectedCaseId}
          onClose={() => setSelectedCaseId(null)}
        />
      )}

      <section className="pg-panel">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title">Cases</h2>
          <span className="pg-note">{cases.total} total</span>
        </div>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="case-filter-status">
              Status
            </label>
            <select
              id="case-filter-status"
              className="pg-select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="OPEN">Open</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
              <option value="">All statuses</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="case-search">
              Search
            </label>
            <input
              id="case-search"
              className="pg-input"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Reference, email or summary"
            />
          </div>
        </div>

        {cases.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading cases…</span>
          </div>
        )}

        {!cases.isLoading && cases.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load cases.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void cases.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!cases.isLoading && !cases.isError && cases.items.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <FolderOpen size={20} strokeWidth={1.7} />
            <span>No cases match these filters.</span>
          </div>
        )}

        {!cases.isLoading && !cases.isError && cases.items.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Type</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Status</th>
                  <th scope="col">Updated</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cases.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong className="pg-table-mono">{row.reference}</strong>
                      <span className="pg-table-sub">{row.summary}</span>
                    </td>
                    <td>{row.email}</td>
                    <td className="pg-table-sub">{row.caseType}</td>
                    <td>
                      <span className="pg-badge pg-badge--neutral">
                        {row.priority}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`pg-badge ${
                          statusTone[row.status] ?? "pg-badge--neutral"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(row.updatedAt)}
                    </td>
                    <td className="pg-table-action">
                      <button
                        type="button"
                        className="sp-text-link"
                        onClick={() => setSelectedCaseId(row.id)}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {cases.totalPages > 1 && (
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
              Page {cases.page} of {cases.totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(cases.totalPages, current + 1),
                )
              }
              disabled={page >= cases.totalPages}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}

export function AdminCompliancePage() {
  const [tab, setTab] = useState<Tab>("alerts");
  const [isExporting, setIsExporting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const summary = useComplianceSummary();

  async function handleExport() {
    setFeedback(null);
    setIsExporting(true);

    try {
      await downloadComplianceExport("ALERTS");
    } catch (error) {
      setFeedback({
        tone: "error",
        message: getApiErrorMessage(error, "Unable to export alert data."),
      });
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">COMPLIANCE</p>
          <h1 className="sp-page-title">AML & Compliance Cases</h1>
          <p className="sp-page-description">
            Investigate risk alerts, document cases and apply account
            restrictions. Every action is written to the audit log.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => void handleExport()}
            disabled={isExporting}
          >
            <Download size={14} strokeWidth={2} />
            {isExporting ? "Exporting…" : "Export alerts"}
          </button>
          <button
            type="button"
            className="sp-button"
            onClick={() => void summary.refetch()}
            disabled={summary.isLoading}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={summary.isLoading ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        Alerts are generated by the built-in rule engine. No external sanctions
        screening provider is connected, so this queue is not a substitute for
        a regulated screening service.
      </p>

      {summary.summary && (
        <section className="pg-stat-grid">
          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--red">
              <ShieldAlert size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Open alerts</span>
            <strong className="pg-stat-value">
              {summary.summary.openAlerts}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--amber">
              <AlertCircle size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Critical alerts</span>
            <strong className="pg-stat-value">
              {summary.summary.criticalAlerts}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--violet">
              <FolderOpen size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Open cases</span>
            <strong className="pg-stat-value">
              {summary.summary.openCases}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--blue">
              <CheckCircle2 size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">High-risk transactions</span>
            <strong className="pg-stat-value">
              {summary.summary.highRiskTransactions}
            </strong>
          </article>
        </section>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role="alert"
        >
          {feedback.message}
        </div>
      )}

      <div className="pg-tabs">
        <button
          type="button"
          className={`pg-tab ${tab === "alerts" ? "is-active" : ""}`}
          onClick={() => setTab("alerts")}
        >
          Alerts
          {summary.summary && (
            <span className="pg-tab-count">
              {summary.summary.openAlerts}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`pg-tab ${tab === "cases" ? "is-active" : ""}`}
          onClick={() => setTab("cases")}
        >
          Cases
          {summary.summary && (
            <span className="pg-tab-count">{summary.summary.openCases}</span>
          )}
        </button>
      </div>

      {tab === "alerts" ? <AlertsPanel /> : <CasesPanel />}
    </>
  );
}

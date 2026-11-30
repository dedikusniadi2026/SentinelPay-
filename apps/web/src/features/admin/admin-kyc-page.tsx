import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import {
  downloadComplianceExport,
  useComplianceSummary,
  useKycPage,
  useReviewKyc,
  type KycRow,
} from "./admin-compliance-api";
import { formatAdminDate } from "./admin-format";
import "../shared/pages.css";
import "./admin.css";

const statusTone: Record<string, string> = {
  APPROVED: "pg-badge--positive",
  REJECTED: "pg-badge--negative",
  PENDING: "pg-badge--neutral",
  NOT_STARTED: "pg-badge--neutral",
  EXPIRED: "pg-badge--neutral",
};

const documentLabels: Record<string, string> = {
  NATIONAL_ID: "National ID",
  PASSPORT: "Passport",
  DRIVERS_LICENSE: "Driver's licence",
};

export function AdminKycPage() {
  const { user } = useAuth();
  const canReview = can(user, "kyc:review");
  const [status, setStatus] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<KycRow | null>(null);
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">(
    "APPROVED",
  );
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);
  const [isExporting, setIsExporting] = useState(false);

  const summary = useComplianceSummary();
  const kyc = useKycPage({
    status: status || undefined,
    q: search.trim() || undefined,
    page,
    pageSize: 25,
  });
  const reviewKyc = useReviewKyc();

  function handleReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selected) {
      return;
    }

    setFeedback(null);

    reviewKyc.mutate(
      {
        userId: selected.userId,
        decision,
        reason: reason.trim() || undefined,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: `KYC ${decision.toLowerCase()} for ${selected.email}.`,
          });
          setSelected(null);
          setReason("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to record the KYC decision.",
            ),
          });
        },
      },
    );
  }

  async function handleExport() {
    setFeedback(null);
    setIsExporting(true);

    try {
      await downloadComplianceExport("KYC");
    } catch (error) {
      setFeedback({
        tone: "error",
        message: getApiErrorMessage(error, "Unable to export KYC data."),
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
          <h1 className="sp-page-title">Identity Verification</h1>
          <p className="sp-page-description">
            Review customer identity submissions. Decisions are audited and
            notify the customer in-app.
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
            {isExporting ? "Exporting…" : "Export CSV"}
          </button>
          <button
            type="button"
            className="sp-button"
            onClick={() => void kyc.refetch()}
            disabled={kyc.isFetching}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={kyc.isFetching ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        No external identity provider is connected. These decisions are manual
        reviews made by authorised staff against the submitted reference data.
      </p>

      {summary.summary && (
        <section className="pg-stat-grid">
          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--amber">
              <FileCheck2 size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Pending review</span>
            <strong className="pg-stat-value">
              {summary.summary.pendingKyc}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--violet">
              <UserCheck size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Open cases</span>
            <strong className="pg-stat-value">
              {summary.summary.openCases}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--red">
              <AlertCircle size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Open AML alerts</span>
            <strong className="pg-stat-value">
              {summary.summary.openAlerts}
            </strong>
          </article>

          <article className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--blue">
              <ShieldCheck size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">Frozen accounts</span>
            <strong className="pg-stat-value">
              {summary.summary.frozenAccounts}
            </strong>
          </article>
        </section>
      )}

      {selected && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <div>
              <h2 className="pg-panel-title">
                Review submission · {selected.email}
              </h2>
              <p className="pg-panel-hint">
                {selected.legalName} · {selected.country} ·{" "}
                {documentLabels[selected.documentType] ??
                  selected.documentType}{" "}
                •••• {selected.documentLast4}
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
              <label className="pg-label" htmlFor="kyc-decision">
                Decision
              </label>
              <select
                id="kyc-decision"
                className="pg-select"
                value={decision}
                onChange={(event) =>
                  setDecision(event.target.value as "APPROVED" | "REJECTED")
                }
              >
                <option value="APPROVED">Approve</option>
                <option value="REJECTED">Reject</option>
              </select>
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="kyc-reason">
                {decision === "REJECTED"
                  ? "Rejection reason (required)"
                  : "Internal note (optional)"}
              </label>
              <textarea
                id="kyc-reason"
                className="pg-textarea"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                required={decision === "REJECTED"}
              />
            </div>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={reviewKyc.isPending}
              >
                {reviewKyc.isPending ? "Saving…" : "Record decision"}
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
          {feedback.tone === "success" ? (
            <CheckCircle2 size={16} strokeWidth={2} />
          ) : (
            <AlertCircle size={16} strokeWidth={2} />
          )}
          {feedback.message}
        </div>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title">Submissions</h2>
          <span className="pg-note">{kyc.total} total</span>
        </div>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="kyc-status">
              Status
            </label>
            <select
              id="kyc-status"
              className="pg-select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
              <option value="">All statuses</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="kyc-search">
              Search
            </label>
            <input
              id="kyc-search"
              className="pg-input"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Email or legal name"
            />
          </div>
        </div>

        {kyc.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading submissions…</span>
          </div>
        )}

        {!kyc.isLoading && kyc.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load KYC submissions.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void kyc.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!kyc.isLoading && !kyc.isError && kyc.items.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <FileCheck2 size={20} strokeWidth={1.7} />
            <span>No submissions match these filters.</span>
          </div>
        )}

        {!kyc.isLoading && !kyc.isError && kyc.items.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Legal name</th>
                  <th scope="col">Document</th>
                  <th scope="col">Status</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {kyc.items.map((row) => (
                  <tr key={row.userId}>
                    <td>{row.email}</td>
                    <td>
                      {row.legalName}
                      <span className="pg-table-sub">{row.country}</span>
                    </td>
                    <td className="pg-table-sub">
                      {documentLabels[row.documentType] ?? row.documentType} ····
                      {row.documentLast4}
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
                      {formatAdminDate(row.submittedAt)}
                    </td>
                    <td className="pg-table-action">
                      {row.status === "PENDING" && canReview ? (
                        <button
                          type="button"
                          className="sp-text-link"
                          onClick={() => {
                            setSelected(row);
                            setDecision("APPROVED");
                            setReason("");
                            setFeedback(null);
                          }}
                        >
                          Review
                        </button>
                      ) : (
                        <span className="pg-table-sub">
                          {row.status === "PENDING"
                            ? "Awaiting reviewer"
                            : row.reviewedByEmail ?? "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {kyc.totalPages > 1 && (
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
              Page {kyc.page} of {kyc.totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(kyc.totalPages, current + 1),
                )
              }
              disabled={page >= kyc.totalPages}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}

import { useState } from "react";
import { Link } from "react-router";
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  XCircle,
} from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { can } from "../../lib/permissions";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import {
  useAdminRefunds,
  useAdminRefundSummary,
  useDecideRefund,
  useProcessRefund,
  type AdminRefundQuery,
} from "./admin-refunds-api";
import {
  REFUND_STATUS_LABELS,
  REFUND_STATUS_TONE,
} from "../refunds/refund-labels";
import type { RefundRecord, RefundStatus } from "../refunds/refund-api";
import "../shared/pages.css";

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

type Feedback = { tone: "success" | "error"; message: string } | null;

export function AdminRefundsPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const canApprove = can(user, "refunds:approve");
  const canProcess = can(user, "refunds:process");

  const [status, setStatus] = useState<RefundStatus | "">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<AdminRefundQuery>({ page: 1 });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback>(null);

  const { summary, isLoading: summaryLoading } = useAdminRefundSummary();
  const {
    refunds,
    page,
    totalPages,
    total,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminRefunds(query);
  const decide = useDecideRefund();
  const process = useProcessRefund();

  const ownRequest = (refund: RefundRecord) =>
    refund.requesterEmail === user?.email;

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setQuery({
      status: status || undefined,
      q: search.trim() || undefined,
      page: 1,
    });
  }

  function resetFilters() {
    setStatus("");
    setSearch("");
    setQuery({ page: 1 });
  }

  function handleDecision(
    refund: RefundRecord,
    decision: "APPROVED" | "REJECTED",
  ) {
    const note = notes[refund.id]?.trim() ?? "";

    if (decision === "REJECTED" && !note) {
      setFeedback({
        tone: "error",
        message: "Add a note before rejecting a refund.",
      });
      return;
    }

    setFeedback(null);

    decide.mutate(
      {
        refundId: refund.id,
        input: { decision, note: note || undefined },
      },
      {
        onSuccess: () => {
          setNotes((current) => ({ ...current, [refund.id]: "" }));
          setFeedback({
            tone: "success",
            message:
              decision === "APPROVED"
                ? `Refund ${refund.reference} approved.`
                : `Refund ${refund.reference} rejected.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to save the decision."),
          });
        },
      },
    );
  }

  async function handleProcess(refund: RefundRecord) {
    const approved = await confirm({
      title: "Process this refund?",
      description: `Refund ${refund.reference} posts a reversal to the ledger and cannot be undone.`,
      confirmLabel: "Process refund",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    process.mutate(refund.id, {
      onSuccess: () => {
        setFeedback({
          tone: "success",
          message: `Refund ${refund.reference} processed and recorded in the ledger.`,
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to process the refund."),
        });
      },
    });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">Refund workflow</h1>
          <p className="sp-page-description">
            Review refund requests, record decisions and post approved
            reversals to the ledger.
          </p>
        </div>
      </section>

      <section className="pg-stat-grid">
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--amber">
            <RotateCcw size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Awaiting approval</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.requested ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--blue">
            <CheckCircle2 size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Approved</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.approved ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--green">
            <PlayCircle size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Processed</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.processed ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--red">
            <XCircle size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Rejected</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.rejected ?? 0)}
          </span>
        </article>
      </section>

      {feedback && (
        <div className={`pg-feedback pg-feedback--${feedback.tone}`}>
          {feedback.tone === "success" ? (
            <CheckCircle2 size={16} strokeWidth={2} />
          ) : (
            <AlertCircle size={16} strokeWidth={2} />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Refund requests</h2>
          <RotateCcw size={17} strokeWidth={1.9} />
        </div>

        <form className="pg-form--inline pg-form" onSubmit={applyFilters}>
          <label className="pg-field">
            <span className="pg-label">Status</span>
            <select
              className="pg-select"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as RefundStatus | "")
              }
            >
              <option value="">All statuses</option>
              {(Object.keys(REFUND_STATUS_LABELS) as RefundStatus[]).map(
                (value) => (
                  <option key={value} value={value}>
                    {REFUND_STATUS_LABELS[value]}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className="pg-field">
            <span className="pg-label">Search</span>
            <input
              className="pg-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, transaction, or customer email"
              maxLength={140}
            />
          </label>

          <button type="submit" className="sp-button sp-button--primary">
            <Search size={14} />
            Apply
          </button>
          <button type="button" className="sp-button" onClick={resetFilters}>
            Reset
          </button>
        </form>

        <p className="pg-helper">
          {total} request{total === 1 ? "" : "s"} match the current filters.
          {isFetching && !isLoading ? " Refreshing…" : ""}
        </p>

        {isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading refund requests…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load refund requests.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && refunds.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <Inbox size={20} strokeWidth={1.8} />
            <span>No refund requests match the current filters.</span>
          </div>
        )}

        {!isLoading && !isError && refunds.length > 0 && (
          <div className="pg-refund-list">
            {refunds.map((refund) => (
              <article key={refund.id} className="pg-refund-card">
                <div className="pg-refund-head">
                  <div>
                    <span className="pg-ticket-ref">{refund.reference}</span>
                    <strong className="pg-refund-amount">
                      {formatMoney(refund.amount, refund.currency)}
                    </strong>
                    <span className="pg-ticket-meta">
                      {refund.customerEmail} · transaction{" "}
                      {refund.transactionReference}
                    </span>
                  </div>

                  <span
                    className={`pg-badge pg-badge--${
                      REFUND_STATUS_TONE[refund.status]
                    }`}
                  >
                    {REFUND_STATUS_LABELS[refund.status]}
                  </span>
                </div>

                <p className="pg-refund-reason">{refund.reason}</p>

                <p className="pg-ticket-meta">
                  Requested by {refund.requesterEmail} ·{" "}
                  {timeFormatter.format(new Date(refund.requestedAt))}
                  {refund.decidedAt
                    ? ` · Decided by ${refund.deciderEmail ?? "finance"} · ${timeFormatter.format(
                        new Date(refund.decidedAt),
                      )}`
                    : ""}
                  {refund.processedAt
                    ? ` · Processed by ${refund.processorEmail ?? "operations"} · ${timeFormatter.format(
                        new Date(refund.processedAt),
                      )}`
                    : ""}
                </p>

                {refund.decisionNote && (
                  <p className="pg-note">Decision note: {refund.decisionNote}</p>
                )}

                {canApprove &&
                  refund.status === "REQUESTED" &&
                  !ownRequest(refund) && (
                    <div className="pg-refund-actions">
                      <input
                        className="pg-input"
                        value={notes[refund.id] ?? ""}
                        onChange={(event) =>
                          setNotes((current) => ({
                            ...current,
                            [refund.id]: event.target.value,
                          }))
                        }
                        placeholder="Decision note (required to reject)"
                        maxLength={500}
                      />
                      <button
                        type="button"
                        className="sp-button sp-button--primary"
                        disabled={decide.isPending}
                        onClick={() => handleDecision(refund, "APPROVED")}
                      >
                        <CheckCircle2 size={14} />
                        Approve
                      </button>
                      <button
                        type="button"
                        className="sp-button"
                        disabled={decide.isPending}
                        onClick={() => handleDecision(refund, "REJECTED")}
                      >
                        <XCircle size={14} />
                        Reject
                      </button>
                    </div>
                  )}

                {canProcess &&
                  refund.status === "APPROVED" &&
                  !ownRequest(refund) && (
                    <div className="pg-refund-actions">
                      <button
                        type="button"
                        className="sp-button sp-button--primary"
                        disabled={process.isPending}
                        onClick={() => void handleProcess(refund)}
                      >
                        <PlayCircle size={14} />
                        Process refund
                      </button>
                    </div>
                  )}

                {canApprove &&
                  refund.status === "REQUESTED" &&
                  ownRequest(refund) && (
                    <p className="pg-note">
                      You requested this refund. A different finance user must
                      approve or reject it.
                    </p>
                  )}

                {refund.resultingTransactionId && (
                  <Link
                    to={`/admin/transactions/${refund.resultingTransactionId}`}
                    className="sp-text-link"
                  >
                    View reversal transaction
                  </Link>
                )}
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              disabled={page <= 1}
              onClick={() =>
                setQuery((current) => ({
                  ...current,
                  page: Math.max(1, (current.page ?? 1) - 1),
                }))
              }
            >
              Previous
            </button>
            <span className="pg-helper">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              disabled={page >= totalPages}
              onClick={() =>
                setQuery((current) => ({
                  ...current,
                  page: Math.min(totalPages, (current.page ?? 1) + 1),
                }))
              }
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}

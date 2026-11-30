import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flag,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet as WalletIcon,
} from "lucide-react";
import { Link, useParams } from "react-router";

import {
  useAdminTransaction,
  useReverseTransaction,
  useReviewTransaction,
} from "./admin-api";
import {
  useRequestRefund,
  useTransactionRefunds,
} from "./admin-refunds-api";
import { useAuth } from "../auth/auth-context";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { can } from "../../lib/permissions";
import {
  REFUND_STATUS_LABELS,
  REFUND_STATUS_TONE,
} from "../refunds/refund-labels";
import {
  formatAdminDate,
  reviewStatusTone,
  transactionStatusTone,
  transactionTypeLabels,
} from "./admin-format";
import {
  formatMoney,
  minorUnitsToAmount,
  toMinorUnits,
} from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import type { ReviewStatus } from "../../types/transfer";

type Decision = Exclude<ReviewStatus, "UNREVIEWED">;

type Feedback = { tone: "success" | "error"; message: string } | null;

export function AdminTransactionDetailPage() {
  const { transactionId } = useParams<{ transactionId: string }>();
  const { user } = useAuth();
  const confirm = useConfirm();
  const { transaction, isLoading, isError, refetch } =
    useAdminTransaction(transactionId);
  const { refunds, isLoading: refundsLoading } =
    useTransactionRefunds(transactionId);
  const review = useReviewTransaction();
  const reverse = useReverseTransaction();
  const requestRefund = useRequestRefund();

  const [decision, setDecision] = useState<Decision>("CLEARED");
  const [note, setNote] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [reversalId, setReversalId] = useState<string | null>(null);

  const canRequestRefund = can(user, "refunds:request");
  const refundable =
    transaction !== undefined &&
    transaction.status === "COMPLETED" &&
    (transaction.type === "TRANSFER" || transaction.type === "WITHDRAWAL");

  function handleRequestRefund() {
    if (!transactionId || refundReason.trim().length < 10) {
      setFeedback({
        tone: "error",
        message: "Describe the reason with at least 10 characters.",
      });
      return;
    }

    setFeedback(null);

    requestRefund.mutate(
      { transactionId, reason: refundReason.trim() },
      {
        onSuccess: (refund) => {
          setRefundReason("");
          setFeedback({
            tone: "success",
            message: `Refund ${refund.reference} requested. It now needs finance approval.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to request a refund.",
            ),
          });
        },
      },
    );
  }

  function handleReview() {
    if (!transactionId) {
      return;
    }

    setFeedback(null);

    review.mutate(
      {
        transactionId,
        reviewStatus: decision,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message:
              decision === "CLEARED"
                ? "Transaction marked as cleared."
                : "Transaction flagged for follow-up.",
          });
          setNote("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update the review status.",
            ),
          });
        },
      },
    );
  }

  async function handleReverse() {
    if (!transactionId || !transaction) {
      return;
    }

    const approved = await confirm({
      title: "Reverse this transaction?",
      description: `Transaction ${transaction.reference} will move ${formatMoney(
        transaction.amount,
        transaction.currency,
      )} back to its original owner. This cannot be undone.`,
      confirmLabel: "Reverse transaction",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);
    setReversalId(null);

    reverse.mutate(transactionId, {
      onSuccess: (reversal) => {
        setReversalId(reversal.id);
        setFeedback({
          tone: "success",
          message: `Reversal recorded as ${reversal.reference}.`,
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to reverse this transaction.",
          ),
        });
      },
    });
  }

  if (!transactionId) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>Transaction not found</strong>
        <Link to="/admin/transactions" className="sp-button">
          Back to transaction monitor
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/admin/transactions" className="pg-back">
        <ArrowLeft size={15} strokeWidth={2} />
        Back to transaction monitor
      </Link>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading transaction…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load this transaction</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && transaction && (
        <>
          <section className="pg-page-header">
            <div>
              <p className="sp-eyebrow">TRANSACTION REVIEW</p>
              <h1 className="sp-page-title">{transaction.reference}</h1>
              <p className="sp-page-description">
                {transactionTypeLabels[transaction.type]} ·{" "}
                {formatAdminDate(transaction.createdAt)}
              </p>
            </div>

            <div className="pg-header-actions">
              <span
                className={`pg-badge pg-badge--${
                  transactionStatusTone[transaction.status]
                }`}
              >
                {transaction.status}
              </span>
              <span
                className={`pg-badge pg-badge--${
                  reviewStatusTone[transaction.reviewStatus]
                }`}
              >
                {transaction.reviewStatus}
              </span>
            </div>
          </section>

          {feedback && (
            <div className={`pg-feedback pg-feedback--${feedback.tone}`}>
              {feedback.tone === "success" ? (
                <CheckCircle2 size={16} strokeWidth={2} />
              ) : (
                <AlertCircle size={16} strokeWidth={2} />
              )}
              <span>{feedback.message}</span>
              {reversalId && (
                <Link
                  to={`/admin/transactions/${reversalId}`}
                  className="sp-text-link"
                >
                  Open reversal
                </Link>
              )}
            </div>
          )}

          <div className="pg-grid-2 pg-grid-2--wide">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Transaction record</h2>
                <ShieldCheck size={16} strokeWidth={1.9} />
              </div>

              <div className="pg-route">
                <div className="pg-route-wallet">
                  <span className="pg-route-icon">
                    <WalletIcon size={17} strokeWidth={1.9} />
                  </span>
                  <span>
                    <span className="pg-route-label">From</span>
                    <strong>
                      {transaction.fromWalletName ??
                        (transaction.type === "DEPOSIT"
                          ? "External funding source"
                          : "Unknown wallet")}
                    </strong>
                  </span>
                </div>
                <ArrowRight
                  size={18}
                  strokeWidth={1.9}
                  className="pg-route-arrow"
                  aria-hidden="true"
                />
                <div className="pg-route-wallet">
                  <span className="pg-route-icon">
                    <WalletIcon size={17} strokeWidth={1.9} />
                  </span>
                  <span>
                    <span className="pg-route-label">To</span>
                    <strong>
                      {transaction.toWalletName ??
                        (transaction.type === "WITHDRAWAL"
                          ? "External payout account"
                          : "Unknown wallet")}
                    </strong>
                  </span>
                </div>
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Account</dt>
                  <dd>
                    <Link
                      to={`/admin/users/${transaction.userId}`}
                      className="sp-text-link"
                    >
                      {transaction.userEmail}
                    </Link>
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Transaction ID</dt>
                  <dd className="pg-detail-mono">{transaction.id}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Type</dt>
                  <dd>{transactionTypeLabels[transaction.type]}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Amount</dt>
                  <dd className="pg-table-amount">
                    {formatMoney(transaction.amount, transaction.currency)}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Fee</dt>
                  <dd>{formatMoney(transaction.feeAmount, transaction.currency)}</dd>
                </div>
                {transaction.type === "WITHDRAWAL" && (
                  <div className="pg-detail-row">
                    <dt>Total debited</dt>
                    <dd>
                      {formatMoney(
                        minorUnitsToAmount(
                          toMinorUnits(transaction.amount) +
                            toMinorUnits(transaction.feeAmount),
                        ),
                        transaction.currency,
                      )}
                    </dd>
                  </div>
                )}
                <div className="pg-detail-row">
                  <dt>Description</dt>
                  <dd>{transaction.description ?? "—"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Review note</dt>
                  <dd>{transaction.reviewNote ?? "—"}</dd>
                </div>
                {transaction.originalTransactionId && (
                  <div className="pg-detail-row">
                    <dt>Original transaction</dt>
                    <dd className="pg-detail-mono">
                      <Link
                        to={`/admin/transactions/${transaction.originalTransactionId}`}
                        className="sp-text-link"
                      >
                        {transaction.originalTransactionId}
                      </Link>
                    </dd>
                  </div>
                )}
                <div className="pg-detail-row">
                  <dt>Recorded at</dt>
                  <dd>{formatAdminDate(transaction.createdAt)}</dd>
                </div>
              </dl>
            </section>

            <aside className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Review decision</h2>
                <Flag size={16} strokeWidth={1.9} />
              </div>

              <div className="pg-form">
                <label className="pg-field">
                  <span className="pg-label">Outcome</span>
                  <select
                    className="pg-select"
                    value={decision}
                    onChange={(event) =>
                      setDecision(event.target.value as Decision)
                    }
                  >
                    <option value="CLEARED">Cleared — no concerns</option>
                    <option value="FLAGGED">Flagged — needs follow-up</option>
                  </select>
                </label>

                <label className="pg-field">
                  <span className="pg-label">Note (optional)</span>
                  <input
                    className="pg-input"
                    type="text"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={500}
                    placeholder="Recorded in the audit log"
                  />
                </label>

                <button
                  type="button"
                  className="sp-button sp-button--primary"
                  onClick={handleReview}
                  disabled={review.isPending}
                >
                  {review.isPending ? "Saving…" : "Save review"}
                </button>
              </div>

              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Reversal</h2>
                <RotateCcw size={16} strokeWidth={1.9} />
              </div>

              {transaction.status === "COMPLETED" &&
              transaction.type !== "REVERSAL" ? (
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => void handleReverse()}
                  disabled={reverse.isPending}
                >
                  <RotateCcw size={14} strokeWidth={2} />
                  {reverse.isPending ? "Reversing…" : "Reverse transaction"}
                </button>
              ) : (
                <p className="pg-note">
                  {transaction.type === "REVERSAL"
                    ? "A reversal transaction cannot be reversed again."
                    : "Only completed transactions can be reversed."}
                </p>
              )}

              <p className="pg-note">
                Reversals create a new ledger transaction and are permanently
                recorded in the audit trail.
              </p>

              <div className="pg-panel-head pg-panel-head--spaced">
                <h2 className="pg-panel-title">Refund</h2>
                <RotateCcw size={16} strokeWidth={1.9} />
              </div>

              {refundsLoading ? (
                <p className="pg-note">Loading refund requests…</p>
              ) : refunds.length > 0 ? (
                <div className="pg-refund-list">
                  {refunds.map((refund) => (
                    <div key={refund.id} className="pg-refund-card">
                      <div className="pg-refund-head">
                        <div>
                          <span className="pg-ticket-ref">
                            {refund.reference}
                          </span>
                          <span className="pg-ticket-meta">
                            Requested by {refund.requesterEmail}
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
                      <Link to="/admin/refunds" className="sp-text-link">
                        Open refund queue
                      </Link>
                    </div>
                  ))}
                </div>
              ) : canRequestRefund && refundable ? (
                <div className="pg-form">
                  <label className="pg-field">
                    <span className="pg-label">Reason for refund</span>
                    <textarea
                      className="pg-textarea"
                      value={refundReason}
                      onChange={(event) =>
                        setRefundReason(event.target.value)
                      }
                      maxLength={500}
                      rows={3}
                      placeholder="Explain the customer impact and supporting evidence."
                    />
                  </label>
                  <button
                    type="button"
                    className="sp-button sp-button--primary"
                    onClick={handleRequestRefund}
                    disabled={
                      requestRefund.isPending ||
                      refundReason.trim().length < 10
                    }
                  >
                    <RotateCcw size={14} strokeWidth={2} />
                    {requestRefund.isPending
                      ? "Requesting…"
                      : "Request refund"}
                  </button>
                  <p className="pg-note">
                    A different finance user must approve, and operations must
                    process. You cannot approve or process your own request.
                  </p>
                </div>
              ) : (
                <p className="pg-note">
                  {canRequestRefund
                    ? "Only completed transfers and withdrawals can be refunded."
                    : "Your role can view refunds but cannot open a request."}
                </p>
              )}
            </aside>
          </div>
        </>
      )}
    </>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet as WalletIcon,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useTransfer } from "./use-transfers";
import { useTransactionRefunds } from "../refunds/refund-api";
import {
  REFUND_STATUS_LABELS,
  REFUND_STATUS_TONE,
} from "../refunds/refund-labels";
import {
  formatMoney,
  minorUnitsToAmount,
  toMinorUnits,
} from "../../lib/money";
import type { Transfer } from "../../types/transfer";
import "../shared/pages.css";

const statusConfig: Record<
  Transfer["status"],
  { label: string; tone: "positive" | "negative" | "neutral" }
> = {
  COMPLETED: { label: "Completed", tone: "positive" },
  PENDING: { label: "Pending", tone: "neutral" },
  FAILED: { label: "Failed", tone: "negative" },
  REVERSED: { label: "Reversed", tone: "neutral" },
};

const typeLabels: Record<Transfer["type"], string> = {
  TRANSFER: "Wallet transfer",
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  REVERSAL: "Reversal",
};

const amountCaptions: Record<Transfer["type"], string> = {
  TRANSFER: "Transfer amount",
  DEPOSIT: "Deposit amount",
  WITHDRAWAL: "Withdrawal amount",
  REVERSAL: "Reversal amount",
};

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
  timeStyle: "short",
});

function RouteWallet({
  label,
  name,
  walletId,
}: {
  label: string;
  name: string;
  walletId: string | null;
}) {
  const content = (
    <>
      <span className="pg-route-icon">
        <WalletIcon size={17} strokeWidth={1.9} />
      </span>
      <span>
        <span className="pg-route-label">{label}</span>
        <strong>{name}</strong>
      </span>
    </>
  );

  if (!walletId) {
    return <div className="pg-route-wallet">{content}</div>;
  }

  return (
    <Link to={`/wallets/${walletId}`} className="pg-route-wallet">
      {content}
    </Link>
  );
}

export function TransactionDetailPage() {
  const { transferId } = useParams<{ transferId: string }>();
  const { transfer, isLoading, isError, refetch } = useTransfer(transferId);
  const { refunds } = useTransactionRefunds(transferId);
  const [copied, setCopied] = useState(false);

  async function copyReference() {
    if (!transfer) {
      return;
    }

    try {
      await navigator.clipboard.writeText(transfer.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!transferId) {
    return (
      <div className="pg-empty">
        <AlertCircle size={24} strokeWidth={1.7} />
        <strong>Transaction not found</strong>
        <span>The requested transaction identifier is missing.</span>
        <Link to="/transactions" className="sp-button">
          Back to transactions
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/transactions" className="pg-back">
        <ArrowLeft size={15} strokeWidth={2} />
        Back to transactions
      </Link>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading transaction…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={24} strokeWidth={1.7} />
          <strong>Unable to load this transaction</strong>
          <span>It may not exist or may belong to another account.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && transfer && (
        <>
          <section className="pg-page-header">
            <div>
              <p className="sp-eyebrow">TRANSACTION RECEIPT</p>
              <h1 className="sp-page-title">Transaction details</h1>
              <p className="sp-page-description">
                Immutable record of this {typeLabels[transfer.type].toLowerCase()}.
              </p>
            </div>

            <span
              className={`pg-badge pg-badge--${statusConfig[transfer.status].tone}`}
            >
              {statusConfig[transfer.status].label}
            </span>
          </section>

          <div className="pg-grid-2 pg-grid-2--wide">
            <section className="pg-panel pg-receipt">
              <div className="pg-receipt-top">
                <span className="pg-receipt-icon">
                  <ShieldCheck size={22} strokeWidth={1.9} />
                </span>
                <span className="pg-receipt-caption">
                  {amountCaptions[transfer.type]}
                </span>
                <strong className="pg-receipt-amount">
                  {formatMoney(transfer.amount, transfer.currency)}
                </strong>
                <span className="pg-receipt-date">
                  {dateTimeFormatter.format(new Date(transfer.createdAt))}
                </span>
              </div>

              <div className="pg-route">
                {transfer.type === "DEPOSIT" ? (
                  <>
                    <RouteWallet
                      label="From"
                      name="External funding source"
                      walletId={null}
                    />
                    <ArrowRight
                      size={18}
                      strokeWidth={1.9}
                      className="pg-route-arrow"
                      aria-hidden="true"
                    />
                    <RouteWallet
                      label="To"
                      name={transfer.toWalletName ?? transfer.fromWalletName ?? "Wallet"}
                      walletId={transfer.toWalletId ?? transfer.fromWalletId}
                    />
                  </>
                ) : transfer.type === "WITHDRAWAL" ? (
                  <>
                    <RouteWallet
                      label="From"
                      name={transfer.fromWalletName ?? transfer.toWalletName ?? "Wallet"}
                      walletId={transfer.fromWalletId ?? transfer.toWalletId}
                    />
                    <ArrowRight
                      size={18}
                      strokeWidth={1.9}
                      className="pg-route-arrow"
                      aria-hidden="true"
                    />
                    <RouteWallet
                      label="To"
                      name="External payout account"
                      walletId={null}
                    />
                  </>
                ) : (
                  <>
                    <RouteWallet
                      label="From"
                      name={transfer.fromWalletName ?? "Unknown wallet"}
                      walletId={transfer.fromWalletId}
                    />
                    <ArrowRight
                      size={18}
                      strokeWidth={1.9}
                      className="pg-route-arrow"
                      aria-hidden="true"
                    />
                    <RouteWallet
                      label="To"
                      name={transfer.toWalletName ?? "Unknown wallet"}
                      walletId={transfer.toWalletId}
                    />
                  </>
                )}
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Transaction ID</dt>
                  <dd className="pg-detail-mono">
                    <span>{transfer.id}</span>
                    <button
                      type="button"
                      className="pg-copy-button"
                      onClick={() => void copyReference()}
                      aria-label="Copy transaction ID"
                    >
                      {copied ? (
                        <Check size={14} strokeWidth={2} />
                      ) : (
                        <Copy size={14} strokeWidth={1.9} />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Type</dt>
                  <dd>{typeLabels[transfer.type]}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Reference</dt>
                  <dd className="pg-detail-mono">{transfer.reference}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Fee</dt>
                  <dd>{formatMoney(transfer.feeAmount, transfer.currency)}</dd>
                </div>
                {transfer.type === "WITHDRAWAL" && (
                  <div className="pg-detail-row">
                    <dt>Total debited</dt>
                    <dd>
                      {formatMoney(
                        minorUnitsToAmount(
                          toMinorUnits(transfer.amount) +
                            toMinorUnits(transfer.feeAmount),
                        ),
                        transfer.currency,
                      )}
                    </dd>
                  </div>
                )}
                {transfer.description && (
                  <div className="pg-detail-row">
                    <dt>Description</dt>
                    <dd>{transfer.description}</dd>
                  </div>
                )}
                {transfer.originalTransactionId && (
                  <div className="pg-detail-row">
                    <dt>Original transaction</dt>
                    <dd className="pg-detail-mono">
                      <Link
                        to={`/transactions/${transfer.originalTransactionId}`}
                        className="sp-text-link"
                      >
                        {transfer.originalTransactionId.slice(0, 12)}
                      </Link>
                    </dd>
                  </div>
                )}
                <div className="pg-detail-row">
                  <dt>Currency</dt>
                  <dd>{transfer.currency}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Status</dt>
                  <dd>{statusConfig[transfer.status].label}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Recorded at</dt>
                  <dd>{dateTimeFormatter.format(new Date(transfer.createdAt))}</dd>
                </div>
              </dl>
            </section>

            <aside className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Next steps</h2>
              </div>

              <div className="pg-stack">
                {transfer.type === "TRANSFER" && (
                  <Link to="/transfers" className="sp-button sp-button--primary">
                    Make another transfer
                    <ArrowUpRight size={14} strokeWidth={2} />
                  </Link>
                )}
                {(transfer.type === "DEPOSIT" ||
                  transfer.type === "WITHDRAWAL") && (
                  <Link to="/wallets" className="sp-button sp-button--primary">
                    Manage wallets
                    <ArrowUpRight size={14} strokeWidth={2} />
                  </Link>
                )}
                <Link to="/transactions" className="sp-button">
                  Back to transactions
                </Link>
                {(transfer.fromWalletId ?? transfer.toWalletId) && (
                  <Link
                    to={`/wallets/${transfer.fromWalletId ?? transfer.toWalletId}`}
                    className="sp-button"
                  >
                    Open wallet
                  </Link>
                )}
              </div>

              {refunds.length > 0 && (
                <>
                  <div className="pg-panel-head pg-panel-head--spaced">
                    <h2 className="pg-panel-title">Refund</h2>
                    <RotateCcw size={16} strokeWidth={1.9} />
                  </div>

                  <div className="pg-refund-list">
                    {refunds.map((refund) => (
                      <div key={refund.id} className="pg-refund-card">
                        <div className="pg-refund-head">
                          <div>
                            <span className="pg-ticket-ref">
                              {refund.reference}
                            </span>
                            <span className="pg-ticket-meta">
                              {new Intl.DateTimeFormat("id-ID", {
                                dateStyle: "medium",
                              }).format(new Date(refund.requestedAt))}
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
                        {refund.decisionNote && (
                          <p className="pg-note">
                            {refund.decisionNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              <p className="pg-note">
                Settled transactions cannot be edited. If something looks
                wrong, contact support with the transaction ID.
              </p>

              <Link to="/support" className="sp-button">
                Contact support
              </Link>
            </aside>
          </div>
        </>
      )}
    </>
  );
}

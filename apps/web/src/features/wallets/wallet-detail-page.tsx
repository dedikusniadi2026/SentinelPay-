import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
  Wallet as WalletIcon,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useWallet, useUpdateWalletName } from "./use-wallets";
import { WalletFunding } from "./wallet-funding";
import { useTransfers } from "../transactions/use-transfers";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import type { Transfer } from "../../types/transfer";
import type { WalletStatus } from "../../types/wallet";
import "../shared/pages.css";

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const statusConfig: Record<
  WalletStatus,
  { label: string; tone: "positive" | "neutral" | "negative" }
> = {
  ACTIVE: { label: "Active", tone: "positive" },
  FROZEN: { label: "Frozen", tone: "neutral" },
  CLOSED: { label: "Closed", tone: "negative" },
};

function counterpartyLabel(transfer: Transfer, outgoing: boolean): string {
  const name = outgoing ? transfer.toWalletName : transfer.fromWalletName;

  if (name) {
    return name;
  }

  return outgoing ? "External payout account" : "External funding source";
}

export function WalletDetailPage() {
  const { walletId } = useParams<{ walletId: string }>();
  const { wallet, isLoading, isError, refetch } = useWallet(walletId);
  const { transfers } = useTransfers();
  const renameMutation = useUpdateWalletName(walletId ?? "");

  const [editedName, setEditedName] = useState<
    { walletId: string; value: string } | null
  >(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const name =
    wallet && editedName?.walletId === wallet.id
      ? editedName.value
      : (wallet?.name ?? "");

  const relatedTransfers = transfers
    .filter(
      (transfer) =>
        transfer.fromWalletId === walletId ||
        transfer.toWalletId === walletId,
    )
    .slice(0, 5);

  async function copyWalletId() {
    if (!wallet) {
      return;
    }

    try {
      await navigator.clipboard.writeText(wallet.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({
        tone: "error",
        message: "Clipboard access is not available in this browser.",
      });
    }
  }

  function handleRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const trimmed = name.trim();

    if (trimmed.length === 0) {
      setFeedback({ tone: "error", message: "Wallet name is required." });
      return;
    }

    renameMutation.mutate(trimmed, {
      onSuccess: () => {
        setEditedName(null);
        setFeedback({ tone: "success", message: "Wallet name updated." });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to update this wallet."),
        });
      },
    });
  }

  if (!walletId) {
    return (
      <div className="pg-empty">
        <AlertCircle size={24} strokeWidth={1.7} />
        <strong>Wallet not found</strong>
        <span>The requested wallet identifier is missing.</span>
        <Link to="/wallets" className="sp-button">
          Back to wallets
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/wallets" className="pg-back">
        <ArrowLeft size={15} strokeWidth={2} />
        Back to wallets
      </Link>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading wallet…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={24} strokeWidth={1.7} />
          <strong>Unable to load this wallet</strong>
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

      {!isLoading && !isError && wallet && (
        <>
          <section className="pg-page-header">
            <div>
              <p className="sp-eyebrow">WALLET DETAILS</p>
              <h1 className="sp-page-title">{wallet.name}</h1>
              <p className="sp-page-description">
                Balance, account metadata and recent activity for this wallet.
              </p>
            </div>

            <span
              className={`pg-badge pg-badge--${statusConfig[wallet.status].tone}`}
            >
              <span
                className={`pg-badge-dot pg-badge-dot--${statusConfig[wallet.status].tone}`}
                aria-hidden="true"
              />
              {statusConfig[wallet.status].label}
            </span>
          </section>

          <div className="pg-grid-2">
            <section className="pg-panel pg-balance-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Available balance</h2>
                <span className="pg-panel-icon">
                  <WalletIcon size={17} strokeWidth={1.8} />
                </span>
              </div>
              <strong className="pg-balance-value">
                {formatMoney(wallet.balance, wallet.currency)}
              </strong>
              <span className="pg-balance-meta">
                {wallet.currency} wallet · {statusConfig[wallet.status].label}
              </span>

              <div className="pg-panel-actions">
                <Link to="/transfers" className="sp-button sp-button--primary">
                  Make a transfer
                </Link>
                <Link to="/transactions" className="sp-button">
                  View transactions
                </Link>
              </div>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Account details</h2>
                <ShieldCheck size={16} strokeWidth={1.9} />
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Wallet ID</dt>
                  <dd className="pg-detail-mono">
                    <span>{wallet.id}</span>
                    <button
                      type="button"
                      className="pg-copy-button"
                      onClick={() => void copyWalletId()}
                      aria-label="Copy wallet ID"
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
                  <dt>Currency</dt>
                  <dd>{wallet.currency}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Status</dt>
                  <dd>{statusConfig[wallet.status].label}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Created</dt>
                  <dd>{dateTimeFormatter.format(new Date(wallet.createdAt))}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Last updated</dt>
                  <dd>{dateTimeFormatter.format(new Date(wallet.updatedAt))}</dd>
                </div>
              </dl>
            </section>
          </div>

          <WalletFunding wallet={wallet} />

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Rename wallet</h2>
            </div>

            <form className="pg-form pg-form--inline" onSubmit={handleRename}>
              <label className="pg-field">
                <span className="pg-label">Wallet name</span>
                <input
                  className="pg-input"
                  type="text"
                  value={name}
                  onChange={(event) =>
                    setEditedName({
                      walletId: wallet.id,
                      value: event.target.value,
                    })
                  }
                  maxLength={80}
                  required
                />
              </label>
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={renameMutation.isPending}
              >
                {renameMutation.isPending ? "Saving…" : "Save changes"}
              </button>
            </form>

            {feedback && (
              <p className={`pg-feedback pg-feedback--${feedback.tone}`}>
                {feedback.message}
              </p>
            )}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Recent activity</h2>
              <Link to="/transactions" className="sp-text-link">
                View all
              </Link>
            </div>

            {relatedTransfers.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <span>No transactions involve this wallet yet.</span>
              </div>
            ) : (
              <ul className="pg-activity-list">
                {relatedTransfers.map((transfer) => {
                  const outgoing = transfer.fromWalletId === wallet.id;

                  return (
                    <li key={transfer.id}>
                      <Link
                        to={`/transactions/${transfer.id}`}
                        className="pg-activity-row"
                      >
                        <span
                          className={`pg-activity-direction ${
                            outgoing ? "is-out" : "is-in"
                          }`}
                        >
                          {outgoing ? "Out" : "In"}
                        </span>
                        <span className="pg-activity-main">
                          <strong>
                            {counterpartyLabel(transfer, outgoing)}
                          </strong>
                          <span>
                            {dateTimeFormatter.format(
                              new Date(transfer.createdAt),
                            )}
                          </span>
                        </span>
                        <span className="pg-activity-amount">
                          {outgoing ? "−" : "+"}
                          {formatMoney(transfer.amount, transfer.currency)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

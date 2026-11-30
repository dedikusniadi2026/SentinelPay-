import {
  ArrowLeftRight,
  ArrowUpRight,
  ExternalLink,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Link } from "react-router";

import { useTransfers } from "./use-transfers";
import { TransferForm } from "./transfer-form";
import { formatMoney } from "../../lib/money";
import type { Transfer } from "../../types/transfer";
import "./transfers.css";

const statusConfig: Record<
  Transfer["status"],
  { label: string; tone: "positive" | "negative" | "neutral" }
> = {
  PENDING: { label: "Pending", tone: "neutral" },
  COMPLETED: { label: "Completed", tone: "positive" },
  FAILED: { label: "Failed", tone: "negative" },
  REVERSED: { label: "Reversed", tone: "neutral" },
};

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function TransfersPage() {
  const { transfers, isLoading, isError, refetch } = useTransfers();

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL OPERATIONS</p>
          <h1 className="sp-page-title">Transfers</h1>
          <p className="sp-page-description">
            Move funds between your wallets and review every settled transfer.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={isLoading ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>

          <Link to="/wallets" className="sp-button sp-button--secondary">
            <Wallet size={15} strokeWidth={2} />
            Manage wallets
          </Link>
        </div>
      </section>

      <TransferForm />

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Transfer history</h2>
          {!isLoading && !isError && (
            <span className="pg-panel-hint">
              {transfers.length}{" "}
              {transfers.length === 1 ? "transfer" : "transfers"}
            </span>
          )}
        </div>

        {isLoading && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading transfers…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty">
            <strong>Unable to load transfers</strong>
            <span>We could not reach the transfer service.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && transfers.length === 0 && (
          <div className="pg-empty">
            <ArrowLeftRight size={24} strokeWidth={1.7} />
            <strong>No transfers yet</strong>
            <span>Your transfer history will appear here.</span>
          </div>
        )}

        {!isLoading && !isError && transfers.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table pg-table--stack">
              <thead>
                <tr>
                  <th>Transfer</th>
                  <th>Amount</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="pg-table-action">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((transfer) => {
                  const status = statusConfig[transfer.status];

                  return (
                    <tr key={transfer.id}>
                      <td>
                        <div className="pg-table-main">
                          <span className="pg-table-icon">
                            <ArrowLeftRight size={15} strokeWidth={1.9} />
                          </span>
                          <div>
                            <strong>
                              {transfer.fromWalletName ?? "Wallet"} →{" "}
                              {transfer.toWalletName ?? "Wallet"}
                            </strong>
                            <span className="pg-table-sub">
                              Internal wallet transfer
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="pg-table-amount" data-label="Amount">
                        {formatMoney(transfer.amount, transfer.currency)}
                        <span className="pg-table-sub">
                          {transfer.currency}
                        </span>
                      </td>
                      <td className="pg-table-date" data-label="Date">
                        {dateFormatter.format(new Date(transfer.createdAt))}
                        <span className="pg-table-sub">
                          Ref {transfer.id.slice(-6).toUpperCase()}
                        </span>
                      </td>
                      <td data-label="Status">
                        <span
                          className={`pg-badge pg-badge--${status.tone}`}
                        >
                          <span className="pg-badge-dot" aria-hidden="true" />
                          {status.label}
                        </span>
                      </td>
                      <td className="pg-table-action">
                        <Link
                          to={`/transactions/${transfer.id}`}
                          className="sp-text-link"
                        >
                          View
                          <ArrowUpRight size={12} strokeWidth={2} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tp-info-section">
        <div className="tp-info-card">
          <div className="tp-info-icon">
            <ShieldCheck size={19} strokeWidth={1.8} />
          </div>
          <div className="tp-info-content">
            <strong>Secure transfers</strong>
            <p>
              Every transfer is validated against your wallet ownership and
              balance before it settles.
            </p>
          </div>
          <Link to="/help" className="tp-info-link">
            Learn more
            <ExternalLink size={12} strokeWidth={2} />
          </Link>
        </div>

        <div className="tp-info-card">
          <div className="tp-info-icon tp-info-icon--receipt">
            <Receipt size={19} strokeWidth={1.8} />
          </div>
          <div className="tp-info-content">
            <strong>Transfer receipts</strong>
            <p>
              Each transfer keeps an immutable record of the source, destination
              and amount.
            </p>
          </div>
          <Link to="/wallets" className="tp-info-link">
            View wallets
            <ExternalLink size={12} strokeWidth={2} />
          </Link>
        </div>
      </section>

      <footer className="tp-footer">
        <span>© {new Date().getFullYear()} SentinelPay</span>
        <span>
          <ShieldCheck size={13} strokeWidth={1.8} />
          Secure financial workspace
        </span>
      </footer>
    </>
  );
}

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { downloadStatement } from "./transfer-api";
import { useTransactions } from "./use-transfers";
import { getApiErrorMessage } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import type {
  TransactionStatus,
  TransactionType,
} from "../../types/transfer";
import "../shared/pages.css";

const statusConfig: Record<
  TransactionStatus,
  { label: string; tone: "positive" | "negative" | "neutral" }
> = {
  COMPLETED: { label: "Completed", tone: "positive" },
  PENDING: { label: "Pending", tone: "neutral" },
  FAILED: { label: "Failed", tone: "negative" },
  REVERSED: { label: "Reversed", tone: "neutral" },
};

const typeLabels: Record<TransactionType, string> = {
  TRANSFER: "Transfer",
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  REVERSAL: "Reversal",
};

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const PAGE_SIZE = 20;

export function TransactionsPage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const [search, setSearch] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [typeFilter, setTypeFilter] = useState<TransactionType | "">("");
  const [statusFilter, setStatusFilter] = useState<TransactionStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementFrom, setStatementFrom] = useState("");
  const [statementTo, setStatementTo] = useState("");
  const [statementBusy, setStatementBusy] = useState(false);
  const [statementError, setStatementError] = useState<string | null>(null);
  const [statementFile, setStatementFile] = useState<string | null>(null);
  const [lastUrlQuery, setLastUrlQuery] = useState(initialQuery);

  if (lastUrlQuery !== initialQuery) {
    setLastUrlQuery(initialQuery);
    setSearch(initialQuery);
    setQuery(initialQuery.trim());
    setPage(1);
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [search]);

  const {
    transactions,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useTransactions({
    q: query || undefined,
    type: typeFilter || undefined,
    status: statusFilter || undefined,
    dateFrom: dateFrom ? `${dateFrom}T00:00:00.000Z` : undefined,
    dateTo: dateTo ? `${dateTo}T23:59:59.999Z` : undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const hasFilters = Boolean(
    query || typeFilter || statusFilter || dateFrom || dateTo,
  );

  function resetFilters() {
    setSearch("");
    setQuery("");
    setTypeFilter("");
    setStatusFilter("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  async function handleStatementDownload() {
    setStatementBusy(true);
    setStatementError(null);
    setStatementFile(null);

    try {
      const fileName = await downloadStatement({
        dateFrom: statementFrom || undefined,
        dateTo: statementTo || undefined,
      });

      setStatementFile(fileName);
      setStatementOpen(false);
    } catch (error) {
      setStatementError(
        getApiErrorMessage(error, "Unable to download the statement."),
      );
    } finally {
      setStatementBusy(false);
    }
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">LEDGER</p>
          <h1 className="sp-page-title">Transactions</h1>
          <p className="sp-page-description">
            Every wallet movement recorded by SentinelPay, newest first.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => {
              setStatementOpen((open) => !open);
              setStatementError(null);
            }}
            aria-expanded={statementOpen}
          >
            <Download size={15} strokeWidth={2} />
            Statement
          </button>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} />
            Refresh
          </button>
          <Link to="/transfers" className="sp-button sp-button--primary">
            New transfer
            <ArrowUpRight size={14} strokeWidth={2} />
          </Link>
        </div>
      </section>

      {statementOpen && (
        <section className="pg-panel" aria-label="Download statement">
          <div className="pg-toolbar">
            <label className="pg-filter">
              <span>From</span>
              <input
                type="date"
                value={statementFrom}
                onChange={(event) =>
                  setStatementFrom(event.target.value)
                }
                aria-label="Statement start date"
              />
            </label>

            <label className="pg-filter">
              <span>To</span>
              <input
                type="date"
                value={statementTo}
                onChange={(event) => setStatementTo(event.target.value)}
                aria-label="Statement end date"
              />
            </label>

            <button
              type="button"
              className="sp-button sp-button--primary"
              onClick={() => void handleStatementDownload()}
              disabled={statementBusy}
            >
              <Download size={15} strokeWidth={2} />
              {statementBusy ? "Preparing…" : "Download CSV"}
            </button>

            <button
              type="button"
              className="sp-button"
              onClick={() => setStatementOpen(false)}
              disabled={statementBusy}
            >
              Cancel
            </button>

            <span className="pg-note">
              Empty dates default to the last 30 days · max 366 days ·
              10,000 rows
            </span>
          </div>

          {statementError && (
            <p className="pg-feedback pg-feedback--error" role="alert">
              <AlertCircle size={14} strokeWidth={2} />
              {statementError}
            </p>
          )}
        </section>
      )}

      {statementFile && !statementOpen && (
        <p className="pg-feedback pg-feedback--success" role="status">
          <CheckCircle2 size={14} strokeWidth={2} />
          Downloaded {statementFile}
        </p>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head">
          <div>
            <h2 className="pg-panel-title">Transaction ledger</h2>
            <p className="pg-panel-hint">
              {isLoading
                ? "Loading records…"
                : `${total} ${total === 1 ? "record" : "records"} · Page ${page} of ${totalPages}`}
            </p>
          </div>
          {hasFilters && (
            <span className="pg-badge pg-badge--neutral">
              <span className="pg-badge-dot" aria-hidden="true" />
              Filtered
            </span>
          )}
        </div>

        <div className="pg-toolbar">
          <label className="pg-search">
            <Search size={15} strokeWidth={2} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search reference, wallet or description"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search transactions"
            />
          </label>

          <label className="pg-filter">
            <span>Type</span>
            <select
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value as TransactionType | "");
                setPage(1);
              }}
              aria-label="Filter by type"
            >
              <option value="">All</option>
              <option value="TRANSFER">Transfer</option>
              <option value="DEPOSIT">Deposit</option>
              <option value="WITHDRAWAL">Withdrawal</option>
              <option value="REVERSAL">Reversal</option>
            </select>
          </label>

          <label className="pg-filter">
            <span>Status</span>
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as TransactionStatus | "",
                );
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="">All</option>
              <option value="COMPLETED">Completed</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
              <option value="REVERSED">Reversed</option>
            </select>
          </label>

          <label className="pg-filter">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
              aria-label="Filter from date"
            />
          </label>

          <label className="pg-filter">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              aria-label="Filter to date"
            />
          </label>

          {hasFilters && (
            <button
              type="button"
              className="sp-button sp-button--ghost"
              onClick={resetFilters}
            >
              Clear filters
            </button>
          )}
        </div>

        {isLoading && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading transactions…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty">
            <AlertCircle size={24} strokeWidth={1.7} />
            <strong>Unable to load transactions</strong>
            <span>The transaction service could not be reached.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && transactions.length === 0 && (
          <div className="pg-empty">
            <ArrowLeftRight size={24} strokeWidth={1.7} />
            <strong>No transactions found</strong>
            <span>
              {hasFilters
                ? "Try adjusting your filters."
                : "Your transaction history will appear here."}
            </span>
            <Link to="/transfers" className="sp-button sp-button--primary">
              Make a transfer
            </Link>
          </div>
        )}

        {!isLoading && !isError && transactions.length > 0 && (
          <>
            <div className="pg-table-wrap">
              <table className="pg-table pg-table--stack">
                <thead>
                  <tr>
                    <th scope="col">Transaction</th>
                    <th scope="col">Type</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Date</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="pg-visually-hidden">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => {
                    const status = statusConfig[transaction.status];
                    const route =
                      transaction.type === "TRANSFER"
                        ? `${transaction.fromWalletName ?? "Wallet"} → ${
                            transaction.toWalletName ?? "Wallet"
                          }`
                        : transaction.type === "DEPOSIT"
                          ? `Deposit into ${
                              transaction.toWalletName ?? "wallet"
                            }`
                          : transaction.type === "WITHDRAWAL"
                            ? `Withdrawal from ${
                                transaction.fromWalletName ?? "wallet"
                              }`
                            : `Reversal of ${
                                transaction.originalTransactionId?.slice(
                                  0,
                                  8,
                                ) ?? "transaction"
                              }`;

                    return (
                      <tr key={transaction.id}>
                        <td>
                          <div className="pg-table-main">
                            <span className="pg-table-icon">
                              <ArrowLeftRight size={15} strokeWidth={1.9} />
                            </span>
                            <span>
                              <strong>{route}</strong>
                              <span className="pg-table-sub">
                                {transaction.reference}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td data-label="Type">
                          {typeLabels[transaction.type]}
                        </td>
                        <td className="pg-table-amount" data-label="Amount">
                          {formatMoney(
                            transaction.amount,
                            transaction.currency,
                          )}
                          {transaction.feeAmount !== "0.00" && (
                            <span className="pg-table-sub">
                              Fee{" "}
                              {formatMoney(
                                transaction.feeAmount,
                                transaction.currency,
                              )}
                            </span>
                          )}
                        </td>
                        <td className="pg-table-date" data-label="Date">
                          {dateFormatter.format(
                            new Date(transaction.createdAt),
                          )}
                        </td>
                        <td data-label="Status">
                          <span
                            className={`pg-badge pg-badge--${status.tone}`}
                          >
                            {transaction.status === "COMPLETED" ? (
                              <CheckCircle2 size={13} strokeWidth={2} />
                            ) : transaction.status === "PENDING" ? (
                              <Clock size={13} strokeWidth={2} />
                            ) : (
                              <XCircle size={13} strokeWidth={2} />
                            )}
                            {status.label}
                          </span>
                        </td>
                        <td className="pg-table-action">
                          <Link
                            to={`/transactions/${transaction.id}`}
                            className="sp-text-link"
                            aria-label={`View transaction ${transaction.id}`}
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              className="pg-ledger-foot"
              role="navigation"
              aria-label="Transaction pagination"
            >
              <span className="pg-note">
                Page {page} of {totalPages} · {total} records
              </span>
              <div className="pg-ledger-pager">
                <button
                  type="button"
                  className="sp-button sp-button--sm"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={page <= 1 || isFetching}
                >
                  <ChevronLeft size={14} strokeWidth={2} />
                  Previous
                </button>
                <button
                  type="button"
                  className="sp-button sp-button--sm"
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  disabled={page >= totalPages || isFetching}
                >
                  Next
                  <ChevronRight size={14} strokeWidth={2} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}

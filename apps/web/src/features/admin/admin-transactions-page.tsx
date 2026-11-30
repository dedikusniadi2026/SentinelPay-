import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Flag,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { useAdminTransactions } from "./admin-api";
import {
  formatAdminDate,
  reviewStatusTone,
  transactionStatusTone,
  transactionTypeLabels,
} from "./admin-format";
import { formatMoney } from "../../lib/money";
import type {
  ReviewStatus,
  TransactionStatus,
  TransactionType,
} from "../../types/transfer";

const PAGE_SIZE = 25;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AdminTransactionsPageProps {
  title?: string;
  description?: string;
  defaultType?: TransactionType | "";
  emphasizeReview?: boolean;
}

export function AdminTransactionsPage({
  title = "Transfer monitoring",
  description = "Review ledger movements, filter by status and open a transaction for compliance review.",
  defaultType = "",
  emphasizeReview = true,
}: AdminTransactionsPageProps) {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TransactionType | "">(
    defaultType,
  );
  const [statusFilter, setStatusFilter] = useState<TransactionStatus | "">("");
  const [reviewFilter, setReviewFilter] = useState<ReviewStatus | "">("");
  const [page, setPage] = useState(1);

  const userParam = searchParams.get("userId") ?? "";
  const userId = UUID_PATTERN.test(userParam) ? userParam : undefined;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [search]);

  const {
    items: transactions,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminTransactions({
    q: query || undefined,
    type: typeFilter || undefined,
    status: statusFilter || undefined,
    reviewStatus: reviewFilter || undefined,
    userId,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL OPERATIONS</p>
          <h1 className="sp-page-title">{title}</h1>
          <p className="sp-page-description">{description}</p>
        </div>
      </section>

      <section className="pg-panel">
      <div className="pg-toolbar">
        <label className="pg-search">
          <Search size={15} strokeWidth={2} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search reference or description"
            aria-label="Search transactions by reference or description"
          />
        </label>

        <label className="pg-filter">
          <span className="pg-label">Type</span>
          <select
            className="pg-select"
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value as TransactionType | "");
              setPage(1);
            }}
          >
            <option value="">All types</option>
            <option value="TRANSFER">Transfer</option>
            <option value="DEPOSIT">Deposit</option>
            <option value="WITHDRAWAL">Withdrawal</option>
            <option value="REVERSAL">Reversal</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Status</span>
          <select
            className="pg-select"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as TransactionStatus | "");
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="REVERSED">Reversed</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Review</span>
          <select
            className="pg-select"
            value={reviewFilter}
            onChange={(event) => {
              setReviewFilter(event.target.value as ReviewStatus | "");
              setPage(1);
            }}
          >
            <option value="">All reviews</option>
            <option value="UNREVIEWED">Unreviewed</option>
            <option value="CLEARED">Cleared</option>
            <option value="FLAGGED">Flagged</option>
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

      {userId && (
        <div className="pg-feedback pg-feedback--info">
          <Flag size={16} strokeWidth={2} />
          <span>
            Showing transactions for account {userId.slice(0, 8).toUpperCase()}.
          </span>
          <Link to="/admin/transactions" className="sp-text-link">
            <X size={13} strokeWidth={2} />
            Clear filter
          </Link>
        </div>
      )}

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading transactions…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load transactions</strong>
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
          <ArrowLeftRight size={22} strokeWidth={1.7} />
          <strong>No matching transactions</strong>
          <span>Try adjusting the search or filters.</span>
        </div>
      )}

      {!isLoading && !isError && transactions.length > 0 && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Transaction</th>
                  <th scope="col">Account</th>
                  <th scope="col">Type</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Review</th>
                  <th scope="col">Date</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>
                      <strong className="pg-table-mono">
                        {transaction.reference}
                      </strong>
                      <span className="pg-table-sub">
                        {transaction.description ?? "No description"}
                      </span>
                    </td>
                    <td>
                      <Link
                        to={`/admin/users/${transaction.userId}`}
                        className="sp-text-link"
                      >
                        {transaction.userEmail}
                      </Link>
                    </td>
                    <td>{transactionTypeLabels[transaction.type]}</td>
                    <td className="pg-table-amount">
                      {formatMoney(transaction.amount, transaction.currency)}
                    </td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${
                          transactionStatusTone[transaction.status]
                        }`}
                      >
                        {transaction.status}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${
                          reviewStatusTone[transaction.reviewStatus]
                        }`}
                      >
                        {transaction.reviewStatus}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(transaction.createdAt)}
                    </td>
                    <td className="pg-table-action">
                      <Link
                        to={`/admin/transactions/${transaction.id}`}
                        className="sp-text-link"
                      >
                        {emphasizeReview ? "Review" : "View"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="pg-header-actions"
            role="navigation"
            aria-label="Transaction monitor pagination"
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
              Page {page} of {totalPages} · {total} transactions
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

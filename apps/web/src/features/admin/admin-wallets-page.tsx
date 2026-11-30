import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  RefreshCw,
  Search,
  Unlock,
  Wallet as WalletIcon,
  XCircle,
} from "lucide-react";
import { Link } from "react-router";

import {
  useAdminWallets,
  useUpdateWalletStatus,
} from "./admin-api";
import { formatAdminDate, walletStatusTone } from "./admin-format";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import type { WalletStatus } from "../../types/wallet";

const PAGE_SIZE = 25;

export function AdminWalletsPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<WalletStatus | "">("");
  const [currencyFilter, setCurrencyFilter] = useState<"IDR" | "USD" | "">("");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const updateWallet = useUpdateWalletStatus();
  const confirm = useConfirm();

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [search]);

  const {
    items: wallets,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminWallets({
    q: query || undefined,
    status: statusFilter || undefined,
    currency: currencyFilter || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  async function handleStatusChange(
    walletId: string,
    walletName: string,
    status: WalletStatus,
  ) {
    const approved = await confirm({
      title: "Change wallet status?",
      description: `Wallet “${walletName}” will be set to ${status}.`,
      confirmLabel: "Update wallet",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    updateWallet.mutate(
      { walletId, status },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Wallet status updated.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update the wallet status.",
            ),
          });
        },
      },
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">Wallet oversight</h1>
          <p className="sp-page-description">
            Inspect balances and change the operational status of customer
            wallets.
          </p>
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
            placeholder="Search wallet or owner"
            aria-label="Search wallets by name or owner"
          />
        </label>

        <label className="pg-filter">
          <span className="pg-label">Status</span>
          <select
            className="pg-select"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as WalletStatus | "");
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="FROZEN">Frozen</option>
            <option value="CLOSED">Closed</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Currency</span>
          <select
            className="pg-select"
            value={currencyFilter}
            onChange={(event) => {
              setCurrencyFilter(event.target.value as "IDR" | "USD" | "");
              setPage(1);
            }}
          >
            <option value="">All currencies</option>
            <option value="IDR">IDR</option>
            <option value="USD">USD</option>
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

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading wallets…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load wallets</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && wallets.length === 0 && (
        <div className="pg-empty">
          <WalletIcon size={22} strokeWidth={1.7} />
          <strong>No matching wallets</strong>
          <span>Try adjusting the search or filters.</span>
        </div>
      )}

      {!isLoading && !isError && wallets.length > 0 && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Wallet</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Balance</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {wallets.map((wallet) => (
                  <tr key={wallet.id}>
                    <td>
                      <div className="pg-table-main">
                        <span className="pg-table-icon">
                          <WalletIcon size={15} strokeWidth={1.9} />
                        </span>
                        <span>
                          <strong>{wallet.name}</strong>
                          <span className="pg-table-sub pg-table-mono">
                            {wallet.id.slice(0, 8).toUpperCase()}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <Link
                        to={`/admin/users/${wallet.userId}`}
                        className="sp-text-link"
                      >
                        {wallet.userEmail}
                      </Link>
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(wallet.balance, wallet.currency)}
                    </td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${
                          walletStatusTone[wallet.status]
                        }`}
                      >
                        {wallet.status}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(wallet.createdAt)}
                    </td>
                    <td className="pg-table-action">
                      <div className="pg-header-actions">
                        {wallet.status !== "ACTIVE" && (
                          <button
                            type="button"
                            className="sp-button"
                            onClick={() =>
                              void handleStatusChange(
                                wallet.id,
                                wallet.name,
                                "ACTIVE",
                              )
                            }
                            disabled={updateWallet.isPending}
                          >
                            <Unlock size={13} strokeWidth={2} />
                            Reactivate
                          </button>
                        )}
                        {wallet.status === "ACTIVE" && (
                          <button
                            type="button"
                            className="sp-button"
                            onClick={() =>
                              void handleStatusChange(
                                wallet.id,
                                wallet.name,
                                "FROZEN",
                              )
                            }
                            disabled={updateWallet.isPending}
                          >
                            <Lock size={13} strokeWidth={2} />
                            Freeze
                          </button>
                        )}
                        {wallet.status !== "CLOSED" && (
                          <button
                            type="button"
                            className="sp-button"
                            onClick={() =>
                              void handleStatusChange(
                                wallet.id,
                                wallet.name,
                                "CLOSED",
                              )
                            }
                            disabled={updateWallet.isPending}
                          >
                            <XCircle size={13} strokeWidth={2} />
                            Close
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="pg-header-actions"
            role="navigation"
            aria-label="Wallet monitor pagination"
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
              Page {page} of {totalPages} · {total} wallets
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

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { Link } from "react-router";

import { useAdminUsers } from "./admin-api";
import {
  formatAdminDate,
  roleTone,
  userStatusTone,
} from "./admin-format";
import { ALL_ROLES, roleLabels } from "../../lib/permissions";
import type { UserRole, UserStatus } from "../../types/auth";

const PAGE_SIZE = 25;

export function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [search]);

  const {
    items: users,
    total,
    totalPages,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminUsers({
    q: query || undefined,
    role: roleFilter || undefined,
    status: statusFilter || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">User management</h1>
          <p className="sp-page-description">
            Search accounts, review role assignments and open a profile for
            account actions.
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
            placeholder="Search by email"
            aria-label="Search users by email"
          />
        </label>

        <label className="pg-filter">
          <span className="pg-label">Role</span>
          <select
            className="pg-select"
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value as UserRole | "");
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            {ALL_ROLES.map((role) => (
              <option key={role} value={role}>
                {roleLabels[role]}
              </option>
            ))}
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Status</span>
          <select
            className="pg-select"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as UserStatus | "");
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CLOSED">Closed</option>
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

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading accounts…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load user accounts</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && users.length === 0 && (
        <div className="pg-empty">
          <Users size={22} strokeWidth={1.7} />
          <strong>No matching accounts</strong>
          <span>Try adjusting the search or filters.</span>
        </div>
      )}

      {!isLoading && !isError && users.length > 0 && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Wallets</th>
                  <th scope="col">Transactions</th>
                  <th scope="col">Last login</th>
                  <th scope="col">
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <div className="pg-table-main">
                        <span className="pg-table-icon">
                          <Users size={15} strokeWidth={1.9} />
                        </span>
                        <span>
                          <strong>{account.email}</strong>
                          <span className="pg-table-sub">
                            Joined {formatAdminDate(account.createdAt)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${roleTone[account.role]}`}
                      >
                        {account.role}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${
                          userStatusTone[account.status]
                        }`}
                      >
                        {account.status}
                      </span>
                    </td>
                    <td>{account.walletCount}</td>
                    <td>{account.transactionCount}</td>
                    <td className="pg-table-date">
                      {formatAdminDate(account.lastLoginAt)}
                    </td>
                    <td className="pg-table-action">
                      <Link
                        to={`/admin/users/${account.id}`}
                        className="sp-text-link"
                      >
                        Manage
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
            aria-label="User directory pagination"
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
              Page {page} of {totalPages} · {total} accounts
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

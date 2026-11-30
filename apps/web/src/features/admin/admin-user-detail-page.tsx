import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Wallet as WalletIcon,
  XCircle,
} from "lucide-react";
import { Link, useParams } from "react-router";

import {
  useAdminUser,
  useUpdateUserRole,
  useUpdateUserStatus,
  useUpdateWalletStatus,
} from "./admin-api";
import {
  formatAdminDate,
  reviewStatusTone,
  roleTone,
  transactionStatusTone,
  transactionTypeLabels,
  userStatusTone,
  walletStatusTone,
} from "./admin-format";
import { useAuth } from "../auth/auth-context";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import {
  ALL_ROLES,
  can,
  roleLabels,
  roleLevel,
} from "../../lib/permissions";
import type { UserRole, UserStatus } from "../../types/auth";
import type { WalletStatus } from "../../types/wallet";

type Feedback = { tone: "success" | "error"; message: string } | null;

export function AdminUserDetailPage() {
  const { userId } = useParams<{ userId: string }>();
  const { user: actor } = useAuth();
  const confirm = useConfirm();
  const { detail, isLoading, isError, refetch } = useAdminUser(userId);
  const updateStatus = useUpdateUserStatus();
  const updateRole = useUpdateUserRole();
  const updateWallet = useUpdateWalletStatus();

  const [nextStatus, setNextStatus] = useState<UserStatus | "">("");
  const [statusReason, setStatusReason] = useState("");
  const [nextRole, setNextRole] = useState<UserRole | "">("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  const canChangeRoles = can(actor, "roles:manage");
  const canManageAccount = Boolean(
    detail &&
      actor &&
      detail.user.id !== actor.id &&
      roleLevel[detail.user.role] < roleLevel[actor.role],
  );

  async function handleStatusChange() {
    if (!userId || !detail || !nextStatus) {
      return;
    }

    const approved = await confirm({
      title: "Change account status?",
      description: `${detail.user.email} will be set to ${nextStatus}. This takes effect immediately.`,
      confirmLabel: "Update status",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    updateStatus.mutate(
      {
        userId,
        status: nextStatus,
        reason: statusReason.trim() || undefined,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Account status updated.",
          });
          setNextStatus("");
          setStatusReason("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update the account status.",
            ),
          });
        },
      },
    );
  }

  async function handleRoleChange() {
    if (!userId || !detail || !nextRole) {
      return;
    }

    const approved = await confirm({
      title: "Change account role?",
      description: `${detail.user.email} will receive the ${nextRole} role. Permissions apply immediately.`,
      confirmLabel: "Update role",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    updateRole.mutate(
      { userId, role: nextRole },
      {
        onSuccess: () => {
          setFeedback({ tone: "success", message: "Account role updated." });
          setNextRole("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update the account role.",
            ),
          });
        },
      },
    );
  }

  async function handleWalletStatus(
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

  if (!userId) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>User not found</strong>
        <Link to="/admin/users" className="sp-button">
          Back to directory
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/admin/users" className="pg-back">
        <ArrowLeft size={15} strokeWidth={2} />
        Back to user directory
      </Link>

      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">USER ACCOUNT</p>
          <h1 className="sp-page-title">
            {detail?.user.email ?? "Account detail"}
          </h1>
          <p className="sp-page-description">
            Review account status, role assignment, wallets and recent ledger
            activity.
          </p>
        </div>
      </section>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading account…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load this account</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && detail && (
        <>
          <div className="pg-grid-2">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Account</h2>
                <ShieldCheck size={16} strokeWidth={1.9} />
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Email</dt>
                  <dd>{detail.user.email}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Role</dt>
                  <dd>
                    <span
                      className={`pg-badge pg-badge--${
                        roleTone[detail.user.role]
                      }`}
                    >
                      {detail.user.role}
                    </span>
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Status</dt>
                  <dd>
                    <span
                      className={`pg-badge pg-badge--${
                        userStatusTone[detail.user.status]
                      }`}
                    >
                      {detail.user.status}
                    </span>
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Email verified</dt>
                  <dd>{detail.user.emailVerifiedAt ? "Yes" : "No"}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Active sessions</dt>
                  <dd>{detail.activeSessions}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Last login</dt>
                  <dd>{formatAdminDate(detail.user.lastLoginAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Joined</dt>
                  <dd>{formatAdminDate(detail.user.createdAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>User ID</dt>
                  <dd className="pg-detail-mono">{detail.user.id}</dd>
                </div>
              </dl>
            </section>

            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Account controls</h2>
              </div>

              {canManageAccount ? (
                <div className="pg-form">
                  <label className="pg-field">
                    <span className="pg-label">Account status</span>
                    <select
                      className="pg-select"
                      value={nextStatus}
                      onChange={(event) =>
                        setNextStatus(event.target.value as UserStatus | "")
                      }
                    >
                      <option value="">Choose a status</option>
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </label>

                  <label className="pg-field">
                    <span className="pg-label">Reason (optional)</span>
                    <input
                      className="pg-input"
                      type="text"
                      value={statusReason}
                      onChange={(event) =>
                        setStatusReason(event.target.value)
                      }
                      maxLength={500}
                      placeholder="Recorded in the audit log"
                    />
                  </label>

                  <button
                    type="button"
                    className="sp-button sp-button--primary"
                    onClick={() => void handleStatusChange()}
                    disabled={!nextStatus || updateStatus.isPending}
                  >
                    {updateStatus.isPending
                      ? "Updating…"
                      : "Apply status change"}
                  </button>
                </div>
              ) : (
                <p className="pg-note">
                  {detail.user.id === actor?.id
                    ? "You cannot change the status of your own account."
                    : "You cannot manage an account with equal or higher privileges."}
                </p>
              )}

              {canChangeRoles && canManageAccount && (
                <div className="pg-form">
                  <label className="pg-field">
                    <span className="pg-label">Account role</span>
                    <select
                      className="pg-select"
                      value={nextRole}
                      onChange={(event) =>
                        setNextRole(event.target.value as UserRole | "")
                      }
                    >
                      <option value="">Choose a role</option>
                      {ALL_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {roleLabels[role]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    className="sp-button"
                    onClick={() => void handleRoleChange()}
                    disabled={!nextRole || updateRole.isPending}
                  >
                    {updateRole.isPending ? "Updating…" : "Change role"}
                  </button>
                </div>
              )}

              <p className="pg-note">
                {canChangeRoles
                  ? "Role changes require super admin privileges and are audited."
                  : "Only a super admin can change account roles."}
              </p>
            </section>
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

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Wallets</h2>
              <WalletIcon size={16} strokeWidth={1.9} />
            </div>

            {detail.wallets.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <span>This account has no wallets.</span>
              </div>
            ) : (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th scope="col">Wallet</th>
                      <th scope="col">Currency</th>
                      <th scope="col">Balance</th>
                      <th scope="col">Status</th>
                      <th scope="col">
                        <span className="pg-visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.wallets.map((wallet) => (
                      <tr key={wallet.id}>
                        <td>
                          <strong>{wallet.name}</strong>
                          <span className="pg-table-sub pg-table-mono">
                            {wallet.id.slice(0, 8).toUpperCase()}
                          </span>
                        </td>
                        <td>{wallet.currency}</td>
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
                        <td className="pg-table-action">
                          <div className="pg-header-actions">
                            {wallet.status !== "ACTIVE" && (
                              <button
                                type="button"
                                className="sp-button"
                                onClick={() =>
                                  void handleWalletStatus(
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
                                  void handleWalletStatus(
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
                                  void handleWalletStatus(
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
            )}
          </section>

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Recent transactions</h2>
              <Link
                to={`/admin/transactions?userId=${detail.user.id}`}
                className="sp-text-link"
              >
                View all
              </Link>
            </div>

            {detail.transactions.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <span>No transactions for this account.</span>
              </div>
            ) : (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th scope="col">Transaction</th>
                      <th scope="col">Type</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Status</th>
                      <th scope="col">Review</th>
                      <th scope="col">Date</th>
                      <th scope="col">
                        <span className="pg-visually-hidden">Details</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.transactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td className="pg-table-mono">
                          {transaction.reference}
                        </td>
                        <td>{transactionTypeLabels[transaction.type]}</td>
                        <td className="pg-table-amount">
                          {formatMoney(
                            transaction.amount,
                            transaction.currency,
                          )}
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
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}

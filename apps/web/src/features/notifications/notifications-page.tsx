import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bell,
  CheckCheck,
  Info,
  LifeBuoy,
  LogIn,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router";

import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "./use-notifications";
import { NotificationPreferencesPanel } from "./notification-preferences-panel";
import type { AppNotificationType } from "../../types/notification";
import { getApiErrorMessage } from "../../lib/errors";
import "../shared/pages.css";

const typeConfig: Record<
  AppNotificationType,
  { label: string; icon: typeof Bell }
> = {
  WELCOME: { label: "Account", icon: Sparkles },
  TRANSFER: { label: "Transfer", icon: ArrowLeftRight },
  DEPOSIT: { label: "Deposit", icon: ArrowDownToLine },
  WITHDRAWAL: { label: "Withdrawal", icon: ArrowUpFromLine },
  SECURITY: { label: "Security", icon: ShieldCheck },
  LOGIN: { label: "Sign-in", icon: LogIn },
  SYSTEM: { label: "System", icon: Info },
  SUPPORT: { label: "Support", icon: LifeBuoy },
  REFUND: { label: "Refund", icon: RotateCcw },
};

const transactionTypes = new Set<AppNotificationType>([
  "TRANSFER",
  "DEPOSIT",
  "WITHDRAWAL",
]);

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

type Filter = "ALL" | "UNREAD";

export function NotificationsPage() {
  const { notifications, isLoading, isError, refetch } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [actionError, setActionError] = useState<string | null>(null);

  const unreadCount = notifications.filter(
    (notification) => notification.readAt === null,
  ).length;

  const visible = useMemo(
    () =>
      filter === "UNREAD"
        ? notifications.filter((notification) => notification.readAt === null)
        : notifications,
    [filter, notifications],
  );

  function handleMarkRead(notificationId: string) {
    setActionError(null);

    markRead.mutate(notificationId, {
      onError: (error) => {
        setActionError(
          getApiErrorMessage(error, "Unable to update this notification."),
        );
      },
    });
  }

  function handleMarkAllRead() {
    setActionError(null);

    markAllRead.mutate(undefined, {
      onError: (error) => {
        setActionError(
          getApiErrorMessage(error, "Unable to update notifications."),
        );
      },
    });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">INBOX</p>
          <h1 className="sp-page-title">Notifications</h1>
          <p className="sp-page-description">
            Account activity, transfer receipts and security notices.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} />
            Refresh
          </button>
          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0 || markAllRead.isPending}
          >
            <CheckCheck size={15} strokeWidth={2} />
            {markAllRead.isPending ? "Marking…" : "Mark all read"}
          </button>
        </div>
      </section>

      <section className="pg-panel">
        <div className="pg-tabs" role="tablist" aria-label="Notification filter">
          <button
            type="button"
            role="tab"
            aria-selected={filter === "ALL"}
            className={`pg-tab ${filter === "ALL" ? "is-active" : ""}`}
            onClick={() => setFilter("ALL")}
          >
            All
            <span className="pg-tab-count">{notifications.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "UNREAD"}
            className={`pg-tab ${filter === "UNREAD" ? "is-active" : ""}`}
            onClick={() => setFilter("UNREAD")}
          >
            Unread
            <span className="pg-tab-count">{unreadCount}</span>
          </button>
        </div>

        {actionError && (
          <p className="pg-feedback pg-feedback--error">{actionError}</p>
        )}

        {isLoading && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading notifications…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty">
            <AlertCircle size={24} strokeWidth={1.7} />
            <strong>Unable to load notifications</strong>
            <span>The notification service could not be reached.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && notifications.length === 0 && (
          <div className="pg-empty">
            <Bell size={24} strokeWidth={1.7} />
            <strong>No notifications yet</strong>
            <span>
              Account and transfer updates will show up here.
            </span>
            <Link to="/wallets" className="sp-button">
              Go to wallets
            </Link>
          </div>
        )}

        {!isLoading && !isError && notifications.length > 0 && visible.length === 0 && (
          <div className="pg-empty">
            <CheckCheck size={24} strokeWidth={1.7} />
            <strong>You are all caught up</strong>
            <span>No unread notifications remain.</span>
          </div>
        )}

        {!isLoading && !isError && visible.length > 0 && (
          <ul className="pg-notification-list">
            {visible.map((notification) => {
              const config = typeConfig[notification.type];
              const Icon = config.icon;
              const isUnread = notification.readAt === null;

              return (
                <li
                  key={notification.id}
                  className={`pg-notification ${
                    isUnread ? "is-unread" : ""
                  }`}
                >
                  <span
                    className={`pg-notification-icon pg-notification-icon--${notification.type.toLowerCase()}`}
                  >
                    <Icon size={17} strokeWidth={1.9} />
                  </span>

                  <div className="pg-notification-body">
                    <div className="pg-notification-head">
                      <strong>{notification.title}</strong>
                      <span className="pg-notification-type">
                        {config.label}
                      </span>
                    </div>
                    <p>{notification.body}</p>
                    <span className="pg-notification-time">
                      {dateFormatter.format(new Date(notification.createdAt))}
                    </span>
                  </div>

                  <div className="pg-notification-actions">
                    {isUnread ? (
                      <button
                        type="button"
                        className="sp-button"
                        onClick={() => handleMarkRead(notification.id)}
                        disabled={markRead.isPending}
                      >
                        Mark read
                      </button>
                    ) : (
                      <span className="pg-read-label">Read</span>
                    )}
                    {transactionTypes.has(notification.type) && (
                      <Link to="/transactions" className="sp-text-link">
                        View
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <NotificationPreferencesPanel />
    </>
  );
}

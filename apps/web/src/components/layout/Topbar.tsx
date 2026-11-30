import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";

import { useDashboard } from "../../features/dashboard/use-dashboard";
import { useTheme } from "../../features/theme/use-theme";
import { useUnreadCount } from "../../features/notifications/use-notifications";
import { useI18n } from "../../lib/i18n";
import { displayNameFromEmail } from "../../lib/display-name";
import { Breadcrumbs } from "./Breadcrumbs";
import { resolveBreadcrumbs } from "./navigation";

interface TopbarProps {
  userName?: string;
  onMenuClick?: () => void;
  canViewNotifications?: boolean;
  onLogout?: () => void;
  isLoggingOut?: boolean;
}

export function Topbar({
  userName = "SentinelPay User",
  onMenuClick,
  canViewNotifications = true,
  onLogout,
  isLoggingOut = false,
}: TopbarProps) {
  const { apiStatus, isCheckingApi } = useDashboard();
  const { theme, toggleTheme } = useTheme();
  const { unreadCount } = useUnreadCount(canViewNotifications);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [searchTerm, setSearchTerm] = useState("");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const accountRef = useRef<HTMLDivElement>(null);

  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setIsMenuOpen(false);
  }

  const displayName = displayNameFromEmail(userName);
  const isStaffArea = pathname.startsWith("/admin");
  const crumbs = resolveBreadcrumbs(pathname);
  const pageTitle = crumbs[crumbs.length - 1] ?? t("Dashboard");
  const isLight = theme === "light";
  const themeActionLabel = isLight
    ? t("Switch to dark theme")
    : t("Switch to light theme");

  const status =
    isCheckingApi ? "checking" : apiStatus === "online" ? "online" : "offline";

  const statusLabels = {
    online: t("System operational"),
    offline: t("System unavailable"),
    checking: t("Checking system"),
  };

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        setIsMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchTerm.trim();
    navigate(
      query
        ? `/transactions?q=${encodeURIComponent(query)}`
        : "/transactions",
    );
  }

  return (
    <header className="sp-topbar">
      <button
        type="button"
        className="sp-topbar-menu"
        onClick={onMenuClick}
        aria-label={t("Open navigation")}
      >
        <Menu size={20} />
      </button>

      <div className="sp-topbar-context">
        <Breadcrumbs showCurrent={false} />
        <h1 className="sp-topbar-page-title">{t(pageTitle)}</h1>
      </div>

      <form
        className="sp-topbar-search"
        role="search"
        onSubmit={handleSearchSubmit}
      >
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        <input
          type="search"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder={t("Search transactions, wallets, goals")}
          aria-label={t("Search transactions, wallets, goals")}
        />
      </form>

      <div className="sp-topbar-actions">
        <span className="sp-env-badge" title={t("Environment")}>
          {import.meta.env.PROD ? "LIVE" : "SANDBOX"}
        </span>

        <div className={`sp-system-status ${status}`}>
          <span className="sp-status-dot" />
          <span>{statusLabels[status]}</span>
        </div>

        <button
          type="button"
          className="sp-theme-toggle"
          onClick={toggleTheme}
          aria-label={themeActionLabel}
          title={themeActionLabel}
        >
          <span
            className={`sp-theme-option ${isLight ? "is-active" : ""}`}
            aria-hidden="true"
          >
            <Sun size={15} strokeWidth={2} />
          </span>
          <span
            className={`sp-theme-option ${isLight ? "" : "is-active"}`}
            aria-hidden="true"
          >
            <Moon size={15} strokeWidth={2} />
          </span>
        </button>

        {canViewNotifications && (
          <Link
            to="/notifications"
            className="sp-icon-button"
            aria-label={
              unreadCount > 0
                ? t("Notifications, {count} unread", { count: unreadCount })
                : t("Notifications")
            }
            title={t("Notifications")}
          >
            <Bell size={17} strokeWidth={1.9} />
            {unreadCount > 0 && (
              <span className="sp-notification-count" aria-hidden="true">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>
        )}
      </div>

      <div className="sp-topbar-account" ref={accountRef}>
        <button
          type="button"
          className="sp-topbar-user"
          onClick={() => setIsMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
        >
          <span className="sp-topbar-avatar" aria-hidden="true">
            {displayName ? (
              displayName.charAt(0)
            ) : (
              <UserRound size={16} strokeWidth={2} />
            )}
          </span>
          <span className="sp-topbar-user-text">
            <strong>{displayName ?? t("Account holder")}</strong>
            <span>
              {isStaffArea ? t("Staff workspace") : t("Personal account")}
            </span>
          </span>
          <ChevronDown
            size={14}
            strokeWidth={2}
            className="sp-topbar-user-chevron"
            aria-hidden="true"
          />
        </button>

        {isMenuOpen && (
          <div className="sp-user-menu" role="menu">
            <div className="sp-user-menu-head">
              <span className="sp-topbar-avatar" aria-hidden="true">
                {displayName ? (
                  displayName.charAt(0)
                ) : (
                  <UserRound size={16} strokeWidth={2} />
                )}
              </span>
              <div>
                <strong>{displayName ?? t("Account holder")}</strong>
                <span>{userName}</span>
              </div>
            </div>

            <Link
              to="/profile"
              className="sp-user-menu-item"
              role="menuitem"
              onClick={() => setIsMenuOpen(false)}
            >
              <UserRound size={15} strokeWidth={1.9} />
              {t("Profile & Settings")}
            </Link>

            <Link
              to="/security"
              className="sp-user-menu-item"
              role="menuitem"
              onClick={() => setIsMenuOpen(false)}
            >
              <ShieldCheck size={15} strokeWidth={1.9} />
              {t("Security Center")}
            </Link>

            {onLogout && (
              <button
                type="button"
                className="sp-user-menu-item sp-user-menu-item--danger"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  onLogout();
                }}
                disabled={isLoggingOut}
              >
                <LogOut size={15} strokeWidth={1.9} />
                {isLoggingOut ? t("Signing out…") : t("Log Out")}
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

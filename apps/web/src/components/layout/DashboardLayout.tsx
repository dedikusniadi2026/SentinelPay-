import { useEffect, useState } from "react";
import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { can } from "../../lib/permissions";
import { useI18n } from "../../lib/i18n";
import type { AuthUser } from "../../types/auth";

import "./layout.css";

interface DashboardLayoutProps {
  onLogout?: () => void;
  userName?: string;
  user?: AuthUser | null;
  isLoggingOut?: boolean;
}

export function DashboardLayout({
  onLogout,
  userName = "SentinelPay User",
  user,
  isLoggingOut = false,
}: DashboardLayoutProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    if (!isSidebarOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsSidebarOpen(false);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSidebarOpen]);

  return (
    <div className="sp-layout">
      <a className="sp-skip-link" href="#main-content">
        {t("Skip to main content")}
      </a>

      <Sidebar
        onLogout={onLogout}
        user={user}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isLoggingOut={isLoggingOut}
      />

      {isSidebarOpen && (
        <button
          type="button"
          className="sp-sidebar-overlay"
          onClick={() => setIsSidebarOpen(false)}
          aria-label={t("Close navigation")}
        />
      )}

      <div className="sp-main">
        <Topbar
          userName={userName}
          onMenuClick={() => setIsSidebarOpen(true)}
          canViewNotifications={can(user, "self:portal")}
          onLogout={onLogout}
          isLoggingOut={isLoggingOut}
        />

        <main className="sp-content" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

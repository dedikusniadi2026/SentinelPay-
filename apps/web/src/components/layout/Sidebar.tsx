import { useState } from "react";
import { NavLink, useLocation } from "react-router";
import { ChevronDown, LogOut, X } from "lucide-react";

import {
  BrandMark,
  BrandWordmark,
} from "../brand/brand-mark";
import type { AuthUser } from "../../types/auth";
import { useI18n } from "../../lib/i18n";
import {
  isNavItemActive,
  visibleNavGroups,
  type NavGroup,
  type NavItem,
} from "./navigation";

interface SidebarProps {
  onLogout?: () => void;
  user?: AuthUser | null;
  isOpen?: boolean;
  onClose?: () => void;
  isLoggingOut?: boolean;
}

export function Sidebar({
  onLogout,
  user,
  isOpen = false,
  onClose,
  isLoggingOut = false,
}: SidebarProps) {
  const { pathname } = useLocation();
  const { t } = useI18n();
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const groups = visibleNavGroups(user);

  function toggleGroup(groupId: string) {
    setCollapsedGroups((state) => ({
      ...state,
      [groupId]: !state[groupId],
    }));
  }

  function renderItems(items: NavItem[]) {
    return items.map((item) => {
      const Icon = item.icon;

      return (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.end}
          onClick={onClose}
          className={({ isActive }) =>
            `sp-nav-item sp-nav-item--nested ${isActive ? "active" : ""}`
          }
        >
          <Icon size={18} strokeWidth={1.9} />
          <span>{t(item.label)}</span>
        </NavLink>
      );
    });
  }

  function renderGroup(group: NavGroup) {
    const isActive = group.items.some((item) =>
      isNavItemActive(item, pathname),
    );
    const isCollapsed = collapsedGroups[group.id] ?? false;

    return (
      <section key={group.id} className="sp-nav-group">
        <button
          type="button"
          className={`sp-nav-group-toggle ${isActive ? "is-active" : ""}`}
          onClick={() => toggleGroup(group.id)}
          aria-expanded={!isCollapsed}
          aria-controls={`nav-group-${group.id}`}
        >
          <span>{t(group.label)}</span>
          <ChevronDown
            size={14}
            strokeWidth={2.1}
            className={isCollapsed ? "is-collapsed" : undefined}
          />
        </button>

        {!isCollapsed && (
          <div
            id={`nav-group-${group.id}`}
            className="sp-nav-group-items"
          >
            {renderItems(group.items)}
          </div>
        )}
      </section>
    );
  }

  return (
    <aside className={`sp-sidebar ${isOpen ? "sp-sidebar--open" : ""}`}>
      <div className="sp-brand">
        <BrandMark size={34} />

        <div className="sp-brand-lockup">
          <BrandWordmark />
          <span className="sp-brand-descriptor">
            {t("Private Wealth Platform")}
          </span>
        </div>

        <button
          type="button"
          className="sp-sidebar-close"
          onClick={onClose}
          aria-label={t("Close navigation")}
        >
          <X size={20} />
        </button>
      </div>

      <nav className="sp-sidebar-nav" aria-label={t("Primary")}>
        {groups.map(renderGroup)}
      </nav>

      <div className="sp-sidebar-bottom">
        <button
          type="button"
          className="sp-nav-item sp-logout-button"
          onClick={onLogout}
          disabled={!onLogout || isLoggingOut}
        >
          <LogOut size={19} strokeWidth={1.9} />
          <span>{t("Log Out")}</span>
        </button>
      </div>
    </aside>
  );
}

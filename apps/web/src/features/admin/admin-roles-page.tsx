import { useMemo, useState } from "react";
import {
  AlertCircle,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";

import { roleLabels } from "../../lib/permissions";
import { useAdminRoleCatalog } from "./admin-api";
import "../shared/pages.css";
import "./admin.css";

export function AdminRolesPage() {
  const { data, isLoading, isError, refetch } = useAdminRoleCatalog();
  const [query, setQuery] = useState("");

  const roles = useMemo(() => {
    if (!data) return [];

    const term = query.trim().toLowerCase();

    if (!term) {
      return data.roles;
    }

    return data.roles.filter(
      (entry) =>
        entry.role.toLowerCase().includes(term) ||
        roleLabels[entry.role].toLowerCase().includes(term) ||
        entry.permissions.some((permission) =>
          permission.toLowerCase().includes(term),
        ),
    );
  }, [data, query]);

  const staffCount = data
    ? data.roles.filter((entry) => entry.staff).length
    : 0;
  const memberCount = data
    ? data.roles.reduce((total, entry) => total + entry.memberCount, 0)
    : 0;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ACCESS CONTROL</p>
          <h1 className="sp-page-title">Role & Permissions</h1>
          <p className="sp-page-description">
            Server-enforced permission matrix for every customer and staff
            role.
          </p>
        </div>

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
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        Permissions are defined in code and enforced independently by the
        API. Assign a role from User Management; this matrix is read-only.
      </p>

      <section className="pg-stat-grid">
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--blue">
            <Users size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Staff roles</span>
          <strong className="pg-stat-value">
            {isLoading ? "…" : staffCount}
          </strong>
        </article>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--violet">
            <KeyRound size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Permissions</span>
          <strong className="pg-stat-value">
            {isLoading ? "…" : (data?.permissions.length ?? 0)}
          </strong>
        </article>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--green">
            <Users size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Accounts in scope</span>
          <strong className="pg-stat-value">
            {isLoading ? "…" : memberCount}
          </strong>
        </article>
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Find a role or permission</h2>
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="role-search">
            Search
          </label>
          <div className="ap-search-field">
            <Search size={14} strokeWidth={2} aria-hidden="true" />
            <input
              id="role-search"
              className="pg-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. RISK_ANALYST, audit:read"
            />
          </div>
        </div>
      </section>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading the role catalog…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load the role catalog</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && roles.length === 0 && (
        <div className="pg-empty">
          <Search size={22} strokeWidth={1.7} />
          <strong>No role matches “{query}”</strong>
          <span>Try a role code or a permission key.</span>
        </div>
      )}

      {roles.map((entry) => (
        <section key={entry.role} className="pg-panel">
          <div className="pg-panel-head">
            <div>
              <h2 className="pg-panel-title">
                {roleLabels[entry.role]}
              </h2>
              <p className="pg-panel-hint">
                {entry.role} · level {entry.level} ·{" "}
                {entry.memberCount}{" "}
                {entry.memberCount === 1 ? "account" : "accounts"}
              </p>
            </div>
            <span
              className={`pg-badge pg-badge--${
                entry.staff ? "neutral" : "positive"
              }`}
            >
              {entry.staff ? "Staff" : "Customer"}
            </span>
          </div>

          {entry.permissions.length === 0 ? (
            <p className="pg-note">No permissions granted.</p>
          ) : (
            <div className="ap-permission-list">
              {Array.from(new Set(entry.permissions)).map((permission) => (
                <span key={permission} className="ap-permission-chip">
                  {permission}
                </span>
              ))}
            </div>
          )}
        </section>
      ))}
    </>
  );
}

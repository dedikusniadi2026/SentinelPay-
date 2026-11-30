import { ArrowUpRight, ShieldCheck, UserRound } from "lucide-react";
import { Link } from "react-router";

import { formatAdminDate, roleTone, userStatusTone } from "./admin-format";
import { SessionsPanel } from "../profile/sessions-panel";
import { useAuth } from "../auth/auth-context";
import { roleLabels } from "../../lib/permissions";

export function AdminProfilePage() {
  const { user } = useAuth();

  return (
    <>
      <section className="ap-user-card">
        <div className="ap-user-card-icon">
          <ShieldCheck size={22} strokeWidth={1.8} />
        </div>
        <div className="ap-user-card-content">
          <span className="ap-user-card-label">Signed in as administrator</span>
          <strong className="ap-user-card-name">{user?.email}</strong>
          <span className="ap-user-card-role">
            Role:{" "}
            <strong>{user ? roleLabels[user.role] : "—"}</strong>
          </span>
        </div>
      </section>

      <div className="pg-grid-2">
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Account details</h2>
            <UserRound size={16} strokeWidth={1.9} />
          </div>

          <dl className="pg-detail-list">
            <div className="pg-detail-row">
              <dt>Email</dt>
              <dd>{user?.email ?? "—"}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Role</dt>
              <dd>
                {user ? (
                  <span
                    className={`pg-badge pg-badge--${roleTone[user.role]}`}
                  >
                    {roleLabels[user.role]}
                  </span>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Status</dt>
              <dd>
                {user ? (
                  <span
                    className={`pg-badge pg-badge--${
                      userStatusTone[user.status]
                    }`}
                  >
                    {user.status}
                  </span>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Email verified</dt>
              <dd>{user?.email_verified_at ? "Yes" : "No"}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Joined</dt>
              <dd>{formatAdminDate(user?.created_at ?? null)}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>User ID</dt>
              <dd className="pg-detail-mono">{user?.id ?? "—"}</dd>
            </div>
          </dl>
        </section>

        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Security</h2>
            <ShieldCheck size={16} strokeWidth={1.9} />
          </div>

          <p className="pg-helper">
            Password, email verification and session controls are available on
            your account security page.
          </p>

          <div className="pg-stack">
            <Link to="/profile" className="sp-button sp-button--primary">
              Open account security
              <ArrowUpRight size={14} strokeWidth={2} />
            </Link>
            <Link to="/admin/audit" className="sp-button">
              Review the audit trail
            </Link>
          </div>

          <p className="pg-note">
            Administrative actions are recorded with your account, IP address
            and user agent.
          </p>
        </section>
      </div>

      <SessionsPanel />
    </>
  );
}

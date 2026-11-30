import { useState } from "react";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import { useSessions } from "../profile/profile-api";
import { SessionsPanel } from "../profile/sessions-panel";
import { PasswordPanel } from "../profile/password-panel";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "../notifications/use-notifications";
import { useSecurityEvents } from "./security-api";
import { MfaPanel } from "./mfa-panel";
import { TransactionPinPanel } from "./transaction-pin-panel";
import { DevicesPanel } from "./devices-panel";
import { describeDevice } from "../../lib/device";
import { getApiErrorMessage } from "../../lib/errors";
import "../shared/pages.css";

const historyFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

type BadgeTone = "positive" | "negative" | "neutral";

const eventCatalog: Record<
  string,
  { label: string; tone: BadgeTone }
> = {
  LOGIN_SUCCESS: { label: "Successful sign-in", tone: "positive" },
  LOGIN_FAILED: { label: "Failed sign-in attempt", tone: "negative" },
  LOGIN_BLOCKED: { label: "Blocked sign-in attempt", tone: "negative" },
  PASSWORD_CHANGED: { label: "Password changed", tone: "neutral" },
  PASSWORD_RESET_REQUESTED: {
    label: "Password reset requested",
    tone: "neutral",
  },
  PASSWORD_RESET_COMPLETED: {
    label: "Password reset completed",
    tone: "neutral",
  },
  EMAIL_VERIFICATION_REQUESTED: {
    label: "Email verification requested",
    tone: "neutral",
  },
  EMAIL_VERIFIED: { label: "Email verified", tone: "positive" },
};

function describeEvent(eventType: string) {
  return (
    eventCatalog[eventType] ?? {
      label: eventType.replaceAll("_", " ").toLowerCase(),
      tone: "neutral" as BadgeTone,
    }
  );
}

function SecuritySummary() {
  const { user } = useAuth();
  const { sessions } = useSessions();
  const { history } = useSecurityEvents(1);

  const activeSessions = sessions.filter(
    (session) => !session.revokedAt,
  ).length;
  const recentSignIns =
    history?.items.filter((event) => event.eventType === "LOGIN_SUCCESS")
      .length ?? 0;
  const recentFailures =
    history?.items.filter(
      (event) =>
        event.eventType === "LOGIN_FAILED" ||
        event.eventType === "LOGIN_BLOCKED",
    ).length ?? 0;
  const emailVerified = Boolean(user?.email_verified_at);

  return (
    <section className="pg-panel pg-summary" aria-label="Security posture">
      <div className="pg-summary-head">
        <div>
          <h2 className="pg-panel-title">Security posture</h2>
          <p className="pg-panel-hint">
            Based on the 25 most recent security events stored for your
            account.
          </p>
        </div>
        <span
          className={`pg-badge pg-badge--${
            emailVerified ? "positive" : "negative"
          }`}
        >
          <span className="pg-badge-dot" aria-hidden="true" />
          {emailVerified ? "Email verified" : "Email unverified"}
        </span>
      </div>

      <dl className="pg-summary-items">
        <div className="pg-summary-item">
          <dt>Active sessions</dt>
          <dd>{activeSessions}</dd>
          <span>Signed-in devices</span>
        </div>
        <div className="pg-summary-item">
          <dt>Sign-ins recorded</dt>
          <dd>{recentSignIns}</dd>
          <span>Recent successful sign-ins</span>
        </div>
        <div className="pg-summary-item">
          <dt>Failed attempts</dt>
          <dd>{recentFailures}</dd>
          <span>Blocked or rejected sign-ins</span>
        </div>
      </dl>
    </section>
  );
}

function LoginHistoryPanel() {
  const [page, setPage] = useState(1);
  const { history, isLoading, isError, refetch } = useSecurityEvents(page);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Login &amp; security history</h2>
        <History size={17} strokeWidth={1.9} />
      </div>

      <p className="pg-helper">
        Every sign-in attempt and account security change is recorded
        server-side with its IP address and device.
      </p>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading security history…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load your security history.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && history?.items.length === 0 && (
        <div className="pg-empty pg-empty--compact">
          <History size={20} strokeWidth={1.8} />
          <span>No security events recorded yet.</span>
        </div>
      )}

      {!isLoading && !isError && history && history.items.length > 0 && (
        <ul className="pg-session-list">
          {history.items.map((event) => {
            const meta = describeEvent(event.eventType);

            return (
              <li key={event.id} className="pg-session-row">
                <span className="pg-session-main">
                  <span className="pg-session-title">
                    {meta.tone === "negative" ? (
                      <ShieldAlert size={15} strokeWidth={1.9} />
                    ) : meta.tone === "positive" ? (
                      <ShieldCheck size={15} strokeWidth={1.9} />
                    ) : (
                      <Lock size={15} strokeWidth={1.9} />
                    )}
                    {meta.label}
                    <span className={`pg-badge pg-badge--${meta.tone}`}>
                      {event.eventType}
                    </span>
                  </span>
                  <span className="pg-session-meta">
                    {describeDevice(event.userAgent)} · IP{" "}
                    {event.ipAddress ?? "unknown"}
                  </span>
                  <span className="pg-session-meta">
                    {historyFormatter.format(new Date(event.createdAt))}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {!isLoading && !isError && history && history.totalPages > 1 && (
        <div className="pg-panel-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
          >
            Newer
          </button>
          <span className="pg-helper">
            Page {history.page} of {history.totalPages}
          </span>
          <button
            type="button"
            className="sp-button"
            onClick={() =>
              setPage((current) =>
                Math.min(history.totalPages, current + 1),
              )
            }
            disabled={page >= history.totalPages}
          >
            Older
          </button>
        </div>
      )}
    </section>
  );
}

function LoginAlertsPanel() {
  const { preferences, isLoading, isError, refetch } =
    useNotificationPreferences();
  const updatePreferences = useUpdateNotificationPreferences();
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  function handleToggle(checked: boolean) {
    setFeedback(null);

    updatePreferences.mutate(
      { loginAlerts: checked },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: checked
              ? "Login alerts are enabled."
              : "Login alerts are disabled.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update login alerts.",
            ),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Login alerts</h2>
        <BellRing size={17} strokeWidth={1.9} />
      </div>

      <p className="pg-helper">
        Alerts are delivered to your in-app notifications. No email delivery
        provider is configured in this deployment.
      </p>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading preferences…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load notification preferences.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && preferences && (
        <label className="pg-toggle-row">
          <span className="pg-toggle-copy">
            <strong>Notify me about new sign-ins</strong>
            <span>
              Receive an in-app alert whenever a new session starts on your
              account.
            </span>
          </span>

          <span className="pg-switch">
            <input
              type="checkbox"
              checked={preferences.loginAlerts}
              onChange={(event) => handleToggle(event.target.checked)}
              disabled={updatePreferences.isPending}
            />
            <span className="pg-switch-track" aria-hidden="true" />
          </span>
        </label>
      )}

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

      <p className="pg-note">
        <BellRing size={13} strokeWidth={1.9} aria-hidden="true" /> Manage all
        notification channels on the{" "}
        <Link to="/notifications" className="sp-text-link">
          notifications page
        </Link>
        .
      </p>
    </section>
  );
}

function PrivacyPanel() {
  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Privacy &amp; permissions</h2>
        <ShieldCheck size={17} strokeWidth={1.9} />
      </div>

      <dl className="pg-detail-list">
        <div className="pg-detail-row">
          <dt>Session records</dt>
          <dd>
            Hashed session identifier, IP address, device, and timestamps.
          </dd>
        </div>
        <div className="pg-detail-row">
          <dt>Security events</dt>
          <dd>
            Sign-in attempts, password changes, and email verification
            activity.
          </dd>
        </div>
        <div className="pg-detail-row">
          <dt>Financial records</dt>
          <dd>
            Wallet, ledger, transaction, and audit data retained for
            reconciliation and compliance.
          </dd>
        </div>
        <div className="pg-detail-row">
          <dt>Data requests</dt>
          <dd>
            Account data and closure requests are handled by the operations
            team through{" "}
            <Link to="/help" className="sp-text-link">
              Help &amp; Support
            </Link>
            .
          </dd>
        </div>
      </dl>

      <p className="pg-note">
        <ShieldCheck size={13} strokeWidth={1.9} aria-hidden="true" /> Security
        events are only visible to you and authorized staff with audit
        permissions.
      </p>
    </section>
  );
}

export function SecurityPage() {
  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ACCOUNT</p>
          <h1 className="sp-page-title">Security Center</h1>
          <p className="sp-page-description">
            Review sign-in activity, manage active sessions, and protect your
            account.
          </p>
        </div>
      </section>

      <SecuritySummary />

      <div className="pg-grid-2">
        <PasswordPanel />
        <LoginAlertsPanel />
      </div>

      <div className="pg-grid-2">
        <MfaPanel />
        <TransactionPinPanel />
      </div>

      <DevicesPanel />

      <SessionsPanel />

      <LoginHistoryPanel />

      <PrivacyPanel />
    </>
  );
}

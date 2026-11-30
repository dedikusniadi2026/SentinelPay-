import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  MonitorSmartphone,
  RefreshCw,
} from "lucide-react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";

import {
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
  type UserSession,
} from "./profile-api";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { describeDevice } from "../../lib/device";
import { getApiErrorMessage } from "../../lib/errors";

const sessionTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

type Feedback = { tone: "success" | "error"; message: string } | null;

export function SessionsPanel() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sessions, isLoading, isError, refetch } = useSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const confirm = useConfirm();
  const [feedback, setFeedback] = useState<Feedback>(null);

  const activeSessions = sessions.filter((session) => !session.revokedAt);
  const hasOtherSessions = activeSessions.some((session) => !session.current);

  async function handleRevoke(session: UserSession) {
    if (session.current) {
      const approved = await confirm({
        title: "Sign out this device?",
        description:
          "This ends your current session and returns you to the sign-in screen.",
        confirmLabel: "Sign out",
        tone: "danger",
      });

      if (!approved) {
        return;
      }
    }

    setFeedback(null);

    revoke.mutate(session.id, {
      onSuccess: () => {
        if (session.current) {
          queryClient.clear();
          navigate("/login", { replace: true });
          return;
        }

        setFeedback({
          tone: "success",
          message: "The session has been signed out.",
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to revoke this session."),
        });
      },
    });
  }

  async function handleRevokeOthers() {
    const approved = await confirm({
      title: "Sign out other sessions?",
      description:
        "Every other device will need to sign in again. This device stays signed in.",
      confirmLabel: "Sign out others",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    revokeOthers.mutate(undefined, {
      onSuccess: (updated) => {
        setFeedback({
          tone: "success",
          message:
            updated === 0
              ? "There were no other sessions to sign out."
              : `${updated} session${updated === 1 ? "" : "s"} signed out.`,
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to sign out other sessions.",
          ),
        });
      },
    });
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Active sessions</h2>
        <button
          type="button"
          className="sp-button"
          onClick={handleRevokeOthers}
          disabled={!hasOtherSessions || revokeOthers.isPending}
        >
          {revokeOthers.isPending ? "Signing out…" : "Sign out other sessions"}
        </button>
      </div>

      <p className="pg-helper">
        Sessions are stored server-side and can be revoked at any time.
      </p>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading sessions…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load your sessions.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && activeSessions.length === 0 && (
        <div className="pg-empty pg-empty--compact">
          <MonitorSmartphone size={20} strokeWidth={1.8} />
          <span>No active sessions recorded.</span>
        </div>
      )}

      {!isLoading && !isError && activeSessions.length > 0 && (
        <ul className="pg-session-list">
          {activeSessions.map((session) => (
            <li key={session.id} className="pg-session-row">
              <span className="pg-session-main">
                <span className="pg-session-title">
                  <MonitorSmartphone size={15} strokeWidth={1.9} />
                  {describeDevice(session.userAgent)}
                  {session.current && (
                    <span className="pg-badge pg-badge--positive">
                      This device
                    </span>
                  )}
                </span>
                <span className="pg-session-meta">
                  IP {session.ipAddress ?? "unknown"} · last active{" "}
                  {sessionTimeFormatter.format(new Date(session.lastSeenAt))}
                </span>
                <span className="pg-session-meta">
                  Started{" "}
                  {sessionTimeFormatter.format(new Date(session.createdAt))} ·
                  expires{" "}
                  {sessionTimeFormatter.format(new Date(session.expiresAt))}
                </span>
              </span>

              <button
                type="button"
                className="pg-session-revoke"
                onClick={() => handleRevoke(session)}
                disabled={revoke.isPending && revoke.variables === session.id}
              >
                {session.current ? "Sign out" : "Revoke"}
              </button>
            </li>
          ))}
        </ul>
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
    </section>
  );
}

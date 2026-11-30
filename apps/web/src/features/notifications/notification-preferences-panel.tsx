import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";

import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "./use-notifications";
import { getApiErrorMessage } from "../../lib/errors";
import type { NotificationPreferences } from "../../types/notification";

type PreferenceKey = keyof NotificationPreferences;

const preferenceRows: {
  key: PreferenceKey;
  label: string;
  description: string;
}[] = [
  {
    key: "transferInApp",
    label: "Transfer activity",
    description: "Deposits, withdrawals and transfers between your wallets.",
  },
  {
    key: "securityInApp",
    label: "Security alerts",
    description: "Password changes, blocked attempts and account status.",
  },
  {
    key: "loginAlerts",
    label: "Login alerts",
    description: "Sign-in activity on your account.",
  },
];

export function NotificationPreferencesPanel() {
  const { preferences, isLoading, isError, refetch } =
    useNotificationPreferences();
  const updatePreferences = useUpdateNotificationPreferences();
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  function handleToggle(key: PreferenceKey, checked: boolean) {
    setFeedback(null);

    updatePreferences.mutate(
      { [key]: checked },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Notification preferences updated.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update notification preferences.",
            ),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Notification preferences</h2>
        <SlidersHorizontal size={16} strokeWidth={1.9} />
      </div>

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
        <div className="pg-toggle-list">
          {preferenceRows.map(({ key, label, description }) => (
            <label key={key} className="pg-toggle-row">
              <span className="pg-toggle-copy">
                <strong>{label}</strong>
                <span>{description}</span>
              </span>

              <span className="pg-switch">
                <input
                  type="checkbox"
                  checked={preferences[key]}
                  onChange={(event) =>
                    handleToggle(key, event.target.checked)
                  }
                  disabled={updatePreferences.isPending}
                />
                <span className="pg-switch-track" aria-hidden="true" />
              </span>
            </label>
          ))}
        </div>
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

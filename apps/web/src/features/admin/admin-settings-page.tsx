import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Save,
  Settings2,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import {
  usePlatformSettings,
  useUpdatePlatformSetting,
  type PlatformSetting,
} from "./admin-compliance-api";
import { formatAdminDate } from "./admin-format";
import "../shared/pages.css";
import "./admin.css";

function asInputValue(setting: PlatformSetting): string {
  if (setting.value === null || setting.value === undefined) {
    return "";
  }

  return String(setting.value);
}

function SettingRow({ setting }: { setting: PlatformSetting }) {
  const { user } = useAuth();
  const canManage = can(user, "settings:manage");
  const update = useUpdatePlatformSetting();
  const [value, setValue] = useState(() => asInputValue(setting));
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const isInteger = typeof setting.value === "number";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    let payload: unknown = value;

    if (isInteger) {
      const parsed = Number(value);

      if (!Number.isInteger(parsed)) {
        setFeedback({
          tone: "error",
          message: "This setting requires a whole number.",
        });
        return;
      }

      payload = parsed;
    }

    update.mutate(
      { key: setting.key, value: payload },
      {
        onSuccess: (updated) => {
          setValue(asInputValue(updated));
          setFeedback({ tone: "success", message: "Setting saved." });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to save this setting."),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">
            <Settings2 size={15} strokeWidth={1.9} /> {setting.key}
          </h2>
          <p className="pg-panel-hint">
            {setting.description ?? "No description available."}
          </p>
        </div>
        <span className="pg-note">
          Updated {formatAdminDate(setting.updatedAt)}
        </span>
      </div>

      <form className="pg-form" onSubmit={handleSubmit}>
        <div className="pg-field">
          <label className="pg-label" htmlFor={`setting-${setting.key}`}>
            Value
          </label>
          <input
            id={`setting-${setting.key}`}
            className="pg-input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            type={isInteger ? "number" : "text"}
            step={isInteger ? 1 : undefined}
            required
            disabled={!canManage}
          />
          <span className="pg-helper">
            Last changed by {setting.updatedByEmail ?? "system"}.
          </span>
        </div>

        {canManage ? (
          <div className="pg-panel-actions">
            <button
              type="submit"
              className="sp-button sp-button--primary"
              disabled={update.isPending || value === asInputValue(setting)}
            >
              <Save size={14} strokeWidth={2} />
              {update.isPending ? "Saving…" : "Save setting"}
            </button>
          </div>
        ) : (
          <p className="pg-note">
            You have read-only access to platform settings.
          </p>
        )}
      </form>

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.tone === "success" ? (
            <CheckCircle2 size={16} strokeWidth={2} />
          ) : (
            <AlertCircle size={16} strokeWidth={2} />
          )}
          {feedback.message}
        </div>
      )}
    </section>
  );
}

export function AdminSettingsPage() {
  const { settings, isLoading, isError, refetch } = usePlatformSettings();

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">SYSTEM CONFIGURATION</p>
          <h1 className="sp-page-title">Platform Settings</h1>
          <p className="pg-page-description">
            Allow-listed operational settings. Every change is validated on the
            server and recorded in the audit log with its previous value.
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
        <Settings2 size={15} strokeWidth={2} />
        Only keys on the server-side allow list can be modified. Secrets,
        credentials and feature toggles that require a redeploy are not exposed
        here.
      </p>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading settings…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load platform settings</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading &&
        !isError &&
        settings.map((setting) => (
          <SettingRow key={setting.key} setting={setting} />
        ))}

      {!isLoading && !isError && settings.length === 0 && (
        <div className="pg-empty">
          <Settings2 size={22} strokeWidth={1.7} />
          <strong>No settings are configured</strong>
          <span>Apply the latest database migration to seed defaults.</span>
        </div>
      )}
    </>
  );
}

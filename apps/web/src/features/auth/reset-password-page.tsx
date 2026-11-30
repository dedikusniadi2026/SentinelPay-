import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Eye, EyeOff } from "lucide-react";

import { useI18n } from "../../lib/i18n";
import { AuthShell } from "./auth-shell";
import { resetPassword } from "./auth-api";
import { getApiErrorMessage } from "../../lib/errors";

export function ResetPasswordPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 12) {
      setError(t("Password must contain at least 12 characters."));
      return;
    }

    if (password !== confirmation) {
      setError(t("Password and confirmation do not match."));
      return;
    }

    setIsSubmitting(true);

    try {
      await resetPassword(token, password);
      setCompleted(true);
      setPassword("");
      setConfirmation("");
    } catch (submitError) {
      setError(
        getApiErrorMessage(
          submitError,
          t("Unable to reset your password. The link may have expired."),
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={t("Choose a new password")}
      description={t(
        "Resetting your password signs out every other active session.",
      )}
    >
      {!token && (
        <p role="alert" className="sp-form-error" style={{ marginTop: 24 }}>
          {t(
            "This reset link is missing its token. Request a new password reset email.",
          )}
        </p>
      )}

      {completed ? (
        <div className="sp-auth-state">
          <p className="sp-form-success">
            {t(
              "Your password has been updated. Sign in with your new credentials.",
            )}
          </p>
          <Link to="/login" className="sp-btn-primary">
            {t("Go to sign in")}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="sp-form">
          <div className="sp-field">
            <label htmlFor="password" className="sp-field-label">
              {t("New password")}
            </label>

            <div className="sp-password-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="sp-field-input"
                placeholder={t("At least 12 characters")}
              />

              <button
                type="button"
                className="sp-password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={
                  showPassword ? t("Hide password") : t("Show password")
                }
                title={showPassword ? t("Hide password") : t("Show password")}
              >
                {showPassword ? (
                  <EyeOff size={18} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Eye size={18} strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="sp-field">
            <label htmlFor="confirmation" className="sp-field-label">
              {t("Confirm new password")}
            </label>

            <input
              id="confirmation"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              className="sp-field-input"
              placeholder={t("Repeat the new password")}
            />
          </div>

          {error && (
            <p role="alert" className="sp-form-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !token}
            className="sp-btn-primary"
          >
            {isSubmitting ? t("Updating...") : t("Update password")}
          </button>
        </form>
      )}

      <p className="sp-auth-muted">
        <Link to="/login">{t("Back to sign in")}</Link>
      </p>
    </AuthShell>
  );
}

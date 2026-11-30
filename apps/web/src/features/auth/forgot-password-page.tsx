import { useState } from "react";
import { Link } from "react-router";

import { useI18n } from "../../lib/i18n";
import { AuthShell } from "./auth-shell";
import { requestPasswordReset } from "./auth-api";
import { getApiErrorMessage } from "../../lib/errors";

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [resetToken, setResetToken] = useState<string | undefined>();
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setResetToken(undefined);
    setIsSubmitting(true);

    try {
      const result = await requestPasswordReset(email.trim());

      setMessage(result.message);
      setResetToken(result.resetToken);
    } catch (submitError) {
      setError(
        getApiErrorMessage(
          submitError,
          t("Unable to request a password reset."),
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={t("Reset your password")}
      description={t(
        "Enter the email address linked to your account. If it exists, we will prepare a password reset link.",
      )}
    >
      <form onSubmit={handleSubmit} className="sp-form">
        <div className="sp-field">
          <label htmlFor="email" className="sp-field-label">
            {t("Email address")}
          </label>

          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="sp-field-input"
            placeholder="you@example.com"
          />
        </div>

        {error && (
          <p role="alert" className="sp-form-error">
            {error}
          </p>
        )}

        {message && (
          <div className="sp-form-success">
            <p style={{ margin: 0 }}>{message}</p>
            {resetToken && (
              <Link
                to={`/reset-password?token=${encodeURIComponent(resetToken)}`}
                className="sp-auth-textlink"
                style={{ display: "inline-block", marginTop: 8 }}
              >
                {t("Continue to reset password")}
              </Link>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="sp-btn-primary"
        >
          {isSubmitting ? t("Sending...") : t("Send reset link")}
        </button>
      </form>

      <p className="sp-auth-muted">
        {t("Remembered it?")}{" "}
        <Link to="/login">{t("Back to sign in")}</Link>
      </p>
    </AuthShell>
  );
}

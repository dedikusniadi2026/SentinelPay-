import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import axios from "axios";
import { Eye, EyeOff } from "lucide-react";

import { isStaffRole } from "../../lib/permissions";
import { useI18n } from "../../lib/i18n";
import { AuthShell } from "./auth-shell";
import { useAuth } from "./auth-context";
import { authSchema, type AuthFormValues } from "./auth-schema";

export function LoginPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { loginUser, completeMfaLogin, isLoggingIn } = useAuth();
  const [serverError, setServerError] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  function redirectAfterLogin(user: { role: Parameters<typeof isStaffRole>[0] }) {
    navigate(isStaffRole(user.role) ? "/admin" : "/", {
      replace: true,
    });
  }

  async function onVerifyMfa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError("");
    setIsVerifying(true);

    try {
      const user = await completeMfaLogin(mfaCode.trim());
      redirectAfterLogin(user);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        setMfaRequired(false);
        setMfaCode("");
        setServerError(t("Verification expired. Please sign in again."));
      } else if (axios.isAxiosError(error)) {
        setServerError(
          error.response?.data?.message ??
            t("Invalid verification code. Try again."),
        );
      } else {
        setServerError(t("Unable to verify the code. Try again."));
      }
    } finally {
      setIsVerifying(false);
    }
  }

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
  });

  async function onSubmit(values: AuthFormValues) {
    setServerError("");

    try {
      const outcome = await loginUser(values);

      if (outcome.mfaRequired) {
        setMfaRequired(true);
        return;
      }

      redirectAfterLogin(outcome.user);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (status === 401) {
          setServerError(t("Email or password is incorrect."));
        } else if (status === 429) {
          setServerError(t("Too many attempts. Please try again later."));
        } else {
          setServerError(
            error.response?.data?.message ??
              t("Unable to sign in. Please try again."),
          );
        }
      } else {
        setServerError(t("An unexpected error occurred."));
      }
    }
  }

  if (mfaRequired) {
    return (
      <AuthShell
        title={t("Two-step verification")}
        description={t(
          "Enter the code from your authenticator app to continue.",
        )}
      >
        <form onSubmit={onVerifyMfa} className="sp-form">
          <div className="sp-field">
            <label htmlFor="mfa-code" className="sp-field-label">
              {t("Authentication code")}
            </label>

            <input
              id="mfa-code"
              type="text"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={mfaCode}
              onChange={(event) => setMfaCode(event.target.value)}
              maxLength={20}
              required
              autoFocus
              className="sp-field-input"
              placeholder={t("6-digit code or recovery code")}
            />

            <p className="sp-field-hint">
              {t(
                "Open your authenticator app, or use one of your saved recovery codes.",
              )}
            </p>
          </div>

          {serverError && (
            <p role="alert" className="sp-form-error">
              {serverError}
            </p>
          )}

          <button
            type="submit"
            disabled={isVerifying || mfaCode.trim().length < 6}
            className="sp-btn-primary"
          >
            {isVerifying ? t("Verifying...") : t("Verify and continue")}
          </button>

          <button
            type="button"
            onClick={() => {
              setMfaRequired(false);
              setMfaCode("");
              setServerError("");
            }}
            className="sp-auth-textlink"
          >
            {t("Use a different account")}
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t("Welcome back")}
      description={t("Sign in to access your financial dashboard.")}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="sp-form">
        <div className="sp-field">
          <label htmlFor="email" className="sp-field-label">
            {t("Email address")}
          </label>

          <input
            id="email"
            type="email"
            autoComplete="username"
            autoFocus
            {...register("email")}
            className="sp-field-input"
            placeholder="you@example.com"
          />

          {errors.email && (
            <p className="sp-field-error">{errors.email.message}</p>
          )}
        </div>

        <div className="sp-field">
          <label htmlFor="password" className="sp-field-label">
            {t("Password")}
          </label>

          <div className="sp-password-wrap">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              {...register("password")}
              className="sp-field-input"
              placeholder={t("Enter your password")}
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

          {errors.password && (
            <p className="sp-field-error">{errors.password.message}</p>
          )}
        </div>

        {serverError && (
          <p role="alert" className="sp-form-error">
            {serverError}
          </p>
        )}

        <button
          type="submit"
          disabled={isLoggingIn}
          className="sp-btn-primary"
        >
          {isLoggingIn ? t("Signing in...") : t("Sign in")}
        </button>
      </form>

      <p className="sp-auth-links">
        <Link to="/forgot-password">{t("Forgot your password?")}</Link>
      </p>

      <p className="sp-auth-muted">
        {t("Don't have an account?")}{" "}
        <Link to="/register">{t("Create account")}</Link>
      </p>
    </AuthShell>
  );
}

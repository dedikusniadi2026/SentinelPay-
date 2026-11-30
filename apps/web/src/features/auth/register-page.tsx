import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import axios from "axios";
import { Eye, EyeOff } from "lucide-react";

import { useI18n } from "../../lib/i18n";
import { AuthShell } from "./auth-shell";
import { useAuth } from "./auth-context";
import { authSchema, type AuthFormValues } from "./auth-schema";

export function RegisterPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { registerUser, isRegistering } = useAuth();
  const [serverError, setServerError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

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
      await registerUser(values);

      navigate("/login", {
        replace: true,
        state: { registered: true },
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (status === 409) {
          setServerError(t("This email address is already registered."));
        } else if (status === 429) {
          setServerError(t("Too many attempts. Please try again later."));
        } else {
          setServerError(
            error.response?.data?.message ??
              t("Unable to create your account."),
          );
        }
      } else {
        setServerError(t("An unexpected error occurred."));
      }
    }
  }

  return (
    <AuthShell
      title={t("Create your account")}
      description={t("Start managing your finances securely.")}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="sp-form">
        <div className="sp-field">
          <label htmlFor="email" className="sp-field-label">
            {t("Email address")}
          </label>

          <input
            id="email"
            type="email"
            autoComplete="email"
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
              autoComplete="new-password"
              {...register("password")}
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
          disabled={isRegistering}
          className="sp-btn-primary"
        >
          {isRegistering ? t("Creating account...") : t("Create account")}
        </button>
      </form>

      <p className="sp-auth-muted">
        {t("Already registered?")}{" "}
        <Link to="/login">{t("Sign in")}</Link>
      </p>
    </AuthShell>
  );
}

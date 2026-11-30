import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  UserRound,
} from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import type { EmailVerificationRequest } from "../auth/auth-api";
import {
  useRequestEmailVerification,
  useUpdateProfile,
} from "./profile-api";
import { PasswordPanel } from "./password-panel";
import { SessionsPanel } from "./sessions-panel";
import { getApiErrorMessage } from "../../lib/errors";
import "../shared/pages.css";

const memberSinceFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
});

export function ProfilePage() {
  const { user } = useAuth();
  const updateProfile = useUpdateProfile();
  const requestVerification = useRequestEmailVerification();

  const [verification, setVerification] =
    useState<EmailVerificationRequest | null>(null);
  const [verificationFeedback, setVerificationFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const [email, setEmail] = useState(user?.email ?? "");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailFeedback, setEmailFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  function handleEmailSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailFeedback(null);

    const trimmed = email.trim();

    if (trimmed.length === 0 || trimmed === user?.email) {
      setEmailFeedback({
        tone: "error",
        message: "Enter a different email address to update your profile.",
      });
      return;
    }

    if (emailPassword.length === 0) {
      setEmailFeedback({
        tone: "error",
        message: "Enter your current password to change your email address.",
      });
      return;
    }

    updateProfile.mutate(
      { email: trimmed, currentPassword: emailPassword },
      {
        onSuccess: () => {
          setEmailPassword("");
          setEmailFeedback({
            tone: "success",
            message:
              "Email address updated. Verify the new address from the link we sent; other sessions were signed out.",
          });
        },
        onError: (error) => {
          setEmailFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update your email address.",
            ),
          });
        },
      },
    );
  }

  function handleRequestVerification() {
    setVerificationFeedback(null);
    setVerification(null);

    requestVerification.mutate(undefined, {
      onSuccess: (result) => {
        setVerification(result);
        setVerificationFeedback({
          tone: "success",
          message:
            result.message ??
            (result.alreadyVerified
              ? "Your email address is already verified."
              : "A verification link has been sent to your email address."),
        });
      },
      onError: (error) => {
        setVerificationFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to send a verification link.",
          ),
        });
      },
    });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ACCOUNT</p>
          <h1 className="sp-page-title">Profile &amp; settings</h1>
          <p className="sp-page-description">
            Manage the email address and password used to protect your
            account.
          </p>
        </div>
      </section>

      <div className="pg-grid-2">
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Account overview</h2>
            <UserRound size={17} strokeWidth={1.9} />
          </div>

          <dl className="pg-detail-list">
            <div className="pg-detail-row">
              <dt>Email</dt>
              <dd>{user?.email ?? "—"}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Email status</dt>
              <dd>
                <span
                  className={`pg-badge pg-badge--${
                    user?.email_verified_at ? "positive" : "neutral"
                  }`}
                >
                  {user?.email_verified_at ? "Verified" : "Unverified"}
                </span>
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Role</dt>
              <dd>
                <span className="pg-badge pg-badge--neutral">
                  {user?.role ?? "CUSTOMER"}
                </span>
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Member since</dt>
              <dd>
                {user?.created_at
                  ? memberSinceFormatter.format(new Date(user.created_at))
                  : "—"}
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Session</dt>
              <dd>Active · protected by an HTTP-only cookie</dd>
            </div>
          </dl>

          <div className="pg-panel-actions">
            {!user?.email_verified_at && (
              <button
                type="button"
                className="sp-button"
                onClick={handleRequestVerification}
                disabled={requestVerification.isPending}
              >
                {requestVerification.isPending
                  ? "Sending…"
                  : "Verify email"}
              </button>
            )}
            {(user?.role === "ADMIN" || user?.role === "SUPER_ADMIN") && (
              <Link to="/admin" className="sp-button">
                Open administration
              </Link>
            )}
            <Link to="/help" className="sp-button">
              Security help
            </Link>
          </div>

          {verificationFeedback && (
            <div
              className={`pg-feedback pg-feedback--${verificationFeedback.tone}`}
            >
              {verificationFeedback.tone === "success" ? (
                <CheckCircle2 size={16} strokeWidth={2} />
              ) : (
                <AlertCircle size={16} strokeWidth={2} />
              )}
              <span>{verificationFeedback.message}</span>
            </div>
          )}

          {verification?.verificationToken && (
            <p className="pg-helper">
              Development link:{" "}
              <Link
                to={`/verify-email?token=${verification.verificationToken}`}
                className="sp-text-link"
              >
                Verify email now
              </Link>
            </p>
          )}
        </section>

        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Email address</h2>
            <Mail size={17} strokeWidth={1.9} />
          </div>

          <form className="pg-form" onSubmit={handleEmailSubmit}>
            <label className="pg-field">
              <span className="pg-label">Email</span>
              <input
                className="pg-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={254}
                required
              />
            </label>

            <label className="pg-field">
              <span className="pg-label">Current password</span>
              <input
                className="pg-input"
                type="password"
                value={emailPassword}
                onChange={(event) => setEmailPassword(event.target.value)}
                autoComplete="current-password"
                maxLength={128}
                required
              />
              <span className="pg-helper">
                Required to confirm this sensitive account change.
              </span>
            </label>

            <button
              type="submit"
              className="sp-button sp-button--primary"
              disabled={updateProfile.isPending}
            >
              {updateProfile.isPending ? "Saving…" : "Update email"}
            </button>
          </form>

          {emailFeedback && (
            <div className={`pg-feedback pg-feedback--${emailFeedback.tone}`}>
              {emailFeedback.tone === "success" ? (
                <CheckCircle2 size={16} strokeWidth={2} />
              ) : (
                <AlertCircle size={16} strokeWidth={2} />
              )}
              <span>{emailFeedback.message}</span>
            </div>
          )}
        </section>
      </div>

      <PasswordPanel />
      <SessionsPanel />
    </>
  );
}

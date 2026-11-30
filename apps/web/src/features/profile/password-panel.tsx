import { useState } from "react";
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from "lucide-react";

import { useUpdateProfile } from "./profile-api";
import { getApiErrorMessage } from "../../lib/errors";

export function PasswordPanel() {
  const updateProfile = useUpdateProfile();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (newPassword.length < 12) {
      setFeedback({
        tone: "error",
        message: "New password must contain at least 12 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFeedback({
        tone: "error",
        message: "New password and confirmation do not match.",
      });
      return;
    }

    updateProfile.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message:
              "Password updated. Every other session was signed out.",
          });
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to update password."),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Change password</h2>
        <Lock size={17} strokeWidth={1.9} />
      </div>

      <form className="pg-form pg-form--password" onSubmit={handleSubmit}>
        <label className="pg-field">
          <span className="pg-label">Current password</span>
          <input
            className="pg-input"
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>

        <label className="pg-field">
          <span className="pg-label">New password</span>
          <input
            className="pg-input"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
          <span className="pg-helper">At least 12 characters.</span>
        </label>

        <label className="pg-field">
          <span className="pg-label">Confirm new password</span>
          <input
            className="pg-input"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </label>

        <button
          type="submit"
          className="sp-button sp-button--primary"
          disabled={
            updateProfile.isPending ||
            currentPassword.length === 0 ||
            newPassword.length < 12 ||
            confirmPassword.length < 12
          }
        >
          {updateProfile.isPending ? "Updating…" : "Update password"}
        </button>
      </form>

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
        <ShieldCheck size={13} strokeWidth={1.9} aria-hidden="true" /> Your
        password is hashed with Argon2id and is never stored in plain text.
        Changing it revokes every other active session.
      </p>
    </section>
  );
}

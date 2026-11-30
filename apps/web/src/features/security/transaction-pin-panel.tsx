import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useSecurityMutations, useSecurityOverview } from "./security-api";

type PinAction = "none" | "set" | "remove";

type Feedback = { tone: "success" | "error"; message: string } | null;

export function TransactionPinPanel() {
  const { overview, isLoading, isError, refetch } = useSecurityOverview();
  const mutations = useSecurityMutations();

  const [action, setAction] = useState<PinAction>("none");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  function reset() {
    setAction("none");
    setPassword("");
    setPin("");
    setPinConfirm("");
  }

  function handleSet(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (pin !== pinConfirm) {
      setFeedback({ tone: "error", message: "PIN confirmation does not match." });
      return;
    }

    mutations.setPin.mutate(
      { password, pin },
      {
        onSuccess: () => {
          reset();
          setFeedback({
            tone: "success",
            message: "Transaction PIN saved.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to save the PIN."),
          });
        },
      },
    );
  }

  function handleRemove(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    mutations.removePin.mutate(password, {
      onSuccess: () => {
        reset();
        setFeedback({
          tone: "success",
          message: "Transaction PIN removed.",
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to remove the PIN."),
        });
      },
    });
  }

  const pinSet = overview?.transactionPinSet ?? false;

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Transaction PIN</h2>
        <Lock size={17} strokeWidth={1.9} />
      </div>

      <p className="pg-helper">
        A six-digit PIN adds a confirmation step before transfers and
        withdrawals leave your account. The PIN is hashed with Argon2id.
      </p>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading PIN status…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load PIN status.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && overview && (
        <>
          <span
            className={`pg-badge ${
              pinSet ? "pg-badge--positive" : "pg-badge--neutral"
            }`}
          >
            {pinSet ? "PIN set" : "No PIN set"}
          </span>

          {action === "set" && (
            <form className="pg-form" onSubmit={handleSet}>
              <div className="pg-field">
                <label className="pg-label" htmlFor="pin-password">
                  Confirm your password
                </label>
                <input
                  id="pin-password"
                  type="password"
                  className="pg-input"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>

              <div className="pg-form-row">
                <div className="pg-field">
                  <label className="pg-label" htmlFor="pin-value">
                    New PIN
                  </label>
                  <input
                    id="pin-value"
                    type="password"
                    className="pg-input"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={pin}
                    onChange={(event) =>
                      setPin(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    required
                  />
                </div>

                <div className="pg-field">
                  <label className="pg-label" htmlFor="pin-confirm">
                    Confirm PIN
                  </label>
                  <input
                    id="pin-confirm"
                    type="password"
                    className="pg-input"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(event) =>
                      setPinConfirm(
                        event.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    required
                  />
                </div>
              </div>

              <div className="pg-panel-actions">
                <button
                  type="submit"
                  className="sp-button sp-button--primary"
                  disabled={mutations.setPin.isPending}
                >
                  {mutations.setPin.isPending ? "Saving…" : "Save PIN"}
                </button>
                <button type="button" className="sp-button" onClick={reset}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {action === "remove" && (
            <form className="pg-form" onSubmit={handleRemove}>
              <div className="pg-field">
                <label className="pg-label" htmlFor="pin-remove-password">
                  Confirm your password
                </label>
                <input
                  id="pin-remove-password"
                  type="password"
                  className="pg-input"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <span className="pg-helper">
                  With no PIN and no two-factor authentication, transfers no
                  longer require step-up verification.
                </span>
              </div>

              <div className="pg-panel-actions">
                <button
                  type="submit"
                  className="sp-button sp-button--primary"
                  disabled={mutations.removePin.isPending}
                >
                  {mutations.removePin.isPending
                    ? "Removing…"
                    : "Remove PIN"}
                </button>
                <button type="button" className="sp-button" onClick={reset}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {action === "none" && (
            <div className="pg-panel-actions">
              <button
                type="button"
                className="sp-button sp-button--primary"
                onClick={() => {
                  setFeedback(null);
                  setAction("set");
                }}
              >
                <ShieldCheck size={14} strokeWidth={2} />
                {pinSet ? "Replace PIN" : "Set PIN"}
              </button>

              {pinSet && (
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => {
                    setFeedback(null);
                    setAction("remove");
                  }}
                >
                  Remove PIN
                </button>
              )}
            </div>
          )}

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
              <span>{feedback.message}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

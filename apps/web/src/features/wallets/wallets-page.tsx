import { useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet as WalletIcon,
} from "lucide-react";
import { Link } from "react-router";

import { useCreateWallet, useWallets } from "./use-wallets";
import {
  formatMoney,
  minorUnitsToAmount,
  sumMinorUnits,
} from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import type { WalletStatus } from "../../types/wallet";
import "../shared/pages.css";
import "./wallets.css";

function getStatusConfig(status: WalletStatus) {
  switch (status) {
    case "ACTIVE":
      return { label: "Active", tone: "positive" };
    case "FROZEN":
      return { label: "Frozen", tone: "neutral" };
    case "CLOSED":
      return { label: "Closed", tone: "negative" };
    default:
      return { label: status, tone: "neutral" };
  }
}

const createdFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function WalletsPage() {
  const { t } = useI18n();
  const { wallets, isLoading, isError, refetch } = useWallets();
  const createWallet = useCreateWallet();

  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCurrency, setNewCurrency] = useState<"IDR" | "USD">("IDR");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const idrTotal = minorUnitsToAmount(
    sumMinorUnits(
      wallets
        .filter((wallet) => wallet.currency === "IDR")
        .map((wallet) => wallet.balance),
    ),
  );
  const usdTotal = minorUnitsToAmount(
    sumMinorUnits(
      wallets
        .filter((wallet) => wallet.currency === "USD")
        .map((wallet) => wallet.balance),
    ),
  );
  const activeCount = wallets.filter(
    (wallet) => wallet.status === "ACTIVE",
  ).length;

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const name = newName.trim();

    if (name.length === 0) {
      setFeedback({ tone: "error", message: t("Wallet name is required.") });
      return;
    }

    createWallet.mutate(
      { name, currency: newCurrency },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: t("Wallet created successfully."),
          });
          setNewName("");
          setIsCreating(false);
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, t("Unable to create this wallet.")),
          });
        },
      },
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">{t("Financial accounts")}</p>
          <h1 className="sp-page-title">{t("My Wallets")}</h1>
          <p className="sp-page-description">
            {t(
              "Your full portfolio of currency wallets, balances, and account status.",
            )}
          </p>
        </div>

        <div className="pg-header-actions">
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
            {t("Refresh")}
          </button>

          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={() => {
              setIsCreating((value) => !value);
              setFeedback(null);
            }}
          >
            <Plus size={15} strokeWidth={2.2} />
            {t("New wallet")}
          </button>
        </div>
      </section>

      {isCreating && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">{t("Create a wallet")}</h2>
          </div>

          <form className="pg-form pg-form--inline" onSubmit={handleCreate}>
            <label className="pg-field">
              <span className="pg-label">{t("Wallet name")}</span>
              <input
                className="pg-input"
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder={t("e.g. Daily spending")}
                maxLength={80}
                required
              />
            </label>

            <label className="pg-field">
              <span className="pg-label">{t("Currency")}</span>
              <select
                className="pg-select"
                value={newCurrency}
                onChange={(event) =>
                  setNewCurrency(event.target.value as "IDR" | "USD")
                }
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
              </select>
            </label>

            <button
              type="submit"
              className="sp-button sp-button--primary"
              disabled={createWallet.isPending}
            >
              {createWallet.isPending ? t("Creating…") : t("Create wallet")}
            </button>
          </form>

          {feedback && (
            <p className={`pg-feedback pg-feedback--${feedback.tone}`}>
              {feedback.message}
            </p>
          )}
        </section>
      )}

      {!isCreating && feedback && (
        <p className={`pg-feedback pg-feedback--${feedback.tone}`}>
          {feedback.message}
        </p>
      )}

      {!isLoading && !isError && wallets.length > 0 && (
        <section className="wp-summary" aria-label={t("Portfolio summary")}>
          <div className="wp-summary-item">
            <span className="wp-summary-label">{t("IDR portfolio")}</span>
            <strong className="wp-summary-value">
              {formatMoney(idrTotal, "IDR")}
            </strong>
          </div>
          <div className="wp-summary-item">
            <span className="wp-summary-label">{t("USD portfolio")}</span>
            <strong className="wp-summary-value">
              {formatMoney(usdTotal, "USD")}
            </strong>
          </div>
          <div className="wp-summary-item">
            <span className="wp-summary-label">{t("Active wallets")}</span>
            <strong className="wp-summary-value">
              {activeCount}
              <span className="wp-summary-muted"> / {wallets.length}</span>
            </strong>
          </div>
          <div className="wp-summary-item">
            <span className="wp-summary-label">{t("Currencies")}</span>
            <strong className="wp-summary-value">
              {new Set(wallets.map((wallet) => wallet.currency)).size}
            </strong>
          </div>
        </section>
      )}

      {isLoading && (
        <div className="wp-loading-state">
          <RefreshCw size={20} className="wp-loading-icon" />
          <span>{t("Loading wallets…")}</span>
        </div>
      )}

      {isError && (
        <div className="wp-error-state">
          <div className="wp-error-icon">
            <AlertCircle size={19} strokeWidth={1.8} />
          </div>
          <div className="wp-error-content">
            <strong>{t("Unable to load wallets")}</strong>
            <p>{t("The wallet service could not return your data. Please try again.")}</p>
            <button
              type="button"
              className="sp-button sp-button--primary"
              onClick={() => void refetch()}
            >
              {t("Try again")}
            </button>
          </div>
        </div>
      )}

      {!isLoading && !isError && wallets.length === 0 && (
        <div className="wp-empty-state">
          <div className="wp-empty-icon">
            <WalletIcon size={24} strokeWidth={1.6} />
          </div>
          <strong>{t("No wallets found")}</strong>
          <p>{t("Your wallet accounts will appear here when they are available.")}</p>
        </div>
      )}

      {!isLoading && !isError && wallets.length > 0 && (
        <section className="wp-wallet-grid">
          {wallets.map((wallet) => {
            const status = getStatusConfig(wallet.status);

            return (
              <Link
                key={wallet.id}
                to={`/wallets/${wallet.id}`}
                className="wp-wallet-card"
              >
                <div className="wp-card-header">
                  <div
                    className={`wp-card-icon ${
                      wallet.currency === "IDR"
                        ? "wp-icon--idr"
                        : "wp-icon--usd"
                    }`}
                  >
                    <WalletIcon size={18} strokeWidth={1.8} />
                  </div>

                  <span
                    className={`wp-status-badge wp-status-badge--${status.tone}`}
                  >
                    <span
                      className={`wp-status-dot wp-status-dot--${status.tone}`}
                      aria-hidden="true"
                    />
                    {t(status.label)}
                  </span>
                </div>

                <h2 className="wp-card-title">{wallet.name}</h2>
                <p className="wp-card-subtitle">
                  {t("{currency} wallet", { currency: wallet.currency })}
                </p>

                <div className="wp-balance-section">
                  <span className="wp-balance-label">{t("Available balance")}</span>
                  <span className="wp-balance-value">
                    {formatMoney(wallet.balance, wallet.currency)}
                  </span>
                </div>

                <div className="wp-card-footer">
                  <div className="wp-card-info">
                    <span className="wp-info-label">{t("Wallet ID")}</span>
                    <span className="wp-info-value">
                      …{wallet.id.slice(-8).toUpperCase()}
                    </span>
                  </div>
                  <div className="wp-card-info">
                    <span className="wp-info-label">{t("Created")}</span>
                    <span className="wp-info-value">
                      {createdFormatter.format(new Date(wallet.createdAt))}
                    </span>
                  </div>
                </div>

                <span className="wp-card-details">
                  {t("View details")}
                  <ArrowUpRight size={13} strokeWidth={2} />
                </span>
              </Link>
            );
          })}
        </section>
      )}

      <footer className="wp-footer">
        <span>© {new Date().getFullYear()} SentinelPay</span>
        <span>
          <ShieldCheck size={12} strokeWidth={1.8} />
          {t("Secure financial workspace")}
        </span>
      </footer>
    </>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { useWallets } from "../wallets/use-wallets";
import { useCreateTransfer } from "./use-transfers";
import { formatMoney, toMinorUnits } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import type { Transfer } from "../../types/transfer";

const STEPS = ["Source wallet", "Recipient", "Amount", "Review"] as const;

const amountPattern = /^\d+(\.\d{1,2})?$/;

const transferDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

interface TransferReview {
  fromWalletId: string;
  toWalletId: string;
  fromName: string;
  toName: string;
  amount: string;
  currency: string;
  idempotencyKey: string;
}

export function TransferForm() {
  const { wallets, isLoading } = useWallets();
  const createTransfer = useCreateTransfer();

  const [searchParams] = useSearchParams();
  const [fromWalletId, setFromWalletId] = useState(
    searchParams.get("from") ?? "",
  );
  const [toWalletId, setToWalletId] = useState(
    searchParams.get("to") ?? "",
  );
  const [amount, setAmount] = useState(
    searchParams.get("amount") ?? "",
  );
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [review, setReview] = useState<TransferReview | null>(null);
  const [receipt, setReceipt] = useState<Transfer | null>(null);

  const activeWallets = wallets.filter(
    (wallet) => wallet.status === "ACTIVE",
  );

  const source =
    activeWallets.find((wallet) => wallet.id === fromWalletId) ??
    activeWallets.find((wallet) =>
      activeWallets.some(
        (peer) =>
          peer.id !== wallet.id && peer.currency === wallet.currency,
      ),
    ) ??
    activeWallets[0];

  const destination =
    activeWallets.find(
      (wallet) =>
        wallet.id === toWalletId &&
        wallet.id !== source?.id &&
        wallet.currency === source?.currency,
    ) ??
    activeWallets.find(
      (wallet) =>
        wallet.id !== source?.id && wallet.currency === source?.currency,
    );

  const destinationOptions = activeWallets.filter(
    (wallet) =>
      wallet.id !== source?.id && wallet.currency === source?.currency,
  );

  function resetFlow() {
    setReceipt(null);
    setReview(null);
    setError("");
    setStep(0);
    setAmount("");
  }

  function selectSource(walletId: string) {
    setFromWalletId(walletId);
    setToWalletId("");
    setError("");
  }

  function goBack() {
    setError("");
    setStep((current) => Math.max(0, current - 1));
  }

  function goNext() {
    setError("");

    if (step === 0) {
      if (!source) {
        setError("Select a wallet to send from.");
        return;
      }
      setStep(1);
      return;
    }

    if (step === 1) {
      if (!destination) {
        setError("Select a destination wallet in the same currency.");
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!source || !destination) {
        setError("Select both wallets before continuing.");
        return;
      }

      const trimmed = amount.trim();

      if (!amountPattern.test(trimmed) || Number(trimmed) <= 0) {
        setError(
          "Enter an amount greater than zero with up to two decimals.",
        );
        return;
      }

      if (toMinorUnits(trimmed) > toMinorUnits(source.balance)) {
        setError("The amount exceeds the available balance in this wallet.");
        return;
      }

      setReview((current) => {
        if (
          current &&
          current.fromWalletId === source.id &&
          current.toWalletId === destination.id &&
          current.amount === trimmed
        ) {
          return current;
        }

        return {
          fromWalletId: source.id,
          toWalletId: destination.id,
          fromName: source.name,
          toName: destination.name,
          amount: trimmed,
          currency: source.currency,
          idempotencyKey: crypto.randomUUID(),
        };
      });
      setStep(3);
    }
  }

  function executeTransfer() {
    if (!review) {
      return;
    }

    setError("");

    createTransfer.mutate(
      {
        fromWalletId: review.fromWalletId,
        toWalletId: review.toWalletId,
        amount: review.amount,
        idempotencyKey: review.idempotencyKey,
      },
      {
        onSuccess: (transfer) => {
          setReview(null);
          setReceipt(transfer);
        },
        onError: (transferError) => {
          setError(
            getApiErrorMessage(
              transferError,
              "Unable to complete this transfer.",
            ),
          );
        },
      },
    );
  }

  if (isLoading) {
    return (
      <section className="pg-panel pg-transfer-setup">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">New transfer</h2>
        </div>
        <div className="pg-empty pg-empty--compact">
          <span>Loading your wallets…</span>
        </div>
      </section>
    );
  }

  if (activeWallets.length < 2) {
    return (
      <section className="pg-panel pg-transfer-setup">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">New transfer</h2>
        </div>
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>
            You need at least two active wallets in the same currency before
            you can transfer funds.
          </span>
          <Link to="/wallets" className="sp-button">
            Manage wallets
          </Link>
        </div>
      </section>
    );
  }

  if (receipt) {
    return (
      <section className="pg-panel pg-transfer-setup tp-wizard">
        <div className="tp-result">
          <span className="tp-result-icon">
            <CheckCircle2 size={26} strokeWidth={1.8} />
          </span>

          <p className="tp-result-eyebrow">Transfer completed</p>
          <h2 className="tp-result-title">
            {formatMoney(receipt.amount, receipt.currency)}
          </h2>
          <p className="tp-result-sub">
            {receipt.fromWalletName ?? "Wallet"} →{" "}
            {receipt.toWalletName ?? "Wallet"}
          </p>

          <dl className="pg-detail-list tp-result-list">
            <div className="pg-detail-row">
              <dt>Status</dt>
              <dd>
                <span className="pg-badge pg-badge--positive">
                  <span className="pg-badge-dot" aria-hidden="true" />
                  {receipt.status === "COMPLETED" ? "Completed" : receipt.status}
                </span>
              </dd>
            </div>
            <div className="pg-detail-row">
              <dt>Reference</dt>
              <dd className="sp-money">{receipt.reference ?? receipt.id}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Date</dt>
              <dd>{transferDateFormatter.format(new Date(receipt.createdAt))}</dd>
            </div>
          </dl>

          <div className="tp-result-actions">
            <Link
              to={`/transactions/${receipt.id}`}
              className="sp-button sp-button--primary"
            >
              View receipt
              <ArrowRight size={14} strokeWidth={2} />
            </Link>
            <button type="button" className="sp-button" onClick={resetFlow}>
              New transfer
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="pg-panel pg-transfer-setup tp-wizard">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">New transfer</h2>
        <span className="pg-panel-hint">Internal wallet transfer</span>
      </div>

      <ol className="tp-steps">
        {STEPS.map((label, index) => (
          <li
            key={label}
            className={`tp-step ${
              index === step
                ? "is-active"
                : index < step
                  ? "is-done"
                  : ""
            }`}
            aria-current={index === step ? "step" : undefined}
          >
            <span className="tp-step-dot">
              {index < step ? <CheckCircle2 size={13} strokeWidth={2.4} /> : index + 1}
            </span>
            <span className="tp-step-label">{label}</span>
          </li>
        ))}
      </ol>

      <form
        className="tp-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (step === 3) {
            executeTransfer();
          } else {
            goNext();
          }
        }}
      >
        {step === 0 && (
          <fieldset className="tp-fieldset">
            <legend className="tp-legend">
              Which wallet should the money leave?
            </legend>

            <div className="tp-options">
              {activeWallets.map((wallet) => (
                <button
                  key={wallet.id}
                  type="button"
                  className={`tp-option ${
                    source?.id === wallet.id ? "is-selected" : ""
                  }`}
                  aria-pressed={source?.id === wallet.id}
                  onClick={() => selectSource(wallet.id)}
                >
                  <span className="tp-option-icon">
                    <Wallet size={15} strokeWidth={1.9} />
                  </span>
                  <span className="tp-option-main">
                    <strong>{wallet.name}</strong>
                    <span>{wallet.currency} wallet</span>
                  </span>
                  <span className="tp-option-meta">
                    <span>Available</span>
                    <strong>{formatMoney(wallet.balance, wallet.currency)}</strong>
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {step === 1 && (
          <fieldset className="tp-fieldset">
            <legend className="tp-legend">
              Which wallet should receive the funds?
            </legend>

            {destinationOptions.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <AlertCircle size={20} strokeWidth={1.8} />
                <span>
                  No other active {source?.currency ?? ""} wallet is available
                  to receive this transfer. Add or activate a wallet in the
                  same currency first.
                </span>
                <Link to="/wallets" className="sp-button">
                  Manage wallets
                </Link>
              </div>
            ) : (
              <div className="tp-options">
                {destinationOptions.map((wallet) => (
                  <button
                    key={wallet.id}
                    type="button"
                    className={`tp-option ${
                      destination?.id === wallet.id ? "is-selected" : ""
                    }`}
                    aria-pressed={destination?.id === wallet.id}
                    onClick={() => {
                      setToWalletId(wallet.id);
                      setError("");
                    }}
                  >
                    <span className="tp-option-icon">
                      <Wallet size={15} strokeWidth={1.9} />
                    </span>
                    <span className="tp-option-main">
                      <strong>{wallet.name}</strong>
                      <span>{wallet.currency} wallet</span>
                    </span>
                    <span className="tp-option-meta">
                      <span>Balance</span>
                      <strong>{formatMoney(wallet.balance, wallet.currency)}</strong>
                    </span>
                  </button>
                ))}
              </div>
            )}

            <p className="pg-note">
              Only wallets in {source?.currency ?? "the same currency"} can
              receive this transfer.
            </p>
          </fieldset>
        )}

        {step === 2 && (
          <div className="tp-amount-step">
            <div className="tp-transfer-line">
              <span>
                {source?.name}
                <em>{formatMoney(source?.balance ?? "0", source?.currency ?? "IDR")}</em>
              </span>
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                {destination?.name}
                <em>{destination?.currency}</em>
              </span>
            </div>

            <label className="pg-field">
              <span className="pg-label">
                Amount ({source?.currency ?? "IDR"})
              </span>
              <input
                className="pg-input tp-amount-input"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setError("");
                }}
                autoComplete="off"
                autoFocus
                required
              />
            </label>

            <p className="pg-note">
              Transfer notes are not available for internal transfers yet.
            </p>
          </div>
        )}

        {step === 3 && review && (
          <>
            <dl className="pg-detail-list tp-review">
              <div className="pg-detail-row">
                <dt>From</dt>
                <dd>{review.fromName}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>To</dt>
                <dd>{review.toName}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Amount</dt>
                <dd className="tp-review-amount">
                  {formatMoney(review.amount, review.currency)}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Transfer type</dt>
                <dd>Internal wallet transfer</dd>
              </div>
            </dl>

            <p className="pg-note tp-confirm-note">
              Money moves immediately between your wallets when you confirm.
              This request is idempotent and can be safely retried.
            </p>
          </>
        )}

        {error && (
          <p role="alert" className="pg-feedback pg-feedback--error">
            <AlertCircle size={16} strokeWidth={2} />
            <span>{error}</span>
          </p>
        )}

        <div className="tp-actions">
          {step > 0 ? (
            <button
              type="button"
              className="sp-button"
              onClick={goBack}
              disabled={createTransfer.isPending}
            >
              <ArrowLeft size={14} strokeWidth={2} />
              Back
            </button>
          ) : (
            <span />
          )}

          <button
            type="submit"
            className="sp-button sp-button--primary"
            disabled={createTransfer.isPending}
          >
            {step === 3 ? (
              <>
                <ShieldCheck size={15} strokeWidth={2} />
                {createTransfer.isPending ? "Sending…" : "Confirm transfer"}
              </>
            ) : (
              <>
                Continue
                <ArrowRight size={14} strokeWidth={2} />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}

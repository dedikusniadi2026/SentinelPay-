import { useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
} from "lucide-react";
import { Link } from "react-router";

import {
  useCreateDeposit,
  useCreateWithdrawal,
} from "../transactions/use-transfers";
import {
  calculateWithdrawalFee,
  formatMoney,
  minorUnitsToAmount,
  toMinorUnits,
} from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import type { Transfer } from "../../types/transfer";
import type { Wallet } from "../../types/wallet";

type Feedback =
  | { tone: "success"; message: string; transaction: Transfer }
  | { tone: "error"; message: string }
  | null;

const amountPattern = /^\d+(\.\d{1,2})?$/;

function FundingForm({
  wallet,
  kind,
}: {
  wallet: Wallet;
  kind: "deposit" | "withdrawal";
}) {
  const deposit = useCreateDeposit();
  const withdrawal = useCreateWithdrawal();
  const mutation = kind === "deposit" ? deposit : withdrawal;

  const [amount, setAmount] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);

  const isWithdrawal = kind === "withdrawal";
  const trimmed = amount.trim();
  const parsedAmount = amountPattern.test(trimmed) ? trimmed : null;
  const fee =
    isWithdrawal && parsedAmount
      ? calculateWithdrawalFee(parsedAmount, wallet.currency)
      : null;
  const total =
    isWithdrawal && parsedAmount && fee
      ? minorUnitsToAmount(toMinorUnits(parsedAmount) + toMinorUnits(fee))
      : null;
  const exceedsBalance =
    total !== null && toMinorUnits(total) > toMinorUnits(wallet.balance);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (!parsedAmount || toMinorUnits(parsedAmount) <= 0n) {
      setFeedback({
        tone: "error",
        message: "Enter an amount greater than zero with up to two decimals.",
      });
      return;
    }

    if (isWithdrawal && exceedsBalance) {
      setFeedback({
        tone: "error",
        message: "Amount plus the withdrawal fee exceeds this wallet balance.",
      });
      return;
    }

    const idempotencyKey = crypto.randomUUID();

    mutation.mutate(
      {
        walletId: wallet.id,
        amount: parsedAmount,
        idempotencyKey,
      },
      {
        onSuccess: (transaction) => {
          setFeedback({
            tone: "success",
            message: isWithdrawal
              ? "Withdrawal completed successfully."
              : "Deposit completed successfully.",
            transaction,
          });
          setAmount("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              isWithdrawal
                ? "Unable to complete this withdrawal."
                : "Unable to complete this deposit.",
            ),
          });
        },
      },
    );
  }

  return (
    <form className="pg-form" onSubmit={handleSubmit}>
      <label className="pg-field">
        <span className="pg-label">
          Amount ({wallet.currency})
        </span>
        <input
          className="pg-input"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          autoComplete="off"
          required
        />
      </label>

      {isWithdrawal && (
        <dl className="pg-detail-list">
          <div className="pg-detail-row">
            <dt>Fee (0.5%)</dt>
            <dd>{fee ? formatMoney(fee, wallet.currency) : "—"}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Total debited</dt>
            <dd className={exceedsBalance ? "pg-text-negative" : undefined}>
              {total ? formatMoney(total, wallet.currency) : "—"}
            </dd>
          </div>
        </dl>
      )}

      <button
        type="submit"
        className="sp-button sp-button--primary"
        disabled={mutation.isPending || (isWithdrawal && exceedsBalance)}
      >
        {isWithdrawal ? (
          <ArrowUpFromLine size={15} strokeWidth={2} />
        ) : (
          <ArrowDownToLine size={15} strokeWidth={2} />
        )}
        {mutation.isPending
          ? isWithdrawal
            ? "Withdrawing…"
            : "Depositing…"
          : isWithdrawal
            ? "Withdraw from wallet"
            : "Deposit to wallet"}
      </button>

      {feedback && (
        <div className={`pg-feedback pg-feedback--${feedback.tone}`}>
          {feedback.tone === "success" ? (
            <CheckCircle2 size={16} strokeWidth={2} />
          ) : (
            <AlertCircle size={16} strokeWidth={2} />
          )}
          <span>{feedback.message}</span>
          {feedback.tone === "success" && (
            <Link
              to={`/transactions/${feedback.transaction.id}`}
              className="sp-text-link"
            >
              View receipt
            </Link>
          )}
        </div>
      )}
    </form>
  );
}

export function WalletFunding({ wallet }: { wallet: Wallet }) {
  if (wallet.status !== "ACTIVE") {
    return (
      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Fund this wallet</h2>
        </div>
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>
            This wallet is {wallet.status.toLowerCase()}. Deposits and
            withdrawals are only available while it is active.
          </span>
        </div>
      </section>
    );
  }

  return (
    <div className="pg-grid-2">
      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Deposit</h2>
          <span className="pg-panel-hint">Simulated funding</span>
        </div>
        <FundingForm wallet={wallet} kind="deposit" />
        <p className="pg-note">
          Deposits credit this wallet immediately and are recorded in the
          ledger.
        </p>
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Withdraw</h2>
          <span className="pg-panel-hint">
            0.5% fee · min {formatMoney(
              wallet.currency === "IDR" ? "2500.00" : "1.00",
              wallet.currency,
            )}
          </span>
        </div>
        <FundingForm wallet={wallet} kind="withdrawal" />
        <p className="pg-note">
          Withdrawals debit the amount plus the fee from this wallet.
        </p>
      </section>
    </div>
  );
}

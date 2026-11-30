import { useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  CalendarDays,
  PiggyBank,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { Link } from "react-router";

import {
  useCloseSavingsGoal,
  useContributeToGoal,
  useCreateSavingsGoal,
  useSavingsGoals,
  useWithdrawFromGoal,
} from "./savings-goals-api";
import { useWallets } from "../wallets/use-wallets";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { getApiErrorMessage } from "../../lib/errors";
import {
  formatMoney,
  minorUnitsToAmount,
  toMinorUnits,
} from "../../lib/money";
import type { SavingsGoal } from "../../types/savings-goal";
import "../shared/pages.css";
import "./savings-goals.css";

type MoneyMode = "contribute" | "withdraw";

interface MoneyDraft {
  goalId: string;
  mode: MoneyMode;
  walletId: string;
  amount: string;
}

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function goalProgress(goal: SavingsGoal): number {
  const target = toMinorUnits(goal.targetAmount);
  const balance = toMinorUnits(goal.balance);

  if (target <= 0n) {
    return 0;
  }

  const percent = (balance * 100n) / target;

  return Number(percent > 100n ? 100n : percent);
}

export function SavingsGoalsPage() {
  const { goals, isLoading, isError, refetch } = useSavingsGoals();
  const { wallets } = useWallets();
  const confirm = useConfirm();
  const createGoal = useCreateSavingsGoal();
  const contribute = useContributeToGoal();
  const withdraw = useWithdrawFromGoal();
  const closeGoal = useCloseSavingsGoal();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currency, setCurrency] = useState<"IDR" | "USD">("IDR");
  const [targetDate, setTargetDate] = useState("");
  const [createError, setCreateError] = useState("");
  const [draft, setDraft] = useState<MoneyDraft | null>(null);
  const [moneyError, setMoneyError] = useState("");

  const totals = goals.reduce<
    Record<string, { saved: bigint; target: bigint }>
  >((accumulator, goal) => {
    const entry = accumulator[goal.currency] ?? {
      saved: 0n,
      target: 0n,
    };
    entry.saved += toMinorUnits(goal.balance);
    entry.target += toMinorUnits(goal.targetAmount);
    accumulator[goal.currency] = entry;

    return accumulator;
  }, {});

  const reached = goals.filter(
    (goal) => toMinorUnits(goal.balance) >= toMinorUnits(goal.targetAmount),
  ).length;

  const goalWalletIds = new Set(goals.map((goal) => goal.walletId));

  const currencySummaries = Object.entries(totals).map(([code, value]) => {
    const rawPercent =
      value.target > 0n ? Number((value.saved * 100n) / value.target) : 0;

    return {
      code,
      saved: value.saved,
      target: value.target,
      percent: rawPercent > 100 ? 100 : rawPercent,
    };
  });

  function resetCreateForm() {
    setName("");
    setTargetAmount("");
    setCurrency("IDR");
    setTargetDate("");
    setCreateError("");
  }

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault();
    setCreateError("");

    if (!name.trim()) {
      setCreateError("Give the goal a name.");
      return;
    }

    if (!/^\d+(?:\.\d{1,2})?$/.test(targetAmount)) {
      setCreateError("Enter a target amount with up to 2 decimals.");
      return;
    }

    try {
      await createGoal.mutateAsync({
        name: name.trim(),
        targetAmount,
        currency,
        targetDate: targetDate || undefined,
      });
      resetCreateForm();
      setShowCreate(false);
    } catch (error) {
      setCreateError(
        getApiErrorMessage(error, "Unable to create the savings goal."),
      );
    }
  }

  function openMoneyForm(goal: SavingsGoal, mode: MoneyMode) {
    const eligible = eligibleWallets(goal)[0];

    setMoneyError("");
    setDraft({
      goalId: goal.id,
      mode,
      walletId: eligible?.id ?? "",
      amount: "",
    });
  }

  async function submitMoney(event: React.FormEvent) {
    event.preventDefault();

    if (!draft) {
      return;
    }

    setMoneyError("");

    if (!draft.walletId) {
      setMoneyError("Choose a wallet first.");
      return;
    }

    if (!/^\d+(?:\.\d{1,2})?$/.test(draft.amount)) {
      setMoneyError("Enter an amount with up to 2 decimals.");
      return;
    }

    try {
      const input = {
        goalId: draft.goalId,
        amount: draft.amount,
        walletId: draft.walletId,
        idempotencyKey: crypto.randomUUID(),
      };

      if (draft.mode === "contribute") {
        await contribute.mutateAsync(input);
      } else {
        await withdraw.mutateAsync(input);
      }

      setDraft(null);
    } catch (error) {
      setMoneyError(
        getApiErrorMessage(error, "Unable to move the money."),
      );
    }
  }

  async function closeGoalNow(goal: SavingsGoal) {
    const approved = await confirm({
      title: "Close this savings goal?",
      description: `“${goal.name}” will be closed and removed from your savings plan. This cannot be undone.`,
      confirmLabel: "Close goal",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    closeGoal.mutate(goal.id);
  }

  function eligibleWallets(goal: SavingsGoal) {
    return wallets.filter(
      (wallet) =>
        wallet.currency === goal.currency &&
        wallet.status === "ACTIVE" &&
        !goalWalletIds.has(wallet.id),
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">MY FINANCES</p>
          <h1 className="sp-page-title">Savings goals</h1>
          <p className="sp-page-description">
            Each goal holds money in its own wallet, so every contribution and
            withdrawal is a real ledger transfer.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} />
            Refresh
          </button>
          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={() => {
              setShowCreate((current) => !current);
              setCreateError("");
            }}
          >
            {showCreate ? <X size={15} strokeWidth={2} /> : <Plus size={15} strokeWidth={2} />}
            {showCreate ? "Cancel" : "New goal"}
          </button>
        </div>
      </section>

      <section className="pg-panel sg-summary" aria-label="Savings overview">
        <div className="sg-summary-head">
          <div>
            <h2 className="pg-panel-title">Savings plan</h2>
            <p className="pg-panel-hint">
              {goals.length} active {goals.length === 1 ? "goal" : "goals"} ·{" "}
              {reached} {reached === 1 ? "target" : "targets"} reached
            </p>
          </div>
          <span className="pg-badge pg-badge--neutral">
            <span className="pg-badge-dot" />
            Wallet-backed
          </span>
        </div>

        {currencySummaries.length === 0 ? (
          <p className="pg-note">
            Create a goal to start tracking progress toward a target.
          </p>
        ) : (
          <div className="sg-summary-grid">
            {currencySummaries.map((entry) => (
              <div key={entry.code} className="sg-summary-item">
                <div className="sg-summary-top">
                  <span className="sg-summary-label">
                    {entry.code} saved
                  </span>
                  <span className="sg-summary-percent">
                    {entry.percent}%
                  </span>
                </div>
                <strong className="sg-summary-value">
                  {formatMoney(minorUnitsToAmount(entry.saved), entry.code)}
                </strong>
                <span className="sg-summary-target">
                  of {formatMoney(minorUnitsToAmount(entry.target), entry.code)}
                </span>
                <div
                  className="sg-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={entry.percent}
                  aria-label={`${entry.code} savings progress`}
                >
                  <span
                    className="sg-progress-fill"
                    style={{ width: `${entry.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showCreate && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Create a savings goal</h2>
          </div>

          <form className="pg-form" onSubmit={(event) => void submitCreate(event)}>
            <div className="pg-form-row">
              <label className="pg-field">
                <span className="pg-label">Goal name</span>
                <input
                  className="pg-input"
                  value={name}
                  maxLength={50}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Emergency fund"
                  required
                />
              </label>

              <label className="pg-field">
                <span className="pg-label">Target amount</span>
                <input
                  className="pg-input"
                  inputMode="decimal"
                  value={targetAmount}
                  onChange={(event) => setTargetAmount(event.target.value)}
                  placeholder="10000000.00"
                  required
                />
              </label>

              <label className="pg-field">
                <span className="pg-label">Currency</span>
                <select
                  className="pg-select"
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value as "IDR" | "USD")
                  }
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                </select>
              </label>

              <label className="pg-field">
                <span className="pg-label">Target date (optional)</span>
                <input
                  className="pg-input"
                  type="date"
                  value={targetDate}
                  onChange={(event) => setTargetDate(event.target.value)}
                />
              </label>
            </div>

            {createError && (
              <p className="pg-form-error" role="alert">
                {createError}
              </p>
            )}

            <div className="pg-header-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={createGoal.isPending}
              >
                <PiggyBank size={15} strokeWidth={2} />
                {createGoal.isPending ? "Creating…" : "Create goal"}
              </button>
            </div>
          </form>
        </section>
      )}

      {!showCreate && closeGoal.error && (
        <p className="pg-form-error" role="alert">
          {getApiErrorMessage(
            closeGoal.error,
            "Unable to close the savings goal.",
          )}
        </p>
      )}

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading savings goals…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={24} strokeWidth={1.7} />
          <strong>Unable to load savings goals</strong>
          <span>We could not reach the savings service.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && goals.length === 0 && (
        <div className="pg-empty">
          <PiggyBank size={24} strokeWidth={1.7} />
          <strong>No savings goals yet</strong>
          <span>
            Create a goal to start setting money aside. Contributions move real
            funds from one of your wallets.
          </span>
          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={15} strokeWidth={2} />
            Create your first goal
          </button>
        </div>
      )}

      {!isLoading && !isError && goals.length > 0 && (
        <section className="sg-grid">
          {goals.map((goal) => {
            const progress = goalProgress(goal);
            const complete =
              toMinorUnits(goal.balance) >= toMinorUnits(goal.targetAmount);
            const hasBalance = toMinorUnits(goal.balance) > 0n;
            const options = eligibleWallets(goal);
            const isActiveDraft = draft?.goalId === goal.id;

            return (
              <article key={goal.id} className="sg-card">
                <header className="sg-card-head">
                  <span className="sg-icon">
                    <PiggyBank size={18} strokeWidth={1.9} />
                  </span>
                  <div className="sg-title">
                    <strong>{goal.name}</strong>
                    <span>
                      {goal.targetDate
                        ? `Target ${dateFormatter.format(
                            new Date(`${goal.targetDate}T00:00:00`),
                          )}`
                        : "No target date"}
                    </span>
                  </div>
                  <span
                    className={`pg-badge pg-badge--${
                      complete ? "positive" : "neutral"
                    }`}
                  >
                    {complete ? "Target reached" : "Active"}
                  </span>
                </header>

                <div className="sg-amounts">
                  <strong>{formatMoney(goal.balance, goal.currency)}</strong>
                  <span>
                    of {formatMoney(goal.targetAmount, goal.currency)}
                  </span>
                </div>

                <div
                  className="sg-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  aria-label={`${goal.name} progress`}
                >
                  <span
                    className="sg-progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>

                <div className="sg-progress-meta">
                  <span>{progress}% saved</span>
                  <span>{goal.currency}</span>
                </div>

                <div className="sg-actions">
                  <button
                    type="button"
                    className="sp-button sp-button--primary"
                    onClick={() => openMoneyForm(goal, "contribute")}
                  >
                    <ArrowDownToLine size={14} strokeWidth={2} />
                    Add money
                  </button>
                  <button
                    type="button"
                    className="sp-button"
                    onClick={() => openMoneyForm(goal, "withdraw")}
                    disabled={!hasBalance}
                  >
                    <ArrowUpFromLine size={14} strokeWidth={2} />
                    Withdraw
                  </button>
                  <Link
                    to={`/wallets/${goal.walletId}`}
                    className="sp-button"
                  >
                    Wallet
                    <ArrowUpRight size={13} strokeWidth={2} />
                  </Link>
                </div>

                <div className="sg-footer">
                  <Link
                    to="/transactions"
                    className="sp-text-link sg-footer-link"
                  >
                    <CalendarDays size={13} strokeWidth={1.9} />
                    View transfers
                  </Link>
                  <button
                    type="button"
                    className="sg-close"
                    onClick={() => void closeGoalNow(goal)}
                    disabled={hasBalance || closeGoal.isPending}
                    title={
                      hasBalance
                        ? "Withdraw the remaining balance before closing this goal"
                        : "Close this goal"
                    }
                  >
                    Close goal
                  </button>
                </div>

                {isActiveDraft && draft && (
                  <form
                    className="sg-money-form"
                    onSubmit={(event) => void submitMoney(event)}
                  >
                    <div className="sg-money-head">
                      <strong>
                        {draft.mode === "contribute"
                          ? "Add money to this goal"
                          : "Withdraw from this goal"}
                      </strong>
                      <button
                        type="button"
                        className="sg-money-close"
                        onClick={() => setDraft(null)}
                        aria-label="Cancel"
                      >
                        <X size={14} strokeWidth={2} />
                      </button>
                    </div>

                    {options.length === 0 ? (
                      <p className="pg-note">
                        Create an active {goal.currency} wallet first.{" "}
                        <Link to="/wallets" className="sp-text-link">
                          Manage wallets
                        </Link>
                      </p>
                    ) : (
                      <>
                        <label className="pg-field">
                          <span className="pg-label">
                            {draft.mode === "contribute"
                              ? "From wallet"
                              : "To wallet"}
                          </span>
                          <select
                            className="pg-select"
                            value={draft.walletId}
                            onChange={(event) =>
                              setDraft({
                                ...draft,
                                walletId: event.target.value,
                              })
                            }
                            required
                          >
                            <option value="">Select a wallet</option>
                            {options.map((wallet) => (
                              <option key={wallet.id} value={wallet.id}>
                                {wallet.name} ·{" "}
                                {formatMoney(wallet.balance, wallet.currency)}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="pg-field">
                          <span className="pg-label">Amount</span>
                          <input
                            className="pg-input"
                            inputMode="decimal"
                            value={draft.amount}
                            onChange={(event) =>
                              setDraft({
                                ...draft,
                                amount: event.target.value,
                              })
                            }
                            placeholder="500000.00"
                            required
                          />
                        </label>

                        {moneyError && (
                          <p className="pg-form-error" role="alert">
                            {moneyError}
                          </p>
                        )}

                        <button
                          type="submit"
                          className="sp-button sp-button--primary"
                          disabled={
                            contribute.isPending || withdraw.isPending
                          }
                        >
                          {draft.mode === "contribute"
                            ? "Move into goal"
                            : "Move to wallet"}
                        </button>
                      </>
                    )}
                  </form>
                )}
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}

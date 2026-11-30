import { useState } from "react";
import { Save, X } from "lucide-react";

import type {
  RuleCurrency,
  RuleInput,
  RuleScope,
  RuleTransactionType,
  TransactionRule,
} from "./admin-rules-api";

interface RuleFormProps {
  mode: "create" | "update";
  initial?: TransactionRule;
  submitLabel: string;
  busy: boolean;
  includeActive?: boolean;
  onSubmit: (input: RuleInput) => void;
  onCancel?: () => void;
}

function toLocalInput(value: string | null | undefined): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);

  return local.toISOString().slice(0, 16);
}

export function RuleForm({
  mode,
  initial,
  submitLabel,
  busy,
  includeActive = false,
  onSubmit,
  onCancel,
}: RuleFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(
    initial?.description ?? "",
  );
  const [scope, setScope] = useState<RuleScope>(initial?.scope ?? "GLOBAL");
  const [currency, setCurrency] = useState<RuleCurrency>(
    initial?.currency ?? "IDR",
  );
  const [transactionType, setTransactionType] =
    useState<RuleTransactionType>(initial?.transactionType ?? "TRANSFER");
  const [minAmount, setMinAmount] = useState(initial?.minAmount ?? "");
  const [maxAmount, setMaxAmount] = useState(initial?.maxAmount ?? "");
  const [dailyLimit, setDailyLimit] = useState(initial?.dailyLimit ?? "");
  const [monthlyLimit, setMonthlyLimit] = useState(
    initial?.monthlyLimit ?? "",
  );
  const [perUserDailyLimit, setPerUserDailyLimit] = useState(
    initial?.perUserDailyLimit ?? "",
  );
  const [active, setActive] = useState(initial?.active ?? true);
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    initial ? toLocalInput(initial.effectiveFrom) : "",
  );
  const [effectiveTo, setEffectiveTo] = useState(() =>
    initial?.effectiveTo ? toLocalInput(initial.effectiveTo) : "",
  );
  const [priority, setPriority] = useState(
    String(initial?.priority ?? 100),
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();

    if (trimmedName.length < 3) {
      return;
    }

    const input: RuleInput = {
      name: trimmedName,
      description: description.trim(),
      scope,
      priority: Number(priority) || 100,
    };

    if (scope === "CURRENCY") input.currency = currency;
    if (scope === "TYPE") input.transactionType = transactionType;

    const money: Array<
      [
        "minAmount" | "maxAmount" | "dailyLimit" | "monthlyLimit" | "perUserDailyLimit",
        string,
      ]
    > = [
      ["minAmount", minAmount],
      ["maxAmount", maxAmount],
      ["dailyLimit", dailyLimit],
      ["monthlyLimit", monthlyLimit],
      ["perUserDailyLimit", perUserDailyLimit],
    ];

    for (const [field, raw] of money) {
      const value = raw.trim();

      if (value || mode === "update") {
        input[field] = value;
      }
    }

    if (includeActive) input.active = active;
    if (effectiveFrom) input.effectiveFrom = new Date(effectiveFrom).toISOString();
    if (effectiveTo) input.effectiveTo = new Date(effectiveTo).toISOString();

    onSubmit(input);
  }

  return (
    <form className="pg-form" onSubmit={handleSubmit}>
      <div className="pg-form-row">
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-name">
            Rule name
          </label>
          <input
            id="rule-name"
            className="pg-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={3}
            maxLength={120}
            required
          />
        </div>

        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-scope">
            Scope
          </label>
          <select
            id="rule-scope"
            className="pg-select"
            value={scope}
            onChange={(event) => setScope(event.target.value as RuleScope)}
          >
            <option value="GLOBAL">Global</option>
            <option value="CURRENCY">Currency</option>
            <option value="TYPE">Transaction type</option>
          </select>
        </div>

        {scope === "CURRENCY" && (
          <div className="pg-field">
            <label className="pg-label" htmlFor="rule-currency">
              Currency
            </label>
            <select
              id="rule-currency"
              className="pg-select"
              value={currency}
              onChange={(event) =>
                setCurrency(event.target.value as RuleCurrency)
              }
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        )}

        {scope === "TYPE" && (
          <div className="pg-field">
            <label className="pg-label" htmlFor="rule-type">
              Transaction type
            </label>
            <select
              id="rule-type"
              className="pg-select"
              value={transactionType}
              onChange={(event) =>
                setTransactionType(
                  event.target.value as RuleTransactionType,
                )
              }
            >
              <option value="TRANSFER">Transfer</option>
              <option value="DEPOSIT">Deposit</option>
              <option value="WITHDRAWAL">Withdrawal</option>
            </select>
          </div>
        )}

        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-priority">
            Priority
          </label>
          <input
            id="rule-priority"
            className="pg-input"
            type="number"
            min={1}
            max={1000}
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          />
        </div>
      </div>

      <div className="pg-field">
        <label className="pg-label" htmlFor="rule-description">
          Description
        </label>
        <input
          id="rule-description"
          className="pg-input"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={500}
        />
      </div>

      <div className="pg-form-row">
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-min">
            Minimum per transaction
          </label>
          <input
            id="rule-min"
            className="pg-input"
            inputMode="decimal"
            value={minAmount}
            onChange={(event) => setMinAmount(event.target.value)}
            placeholder="e.g. 10.00"
          />
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-max">
            Maximum per transaction
          </label>
          <input
            id="rule-max"
            className="pg-input"
            inputMode="decimal"
            value={maxAmount}
            onChange={(event) => setMaxAmount(event.target.value)}
            placeholder="e.g. 25000.00"
          />
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-daily">
            Platform daily ceiling
          </label>
          <input
            id="rule-daily"
            className="pg-input"
            inputMode="decimal"
            value={dailyLimit}
            onChange={(event) => setDailyLimit(event.target.value)}
          />
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-monthly">
            Platform monthly ceiling
          </label>
          <input
            id="rule-monthly"
            className="pg-input"
            inputMode="decimal"
            value={monthlyLimit}
            onChange={(event) => setMonthlyLimit(event.target.value)}
          />
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-per-user">
            Per-customer daily ceiling
          </label>
          <input
            id="rule-per-user"
            className="pg-input"
            inputMode="decimal"
            value={perUserDailyLimit}
            onChange={(event) => setPerUserDailyLimit(event.target.value)}
          />
        </div>
      </div>

      <div className="pg-form-row">
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-effective-from">
            Effective from
          </label>
          <input
            id="rule-effective-from"
            className="pg-input"
            type="datetime-local"
            value={effectiveFrom === "—" ? "" : effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </div>
        <div className="pg-field">
          <label className="pg-label" htmlFor="rule-effective-to">
            Effective to (exclusive)
          </label>
          <input
            id="rule-effective-to"
            className="pg-input"
            type="datetime-local"
            value={effectiveTo === "—" ? "" : effectiveTo}
            onChange={(event) => setEffectiveTo(event.target.value)}
          />
        </div>
        {includeActive && (
          <label className="pg-check-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            <span>Active immediately</span>
          </label>
        )}
      </div>

      <p className="pg-note">
        Amounts are decimal strings evaluated with integer minor units on the
        server. Rules are enforced inside the database transaction; this form
        only stores the policy. Leave a field blank to leave it unrestricted.
      </p>

      <div className="pg-panel-actions">
        <button
          type="submit"
          className="sp-button sp-button--primary"
          disabled={busy || name.trim().length < 3}
        >
          <Save size={14} strokeWidth={2} />
          {busy ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="sp-button" onClick={onCancel}>
            <X size={14} strokeWidth={2} />
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

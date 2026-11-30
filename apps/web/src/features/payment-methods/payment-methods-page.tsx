import { useState } from "react";
import {
  AlertCircle,
  CreditCard,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";

import { useConfirm } from "../../components/ui/confirm-dialog";
import { useToast } from "../../components/ui/toast";
import { getApiErrorMessage } from "../../lib/errors";
import {
  useCreatePaymentMethod,
  usePaymentMethods,
  useRemovePaymentMethod,
  useSetPaymentMethodFavorite,
  type PaymentMethodCurrency,
  type PaymentMethodKind,
} from "./payment-methods-api";
import "../shared/pages.css";

const createdFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function PaymentMethodsPage() {
  const { methods, isLoading, isError, refetch } = usePaymentMethods();
  const createMethod = useCreatePaymentMethod();
  const removeMethod = useRemovePaymentMethod();
  const setFavorite = useSetPaymentMethodFavorite();
  const confirm = useConfirm();
  const toast = useToast();

  const [isAdding, setIsAdding] = useState(false);
  const [kind, setKind] = useState<PaymentMethodKind>("BANK_ACCOUNT");
  const [label, setLabel] = useState("");
  const [institution, setInstitution] = useState("");
  const [accountLast4, setAccountLast4] = useState("");
  const [currency, setCurrency] =
    useState<PaymentMethodCurrency>("IDR");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  function resetForm() {
    setKind("BANK_ACCOUNT");
    setLabel("");
    setInstitution("");
    setAccountLast4("");
    setCurrency("IDR");
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    createMethod.mutate(
      {
        kind,
        label: label.trim(),
        institution: institution.trim(),
        accountLast4,
        currency,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Payment method saved.",
          });
          resetForm();
          setIsAdding(false);
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to save this payment method.",
            ),
          });
        },
      },
    );
  }

  async function handleRemove(methodId: string, methodLabel: string) {
    setFeedback(null);

    const approved = await confirm({
      title: "Remove payment method?",
      description: `“${methodLabel}” will be removed from your saved destinations. Existing transfers are not affected.`,
      confirmLabel: "Remove method",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    removeMethod.mutate(methodId, {
      onSuccess: () => {
        toast("Payment method removed.", "success");
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to remove this payment method.",
          ),
        });
      },
    });
  }

  function handleFavorite(methodId: string, favorite: boolean) {
    setFeedback(null);

    setFavorite.mutate(
      { methodId, favorite },
      {
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to update this favorite.",
            ),
          });
        },
      },
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL TOOLS</p>
          <h1 className="sp-page-title">Payment Methods</h1>
          <p className="sp-page-description">
            Save destination references for your external bank accounts and
            cards.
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
            Refresh
          </button>

          <button
            type="button"
            className="sp-button sp-button--primary"
            onClick={() => {
              setIsAdding((value) => !value);
              setFeedback(null);
            }}
          >
            <Plus size={15} strokeWidth={2.2} />
            Add method
          </button>
        </div>
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        Only the last four digits are stored. SentinelPay has no bank or card
        provider connected, so these references cannot move real money.
      </p>

      {isAdding && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Save a destination</h2>
          </div>

          <form className="pg-form" onSubmit={handleCreate}>
            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="method-kind">
                  Type
                </label>
                <select
                  id="method-kind"
                  className="pg-select"
                  value={kind}
                  onChange={(event) =>
                    setKind(event.target.value as PaymentMethodKind)
                  }
                >
                  <option value="BANK_ACCOUNT">Bank account</option>
                  <option value="CARD">Card</option>
                </select>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="method-currency">
                  Currency
                </label>
                <select
                  id="method-currency"
                  className="pg-select"
                  value={currency}
                  onChange={(event) =>
                    setCurrency(
                      event.target.value as PaymentMethodCurrency,
                    )
                  }
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="method-label">
                Label
              </label>
              <input
                id="method-label"
                className="pg-input"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Salary account"
                maxLength={50}
                required
                minLength={2}
              />
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="method-institution">
                Bank or card issuer
              </label>
              <input
                id="method-institution"
                className="pg-input"
                value={institution}
                onChange={(event) => setInstitution(event.target.value)}
                placeholder="Bank Mandiri"
                maxLength={100}
                required
                minLength={2}
              />
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="method-last4">
                Last four digits
              </label>
              <input
                id="method-last4"
                className="pg-input"
                value={accountLast4}
                onChange={(event) =>
                  setAccountLast4(
                    event.target.value.replace(/\D/g, "").slice(0, 4),
                  )
                }
                placeholder="1234"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                required
              />
              <span className="pg-helper">
                Never enter a full account or card number.
              </span>
            </div>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={createMethod.isPending}
              >
                {createMethod.isPending ? "Saving…" : "Save method"}
              </button>
              <button
                type="button"
                className="sp-button"
                onClick={() => {
                  setIsAdding(false);
                  resetForm();
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading payment methods…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load payment methods</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && methods.length === 0 && (
        <div className="pg-empty">
          <CreditCard size={22} strokeWidth={1.7} />
          <strong>No saved payment methods</strong>
          <span>
            Add a bank account or card reference to keep your payout
            destinations organised.
          </span>
        </div>
      )}

      {methods.length > 0 && (
        <div className="pg-grid-2">
          {methods.map((method) => {
            const Icon = method.kind === "CARD" ? CreditCard : Landmark;

            return (
              <section key={method.id} className="pg-panel">
                <div className="pg-panel-head">
                  <div>
                    <h2 className="pg-panel-title">
                      <Icon size={15} strokeWidth={1.9} /> {method.label}
                      {method.isFavorite && (
                        <span className="pg-badge">Favorite</span>
                      )}
                    </h2>
                    <p className="pg-panel-hint">
                      {method.institution} · •••• {method.accountLast4}
                    </p>
                  </div>

                  <div className="pg-header-actions">
                    <button
                      type="button"
                      className="sp-button sp-button--secondary"
                      onClick={() =>
                        handleFavorite(method.id, !method.isFavorite)
                      }
                      disabled={setFavorite.isPending}
                      aria-label={
                        method.isFavorite
                          ? `Remove ${method.label} from favorites`
                          : `Mark ${method.label} as favorite`
                      }
                      aria-pressed={method.isFavorite}
                    >
                      <Star
                        size={14}
                        strokeWidth={2}
                        fill={method.isFavorite ? "currentColor" : "none"}
                      />
                      {method.isFavorite ? "Unfavorite" : "Favorite"}
                    </button>

                    <button
                      type="button"
                      className="sp-button sp-button--secondary"
                      onClick={() => void handleRemove(method.id, method.label)}
                      disabled={removeMethod.isPending}
                      aria-label={`Remove ${method.label}`}
                    >
                      <Trash2 size={14} strokeWidth={2} />
                      Remove
                    </button>
                  </div>
                </div>

                <dl className="pg-detail-list">
                  <div className="pg-detail-row">
                    <dt>Type</dt>
                    <dd>
                      {method.kind === "CARD" ? "Card" : "Bank account"}
                    </dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Currency</dt>
                    <dd>{method.currency}</dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Saved</dt>
                    <dd>
                      {createdFormatter.format(new Date(method.createdAt))}
                    </dd>
                  </div>
                </dl>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

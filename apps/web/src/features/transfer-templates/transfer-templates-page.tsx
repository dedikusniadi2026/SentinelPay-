import { useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  BookmarkPlus,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Link } from "react-router";

import { useConfirm } from "../../components/ui/confirm-dialog";
import { useWallets } from "../wallets/use-wallets";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import {
  useCreateTransferTemplate,
  useDeleteTransferTemplate,
  useTransferTemplates,
} from "./transfer-templates-api";
import "../shared/pages.css";

export function TransferTemplatesPage() {
  const { templates, isLoading, isError, refetch } =
    useTransferTemplates();
  const { wallets } = useWallets();
  const createTemplate = useCreateTransferTemplate();
  const deleteTemplate = useDeleteTransferTemplate();
  const confirm = useConfirm();

  const activeWallets = wallets.filter(
    (wallet) => wallet.status === "ACTIVE",
  );

  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState("");
  const [fromWalletId, setFromWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const source =
    activeWallets.find((wallet) => wallet.id === fromWalletId) ??
    activeWallets[0];
  const destinations = activeWallets.filter(
    (wallet) =>
      wallet.id !== source?.id && wallet.currency === source?.currency,
  );

  function resetForm() {
    setName("");
    setFromWalletId("");
    setToWalletId("");
    setAmount("");
    setDescription("");
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const destination =
      destinations.find((wallet) => wallet.id === toWalletId) ??
      destinations[0];

    if (!source || !destination) {
      setFeedback({
        tone: "error",
        message:
          "You need two active wallets with the same currency to save a template.",
      });
      return;
    }

    createTemplate.mutate(
      {
        name: name.trim(),
        fromWalletId: source.id,
        toWalletId: destination.id,
        amount: amount.trim() || undefined,
        description: description.trim() || undefined,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Transfer template saved.",
          });
          resetForm();
          setIsAdding(false);
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to save this template.",
            ),
          });
        },
      },
    );
  }

  async function handleDelete(templateId: string, templateName: string) {
    const approved = await confirm({
      title: "Delete transfer template?",
      description: `“${templateName}” will be permanently removed. Transfers already sent are not affected.`,
      confirmLabel: "Delete template",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    deleteTemplate.mutate(templateId, {
      onSuccess: () => {
        setFeedback({
          tone: "success",
          message: "Template deleted.",
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to delete this template.",
          ),
        });
      },
    });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL TOOLS</p>
          <h1 className="sp-page-title">Transfer Templates</h1>
          <p className="sp-page-description">
            Save recurring transfer details and start a transfer in one click.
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
            <BookmarkPlus size={15} strokeWidth={2.2} />
            New template
          </button>
        </div>
      </section>

      {isAdding && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Save a template</h2>
          </div>

          <form className="pg-form" onSubmit={handleCreate}>
            <div className="pg-field">
              <label className="pg-label" htmlFor="template-name">
                Template name
              </label>
              <input
                id="template-name"
                className="pg-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={60}
                required
                placeholder="Monthly savings"
              />
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="template-from">
                  From wallet
                </label>
                <select
                  id="template-from"
                  className="pg-select"
                  value={source?.id ?? ""}
                  onChange={(event) => {
                    setFromWalletId(event.target.value);
                    setToWalletId("");
                  }}
                >
                  {activeWallets.map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.name} ({wallet.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="template-to">
                  To wallet
                </label>
                <select
                  id="template-to"
                  className="pg-select"
                  value={toWalletId || destinations[0]?.id || ""}
                  onChange={(event) => setToWalletId(event.target.value)}
                >
                  {destinations.map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.name} ({wallet.currency})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="template-amount">
                  Preset amount (optional)
                </label>
                <input
                  id="template-amount"
                  className="pg-input"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  pattern="^\d+(\.\d{1,2})?$"
                  placeholder="100000.00"
                />
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="template-description">
                  Description (optional)
                </label>
                <input
                  id="template-description"
                  className="pg-input"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={200}
                />
              </div>
            </div>

            {feedback && (
              <p
                className={`pg-feedback pg-feedback--${feedback.tone}`}
                role={feedback.tone === "error" ? "alert" : "status"}
              >
                {feedback.message}
              </p>
            )}

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={createTemplate.isPending || !source}
              >
                {createTemplate.isPending ? "Saving…" : "Save template"}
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

      {feedback && !isAdding && (
        <p
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading templates…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load transfer templates</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && templates.length === 0 && (
        <section className="pg-panel">
          <div className="pg-empty">
            <ArrowLeftRight size={22} strokeWidth={1.7} />
            <strong>No transfer templates yet</strong>
            <span>
              Save a template to prefill wallet, amount and description.
            </span>
          </div>
        </section>
      )}

      {templates.map((template) => (
        <section key={template.id} className="pg-panel">
          <div className="pg-panel-head">
            <div>
              <h2 className="pg-panel-title">{template.name}</h2>
              <p className="pg-panel-hint">
                {template.fromWalletName} → {template.toWalletName}
              </p>
            </div>

            <div className="pg-header-actions">
              <Link
                to={`/transfers?from=${template.fromWalletId}&to=${template.toWalletId}${
                  template.amount ? `&amount=${template.amount}` : ""
                }`}
                className="sp-button sp-button--primary"
              >
                <Play size={14} strokeWidth={2} />
                Use
              </Link>

              <button
                type="button"
                className="sp-button sp-button--secondary"
                onClick={() => handleDelete(template.id, template.name)}
                disabled={deleteTemplate.isPending}
                aria-label={`Delete ${template.name}`}
              >
                <Trash2 size={14} strokeWidth={2} />
                Delete
              </button>
            </div>
          </div>

          <dl className="pg-detail-list">
            <div className="pg-detail-row">
              <dt>Currency</dt>
              <dd>{template.currency}</dd>
            </div>
            <div className="pg-detail-row">
              <dt>Preset amount</dt>
              <dd>
                {template.amount
                  ? formatMoney(template.amount, template.currency)
                  : "Set at transfer time"}
              </dd>
            </div>
            {template.description && (
              <div className="pg-detail-row">
                <dt>Description</dt>
                <dd>{template.description}</dd>
              </div>
            )}
          </dl>
        </section>
      ))}
    </>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  Scale,
  Upload,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import { ExceptionResolution } from "./admin-settlements-page";
import {
  useReconcileSettlement,
  useSettlementDetail,
  type ProviderSettlementRecordInput,
} from "./admin-settlements-api";

const SAMPLE = `[
  {
    "internalReference": "TRX-...",
    "providerReference": "PROVIDER-...",
    "amount": "150000.00"
  }
]`;

function parseProviderRecords(raw: string): ProviderSettlementRecordInput[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The provider extract must be valid JSON.");
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("The provider extract must be a non-empty JSON array.");
  }

  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`Record ${index + 1} is not an object.`);
    }

    const value = entry as Record<string, unknown>;
    const providerReference = value.providerReference;
    const amount = value.amount;

    if (typeof providerReference !== "string" || !providerReference.trim()) {
      throw new Error(`Record ${index + 1} needs a providerReference.`);
    }

    if (typeof amount !== "string" || !/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/.test(amount)) {
      throw new Error(
        `Record ${index + 1} needs a decimal amount string such as "150000.00".`,
      );
    }

    return {
      providerReference: providerReference.trim(),
      internalReference:
        typeof value.internalReference === "string"
          ? value.internalReference.trim()
          : undefined,
      amount,
      feeAmount:
        typeof value.feeAmount === "string" ? value.feeAmount : undefined,
      currency:
        value.currency === "IDR" || value.currency === "USD"
          ? value.currency
          : undefined,
    };
  });
}

export function AdminSettlementDetailPage() {
  const { settlementId } = useParams<{ settlementId: string }>();
  const detail = useSettlementDetail(settlementId);
  const { user } = useAuth();
  const canReconcile = can(user, "settlements:reconcile");
  const reconcile = useReconcileSettlement();
  const [raw, setRaw] = useState("");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  if (detail.isPending) {
    return (
      <div className="pg-empty">
        <RefreshCw size={20} className="sp-loading-icon" />
        <span>Loading settlement batch…</span>
      </div>
    );
  }

  if (detail.isError || !detail.data) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>Unable to load this settlement batch</strong>
        <button
          type="button"
          className="sp-button"
          onClick={() => void detail.refetch()}
        >
          Try again
        </button>
        <Link to="/admin/settlements" className="sp-text-link">
          Back to settlements
        </Link>
      </div>
    );
  }

  const { settlement, items, reconciliation, exceptions } = detail.data;
  const alreadyReconciled = reconciliation.length > 0;

  function handleReconcile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    let providerRecords: ProviderSettlementRecordInput[];

    try {
      providerRecords = parseProviderRecords(raw);
    } catch (error) {
      setFeedback({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to parse the provider extract.",
      });
      return;
    }

    if (!settlementId) return;

    reconcile.mutate(
      { settlementId, providerRecords },
      {
        onSuccess: (updated) => {
          setRaw("");
          setFeedback({
            tone: "success",
            message: `Reconciled ${updated.reconciliation.length} records · ${updated.settlement.matchedCount} matched · ${updated.settlement.exceptionCount} exceptions.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to reconcile this batch.",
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
          <Link to="/admin/settlements" className="sp-text-link">
            <ArrowLeft size={13} strokeWidth={2} /> Settlement & reconciliation
          </Link>
          <p className="sp-eyebrow">SETTLEMENT BATCH</p>
          <h1 className="sp-page-title">{settlement.reference}</h1>
          <p className="sp-page-description">
            {settlement.providerName ?? "No provider"} ·{" "}
            {settlement.periodStart} → {settlement.periodEnd}
          </p>
        </div>

        <button
          type="button"
          className="sp-button"
          onClick={() => void detail.refetch()}
          disabled={detail.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={detail.isFetching ? "sp-loading-icon" : undefined}
          />
          Refresh
        </button>
      </section>

      <div className="pg-feedback pg-feedback--info">
        <Scale size={16} strokeWidth={2} />
        <span>
          Environment <strong>{settlement.environment}</strong>. Provider
          records are operator-supplied; the platform does not fabricate
          reconciliation results.
        </span>
      </div>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Batch summary</h2>
          <span
            className={`pg-badge pg-badge--${
              settlement.status === "SETTLED" ? "positive" : "neutral"
            }`}
          >
            {settlement.status}
          </span>
        </div>

        <dl className="pg-detail-list">
          <div className="pg-detail-row">
            <dt>Total amount</dt>
            <dd>
              {formatMoney(settlement.totalAmount, settlement.currency)}
            </dd>
          </div>
          <div className="pg-detail-row">
            <dt>Fees</dt>
            <dd>{formatMoney(settlement.feeTotal, settlement.currency)}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Items</dt>
            <dd>{settlement.itemCount}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Matched</dt>
            <dd>{settlement.matchedCount}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Exceptions</dt>
            <dd>{settlement.exceptionCount}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Provider reference</dt>
            <dd className="pg-detail-mono">
              {settlement.providerReference ?? "—"}
            </dd>
          </div>
          <div className="pg-detail-row">
            <dt>Created</dt>
            <dd>{formatAdminDate(settlement.createdAt)}</dd>
          </div>
          <div className="pg-detail-row">
            <dt>Settled</dt>
            <dd>{formatAdminDate(settlement.settledAt)}</dd>
          </div>
        </dl>
      </section>

      {canReconcile && !alreadyReconciled && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <div>
              <h2 className="pg-panel-title">Reconcile batch</h2>
              <p className="pg-panel-hint">
                Paste the provider extract as a JSON array. Amounts must be
                decimal strings. A batch can be reconciled once; further
                differences are handled through exceptions.
              </p>
            </div>
            <Upload size={16} strokeWidth={1.8} />
          </div>

          <form className="pg-form" onSubmit={handleReconcile}>
            <div className="pg-field">
              <label className="pg-label" htmlFor="provider-records">
                Provider records
              </label>
              <textarea
                id="provider-records"
                className="pg-textarea"
                rows={8}
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                placeholder={SAMPLE}
                required
              />
              <span className="pg-helper">
                Required per record: providerReference and amount. Optional:
                internalReference, feeAmount, currency.
              </span>
            </div>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={reconcile.isPending || !raw.trim()}
              >
                {reconcile.isPending ? "Reconciling…" : "Run reconciliation"}
              </button>
            </div>
          </form>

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
              {feedback.message}
            </div>
          )}
        </section>
      )}

      {alreadyReconciled && (
        <p className="pg-feedback pg-feedback--info">
          <CheckCircle2 size={16} strokeWidth={2} />
          This batch has already been reconciled. Open exceptions can still be
          resolved below.
        </p>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Settlement items</h2>
          <span className="pg-note">{items.length} shown</span>
        </div>

        {items.length === 0 ? (
          <div className="pg-empty pg-empty--compact">
            <Scale size={18} strokeWidth={1.8} />
            <span>No settlement items recorded.</span>
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Internal reference</th>
                  <th>Provider reference</th>
                  <th>Amount</th>
                  <th>Fee</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="pg-table-mono">
                      {item.internalReference ?? "—"}
                    </td>
                    <td className="pg-table-mono">
                      {item.providerReference ?? "—"}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(item.amount, item.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(item.feeAmount, item.currency)}
                    </td>
                    <td>{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Reconciliation records</h2>
        </div>

        {reconciliation.length === 0 ? (
          <div className="pg-empty pg-empty--compact">
            <Scale size={18} strokeWidth={1.8} />
            <span>This batch has not been reconciled yet.</span>
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Internal reference</th>
                  <th>Provider reference</th>
                  <th>Internal amount</th>
                  <th>Provider amount</th>
                  <th>Difference</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.map((record) => (
                  <tr key={record.id}>
                    <td className="pg-table-mono">
                      {record.internalReference ?? "—"}
                    </td>
                    <td className="pg-table-mono">
                      {record.providerReference ?? "—"}
                    </td>
                    <td className="pg-table-amount">
                      {record.internalAmount
                        ? formatMoney(record.internalAmount, record.currency)
                        : "—"}
                    </td>
                    <td className="pg-table-amount">
                      {record.providerAmount
                        ? formatMoney(record.providerAmount, record.currency)
                        : "—"}
                    </td>
                    <td className="pg-table-amount">
                      {record.difference
                        ? formatMoney(record.difference, record.currency)
                        : "—"}
                    </td>
                    <td>{record.status.replaceAll("_", " ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Exceptions</h2>
        </div>

        {exceptions.length === 0 ? (
          <div className="pg-empty pg-empty--compact">
            <CheckCircle2 size={18} strokeWidth={1.9} />
            <span>No exceptions recorded for this batch.</span>
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>References</th>
                  <th>Difference</th>
                  <th>Opened</th>
                  <th>Resolution</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((exception) => (
                  <tr key={exception.id}>
                    <td>{exception.severity}</td>
                    <td>{exception.status}</td>
                    <td>
                      <span className="pg-table-mono">
                        {exception.internalReference ?? "no internal"}
                      </span>
                      <span className="pg-table-sub">
                        {exception.providerReference ?? "no provider"}
                      </span>
                    </td>
                    <td className="pg-table-amount">
                      {exception.difference
                        ? formatMoney(exception.difference, settlement.currency)
                        : "—"}
                    </td>
                    <td className="pg-table-date">
                      {formatAdminDate(exception.createdAt)}
                    </td>
                    <td>
                      {exception.status === "OPEN" ? (
                        <ExceptionResolution exceptionId={exception.id} />
                      ) : (
                        <span className="pg-table-sub">
                          {exception.resolvedAt
                            ? formatAdminDate(exception.resolvedAt)
                            : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

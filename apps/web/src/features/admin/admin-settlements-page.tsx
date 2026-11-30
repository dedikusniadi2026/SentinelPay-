import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  RefreshCw,
  Scale,
  Search,
  X,
} from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { formatMoney } from "../../lib/money";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import {
  newIdempotencyKey,
  useCreateSettlementBatch,
  useReconciliationExceptions,
  useReconciliationRecords,
  useReconciliationReports,
  useResolveException,
  useSettlementSummary,
  useSettlements,
  type ExceptionQuery,
  type ReconciliationQuery,
  type SettlementQuery,
  type SettlementStatus,
} from "./admin-settlements-api";

type TabKey = "batches" | "reconciliation" | "exceptions" | "reports";

const TABS: { key: TabKey; label: string }[] = [
  { key: "batches", label: "Settlement batches" },
  { key: "reconciliation", label: "Reconciliation" },
  { key: "exceptions", label: "Exceptions" },
  { key: "reports", label: "Reports" },
];

const STATUS_TONE: Record<string, string> = {
  PENDING: "neutral",
  PROCESSING: "neutral",
  SETTLED: "positive",
  FAILED: "negative",
  CANCELLED: "negative",
  MATCHED: "positive",
  AMOUNT_MISMATCH: "negative",
  MISSING_INTERNAL: "negative",
  MISSING_PROVIDER: "negative",
  RESOLVED: "positive",
  OPEN: "negative",
  WAIVED: "neutral",
};

function Badge({ value }: { value: string }) {
  return (
    <span className={`pg-badge pg-badge--${STATUS_TONE[value] ?? "neutral"}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}

function State({
  isLoading,
  isError,
  label,
  isEmpty,
  emptyLabel,
  onRetry,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  label: string;
  isEmpty?: boolean;
  emptyLabel?: string;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  if (isLoading) {
    return (
      <div className="pg-empty">
        <RefreshCw size={20} className="sp-loading-icon" />
        <span>Loading {label}…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>Unable to load {label}</strong>
        <button type="button" className="sp-button" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="pg-empty">
        <Scale size={22} strokeWidth={1.7} />
        <strong>{emptyLabel ?? `No ${label}`}</strong>
      </div>
    );
  }

  return <>{children}</>;
}

function Pager({
  page,
  totalPages,
  total,
  label,
  isFetching,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  label: string;
  isFetching: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <div
      className="pg-header-actions"
      role="navigation"
      aria-label={`${label} pagination`}
    >
      <button
        type="button"
        className="sp-button"
        onClick={() => onPage(Math.max(1, page - 1))}
        disabled={page <= 1 || isFetching}
      >
        <ChevronLeft size={15} strokeWidth={2} />
        Previous
      </button>
      <span className="pg-note">
        Page {page} of {totalPages} · {total} {label}
      </span>
      <button
        type="button"
        className="sp-button"
        onClick={() => onPage(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages || isFetching}
      >
        Next
        <ChevronRight size={15} strokeWidth={2} />
      </button>
    </div>
  );
}

function todayIso(offsetDays = 0): string {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + offsetDays);

  return value.toISOString().slice(0, 10);
}

function CreateBatchPanel() {
  const { user } = useAuth();
  const canReconcile = can(user, "settlements:reconcile");
  const create = useCreateSettlementBatch();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(() => todayIso(-7));
  const [to, setTo] = useState(() => todayIso());
  const [currency, setCurrency] = useState<"IDR" | "USD">("IDR");
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: React.ReactNode } | null
  >(null);

  if (!canReconcile) {
    return (
      <p className="pg-note">
        Your role can view settlement batches but not create them.
      </p>
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    create.mutate(
      { from, to, currency, idempotencyKey },
      {
        onSuccess: (detail) => {
          setIdempotencyKey(newIdempotencyKey());
          setFeedback({
            tone: "success",
            message: (
              <>
                Batch <strong>{detail.settlement.reference}</strong> created
                with {detail.settlement.itemCount} ledger movements.{" "}
                <Link
                  to={`/admin/settlements/${detail.settlement.id}`}
                  className="sp-text-link"
                >
                  Open batch
                </Link>
              </>
            ),
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to create the settlement batch.",
            ),
          });
        },
      },
    );
  }

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">Create settlement batch</h2>
          <p className="pg-panel-hint">
            The batch is built from completed ledger transactions that are not
            yet settled. Repeated submissions with the same idempotency key
            return the original batch.
          </p>
        </div>
        <button
          type="button"
          className="sp-button"
          onClick={() => setOpen((current) => !current)}
        >
          {open ? <X size={14} strokeWidth={2} /> : <Plus size={14} strokeWidth={2} />}
          {open ? "Close" : "New batch"}
        </button>
      </div>

      {open && (
        <form className="pg-form pg-form--inline" onSubmit={handleSubmit}>
          <div className="pg-field">
            <label className="pg-label" htmlFor="settlement-from">
              Period start
            </label>
            <input
              id="settlement-from"
              type="date"
              className="pg-input"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
              required
            />
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="settlement-to">
              Period end (inclusive)
            </label>
            <input
              id="settlement-to"
              type="date"
              className="pg-input"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
              required
            />
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="settlement-currency">
              Currency
            </label>
            <select
              id="settlement-currency"
              className="pg-select"
              value={currency}
              onChange={(event) =>
                setCurrency(event.target.value as "IDR" | "USD")
              }
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
            </select>
          </div>

          <div className="pg-panel-actions">
            <button
              type="submit"
              className="sp-button sp-button--primary"
              disabled={create.isPending}
            >
              {create.isPending ? "Creating…" : "Create batch"}
            </button>
          </div>
        </form>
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
    </section>
  );
}

function BatchesTab() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SettlementStatus | "">("");
  const [currency, setCurrency] = useState<"IDR" | "USD" | "">("");
  const [page, setPage] = useState(1);

  const params: SettlementQuery = {
    q: search || undefined,
    status: status || undefined,
    currency: currency || undefined,
    page,
    pageSize: 25,
  };
  const settlements = useSettlements(params);

  return (
    <>
      <CreateBatchPanel />

      <section className="pg-panel">
        <div className="pg-toolbar">
          <label className="pg-search">
            <Search size={15} strokeWidth={2} />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearch(event.target.value.trim());
                setPage(1);
              }}
              placeholder="Search batch or provider reference"
              aria-label="Search settlement batches"
            />
          </label>

          <label className="pg-filter">
            <span className="pg-label">Status</span>
            <select
              className="pg-select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as SettlementStatus | "");
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="PROCESSING">Processing</option>
              <option value="SETTLED">Settled</option>
              <option value="FAILED">Failed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </label>

          <label className="pg-filter">
            <span className="pg-label">Currency</span>
            <select
              className="pg-select"
              value={currency}
              onChange={(event) => {
                setCurrency(event.target.value as "IDR" | "USD" | "");
                setPage(1);
              }}
            >
              <option value="">All currencies</option>
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
            </select>
          </label>

          <button
            type="button"
            className="sp-button"
            onClick={() => void settlements.refetch()}
            disabled={settlements.isFetching}
          >
            <RefreshCw
              size={15}
              strokeWidth={2}
              className={settlements.isFetching ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>

        <State
          isLoading={settlements.isLoading}
          isError={settlements.isError}
          label="settlement batches"
          isEmpty={settlements.items.length === 0}
          emptyLabel="No settlement batches match these filters"
          onRetry={() => void settlements.refetch()}
        >
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Period</th>
                  <th>Currency</th>
                  <th>Total</th>
                  <th>Items</th>
                  <th>Matched</th>
                  <th>Exceptions</th>
                  <th>Status</th>
                  <th>Environment</th>
                  <th>
                    <span className="pg-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {settlements.items.map((batch) => (
                  <tr key={batch.id}>
                    <td>
                      <strong className="pg-table-mono">{batch.reference}</strong>
                      <span className="pg-table-sub">
                        {batch.providerName ?? "No provider"}
                      </span>
                    </td>
                    <td className="pg-table-date">
                      {batch.periodStart} → {batch.periodEnd}
                    </td>
                    <td>{batch.currency}</td>
                    <td className="pg-table-amount">
                      {formatMoney(batch.totalAmount, batch.currency)}
                    </td>
                    <td>{batch.itemCount}</td>
                    <td>{batch.matchedCount}</td>
                    <td>{batch.exceptionCount}</td>
                    <td>
                      <Badge value={batch.status} />
                    </td>
                    <td>
                      <Badge value={batch.environment} />
                    </td>
                    <td className="pg-table-action">
                      <Link
                        to={`/admin/settlements/${batch.id}`}
                        className="sp-text-link"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pager
            page={settlements.page}
            totalPages={settlements.totalPages}
            total={settlements.total}
            label="batches"
            isFetching={settlements.isFetching}
            onPage={setPage}
          />
        </State>
      </section>
    </>
  );
}

function ReconciliationTab() {
  const [status, setStatus] = useState<ReconciliationQuery["status"] | "">("");
  const [page, setPage] = useState(1);
  const records = useReconciliationRecords({
    status: status || undefined,
    page,
    pageSize: 25,
  });

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">Reconciliation records</h2>
          <p className="pg-panel-hint">
            Each record compares one internal settlement item with the provider
            extract supplied by an operator.
          </p>
        </div>
        <label className="pg-filter">
          <span className="pg-label">Status</span>
          <select
            className="pg-select"
            value={status}
            onChange={(event) => {
              setStatus(
                event.target.value as ReconciliationQuery["status"] | "",
              );
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="MATCHED">Matched</option>
            <option value="AMOUNT_MISMATCH">Amount mismatch</option>
            <option value="MISSING_INTERNAL">Missing internal</option>
            <option value="MISSING_PROVIDER">Missing provider</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </label>
      </div>

      <State
        isLoading={records.isLoading}
        isError={records.isError}
        label="reconciliation records"
        isEmpty={records.items.length === 0}
        emptyLabel="No reconciliation records yet"
        onRetry={() => void records.refetch()}
      >
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>Batch</th>
                <th>Internal reference</th>
                <th>Provider reference</th>
                <th>Internal amount</th>
                <th>Provider amount</th>
                <th>Difference</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {records.items.map((record) => (
                <tr key={record.id}>
                  <td className="pg-table-mono">
                    {record.settlementReference}
                  </td>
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
                  <td>
                    <Badge value={record.status} />
                  </td>
                  <td className="pg-table-date">
                    {formatAdminDate(record.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pager
          page={records.page}
          totalPages={records.totalPages}
          total={records.total}
          label="records"
          isFetching={records.isFetching}
          onPage={setPage}
        />
      </State>
    </section>
  );
}

export function ExceptionResolution({ exceptionId }: { exceptionId: string }) {
  const { user } = useAuth();
  const canResolve = can(user, "settlements:reconcile");
  const resolve = useResolveException();
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"RESOLVED" | "WAIVED">("RESOLVED");
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!canResolve) {
    return <span className="pg-note">Read-only</span>;
  }

  return (
    <div className="pg-stack">
      <select
        className="pg-select"
        value={status}
        onChange={(event) =>
          setStatus(event.target.value as "RESOLVED" | "WAIVED")
        }
        aria-label="Exception resolution"
      >
        <option value="RESOLVED">Resolved</option>
        <option value="WAIVED">Waived</option>
      </select>
      <input
        className="pg-input"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Auditable note (min 10 characters)"
        aria-label="Resolution note"
      />
      <button
        type="button"
        className="sp-button sp-button--primary"
        disabled={resolve.isPending || note.trim().length < 10}
        onClick={() => {
          setFeedback(null);
          resolve.mutate(
            { exceptionId, status, note: note.trim() },
            {
              onSuccess: () => {
                setFeedback("Resolved.");
                setNote("");
              },
              onError: (error) => {
                setFeedback(
                  getApiErrorMessage(error, "Unable to resolve this exception."),
                );
              },
            },
          );
        }}
      >
        Save
      </button>
      {feedback && <span className="pg-note">{feedback}</span>}
    </div>
  );
}

function ExceptionsTab() {
  const [params, setParams] = useState<ExceptionQuery>({
    status: "OPEN",
    page: 1,
    pageSize: 25,
  });
  const exceptions = useReconciliationExceptions(params);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">Reconciliation exceptions</h2>
          <p className="pg-panel-hint">
            Exceptions remain open until an authorised operator resolves or
            waives them with a note. Resolution is recorded in the audit log.
          </p>
        </div>
        <div className="pg-toolbar">
          <label className="pg-filter">
            <span className="pg-label">Status</span>
            <select
              className="pg-select"
              value={params.status}
              onChange={(event) => {
                setParams((current) => ({
                  ...current,
                  status: event.target.value as ExceptionQuery["status"],
                  page: 1,
                }));
              }}
            >
              <option value="">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="RESOLVED">Resolved</option>
              <option value="WAIVED">Waived</option>
            </select>
          </label>
          <label className="pg-filter">
            <span className="pg-label">Severity</span>
            <select
              className="pg-select"
              value={params.severity ?? ""}
              onChange={(event) => {
                setParams((current) => ({
                  ...current,
                  severity: (event.target.value ||
                    undefined) as ExceptionQuery["severity"],
                  page: 1,
                }));
              }}
            >
              <option value="">All severities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </label>
        </div>
      </div>

      <State
        isLoading={exceptions.isLoading}
        isError={exceptions.isError}
        label="reconciliation exceptions"
        isEmpty={exceptions.items.length === 0}
        emptyLabel="No reconciliation exceptions"
        onRetry={() => void exceptions.refetch()}
      >
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>Batch</th>
                <th>References</th>
                <th>Amount</th>
                <th>Difference</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Opened</th>
                <th>Resolution</th>
              </tr>
            </thead>
            <tbody>
              {exceptions.items.map((exception) => (
                <tr key={exception.id}>
                  <td className="pg-table-mono">
                    {exception.settlementReference}
                  </td>
                  <td>
                    <span className="pg-table-mono">
                      {exception.internalReference ?? "no internal"}
                    </span>
                    <span className="pg-table-sub">
                      {exception.providerReference ?? "no provider"}
                    </span>
                  </td>
                  <td className="pg-table-amount">
                    {exception.internalAmount
                      ? formatMoney(
                          exception.internalAmount,
                          exception.currency,
                        )
                      : exception.providerAmount
                        ? formatMoney(
                            exception.providerAmount,
                            exception.currency,
                          )
                        : "—"}
                  </td>
                  <td className="pg-table-amount">
                    {exception.difference
                      ? formatMoney(exception.difference, exception.currency)
                      : "—"}
                  </td>
                  <td>
                    <Badge value={exception.severity} />
                  </td>
                  <td>
                    <Badge value={exception.status} />
                  </td>
                  <td className="pg-table-date">
                    {formatAdminDate(exception.createdAt)}
                  </td>
                  <td>
                    {exception.status === "OPEN" ? (
                      <ExceptionResolution exceptionId={exception.id} />
                    ) : (
                      <span className="pg-table-sub">
                        {exception.resolvedByEmail ?? "—"} ·{" "}
                        {formatAdminDate(exception.resolvedAt)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pager
          page={exceptions.page}
          totalPages={exceptions.totalPages}
          total={exceptions.total}
          label="exceptions"
          isFetching={exceptions.isFetching}
          onPage={(page) => setParams((current) => ({ ...current, page }))}
        />
      </State>
    </section>
  );
}

function ReportsTab() {
  const reports = useReconciliationReports();

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <div>
          <h2 className="pg-panel-title">Reconciliation status</h2>
          <p className="pg-panel-hint">
            Recent batches with their reconciliation coverage and open
            exceptions.
          </p>
        </div>
        <button
          type="button"
          className="sp-button"
          onClick={() => void reports.refetch()}
          disabled={reports.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={reports.isFetching ? "sp-loading-icon" : undefined}
          />
          Refresh
        </button>
      </div>

      <State
        isLoading={reports.isPending}
        isError={reports.isError}
        label="reconciliation reports"
        isEmpty={(reports.data?.batches.length ?? 0) === 0}
        emptyLabel="No settlement batches to report"
        onRetry={() => void reports.refetch()}
      >
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>Batch</th>
                <th>Period</th>
                <th>Status</th>
                <th>Items</th>
                <th>Reconciled</th>
                <th>Matched</th>
                <th>Open exceptions</th>
                <th>Settled</th>
              </tr>
            </thead>
            <tbody>
              {reports.data?.batches.map((batch) => (
                <tr key={batch.id}>
                  <td className="pg-table-mono">{batch.reference}</td>
                  <td className="pg-table-date">
                    {batch.periodStart} → {batch.periodEnd}
                  </td>
                  <td>
                    <Badge value={batch.status} />
                  </td>
                  <td>{batch.itemCount}</td>
                  <td>{batch.reconciledCount}</td>
                  <td>{batch.matchedCount}</td>
                  <td>{batch.openExceptions}</td>
                  <td className="pg-table-date">
                    {formatAdminDate(batch.settledAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </State>
    </section>
  );
}

export function AdminSettlementsPage() {
  const [tab, setTab] = useState<TabKey>("batches");
  const summary = useSettlementSummary();

  const totals = summary.data;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL OPERATIONS</p>
          <h1 className="sp-page-title">Settlement & reconciliation</h1>
          <p className="sp-page-description">
            Batch completed ledger movements, reconcile them against a provider
            extract and resolve exceptions before a batch is marked settled.
          </p>
        </div>

        <button
          type="button"
          className="sp-button"
          onClick={() => void summary.refetch()}
          disabled={summary.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={summary.isFetching ? "sp-loading-icon" : undefined}
          />
          Refresh
        </button>
      </section>

      {totals && (
        <div
          className={`pg-feedback pg-feedback--${
            totals.sandbox ? "info" : "success"
          }`}
        >
          <Scale size={16} strokeWidth={2} />
          <span>
            <strong>{totals.environment}</strong> · {totals.providerName}.{" "}
            {totals.note}
          </span>
        </div>
      )}

      <section className="pg-stat-grid">
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--blue">
            <FileText size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Batches</span>
          <strong className="pg-stat-value">
            {summary.isPending ? "…" : (totals?.total ?? "—")}
          </strong>
        </article>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--amber">
            <RefreshCw size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Pending / processing</span>
          <strong className="pg-stat-value">
            {summary.isPending
              ? "…"
              : `${totals?.pending ?? 0} / ${totals?.processing ?? 0}`}
          </strong>
        </article>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--green">
            <CheckCircle2 size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Settled</span>
          <strong className="pg-stat-value">
            {summary.isPending ? "…" : (totals?.settled ?? "—")}
          </strong>
        </article>
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--red">
            <AlertCircle size={16} strokeWidth={1.9} />
          </span>
          <span className="pg-stat-label">Open exceptions</span>
          <strong className="pg-stat-value">
            {summary.isPending ? "…" : (totals?.openExceptions ?? "—")}
          </strong>
        </article>
      </section>

      {totals && totals.currencies.length > 0 && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Volume by currency</h2>
          </div>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th>Batches</th>
                  <th>Settled</th>
                  <th>Settled volume</th>
                  <th>Pending volume</th>
                </tr>
              </thead>
              <tbody>
                {totals.currencies.map((row) => (
                  <tr key={row.currency}>
                    <td className="pg-table-main">
                      <strong>{row.currency}</strong>
                    </td>
                    <td>{row.total ?? "—"}</td>
                    <td>{row.settled ?? "—"}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.settledVolume, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.pendingVolume, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pg-note">
            Totals are kept per currency; the platform never adds IDR and USD
            amounts together.
          </p>
        </section>
      )}

      <div className="pg-tabs" role="tablist" aria-label="Settlement workspace">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={tab === entry.key}
            className={`pg-tab ${tab === entry.key ? "is-active" : ""}`}
            onClick={() => setTab(entry.key)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "batches" && <BatchesTab />}
      {tab === "reconciliation" && <ReconciliationTab />}
      {tab === "exceptions" && <ExceptionsTab />}
      {tab === "reports" && <ReportsTab />}
    </>
  );
}

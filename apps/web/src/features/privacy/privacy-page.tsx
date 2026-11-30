import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  LockKeyhole,
  RefreshCw,
  ShieldOff,
  Trash2,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  CONSENT_LABELS,
  CONSENT_TYPES,
  CURRENT_DOCUMENT_VERSION,
  downloadDataExport,
  useConsents,
  usePrivacyRequests,
  useRecordConsent,
  useRequestErasure,
  type ConsentType,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
} from "./privacy-api";
import "../shared/pages.css";

const STATUS_TONE: Record<
  PrivacyRequestStatus,
  "positive" | "negative" | "neutral"
> = {
  COMPLETED: "positive",
  REJECTED: "negative",
  CANCELLED: "neutral",
  PENDING: "neutral",
  PROCESSING: "neutral",
};

export function PrivacyPage() {
  const { t, formatDate, formatDateTime } = useI18n();
  const consents = useConsents();
  const recordConsent = useRecordConsent();
  const erasure = useRequestErasure();

  const [statusFilter, setStatusFilter] = useState<
    PrivacyRequestStatus | ""
  >("");
  const [typeFilter, setTypeFilter] = useState<PrivacyRequestType | "">("");
  const [page, setPage] = useState(1);
  const requests = usePrivacyRequests({
    page,
    pageSize: 10,
    status: statusFilter || undefined,
    type: typeFilter || undefined,
  });

  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const stateByType = useMemo(() => {
    const map = new Map<ConsentType, boolean>();
    for (const item of consents.consents) {
      map.set(item.consentType, item.granted);
    }
    return map;
  }, [consents.consents]);

  const pendingErasure = requests.items.some(
    (item) =>
      item.requestType === "ERASURE" &&
      (item.status === "PENDING" || item.status === "PROCESSING"),
  );

  async function handleConsent(consentType: ConsentType, granted: boolean) {
    setError(null);
    setNotice(null);

    try {
      await recordConsent.mutateAsync({
        consentType,
        documentVersion: CURRENT_DOCUMENT_VERSION,
        granted,
      });
      setNotice(
        `${CONSENT_LABELS[consentType]}: ${t(granted ? "Granted" : "Withdrawn")}.`,
      );
    } catch (consentError) {
      setError(
        getApiErrorMessage(
          consentError,
          "Unable to update this consent.",
        ),
      );
    }
  }

  async function handleExport() {
    setError(null);
    setNotice(null);
    setIsExporting(true);

    try {
      await downloadDataExport();
      setNotice(t("Export prepared. Your download should start automatically."));
    } catch (exportError) {
      setError(
        getApiErrorMessage(
          exportError,
          "Unable to generate the data export.",
        ),
      );
    } finally {
      setIsExporting(false);
    }
  }

  async function handleErasure(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    try {
      await erasure.mutateAsync(reason.trim());
      setReason("");
      setConfirmed(false);
      setNotice(t("Erasure request submitted for review."));
      void requests.refetch();
    } catch (erasureError) {
      setError(
        getApiErrorMessage(
          erasureError,
          "Unable to submit the erasure request.",
        ),
      );
    }
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ACCOUNT</p>
          <h1 className="sp-page-title">{t("Privacy & Data")}</h1>
          <p className="sp-page-description">
            {t(
              "This page shows the consent record and privacy requests linked to your account. Every export and erasure action is audited.",
            )}
          </p>
        </div>
        <span className="pg-badge pg-badge--neutral">
          <LockKeyhole size={13} strokeWidth={2} aria-hidden="true" />
          {t("Timezone: {zone}", { zone: "Asia/Jakarta" })}
        </span>
      </section>

      <div aria-live="polite" role="status">
        {notice && (
          <p className="pg-feedback pg-feedback--success">
            <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
            {notice}
          </p>
        )}
      </div>

      {error && (
        <p className="pg-feedback pg-feedback--error" role="alert">
          <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
          {error}
        </p>
      )}

      <section className="pg-panel" aria-labelledby="consent-heading">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title" id="consent-heading">
            {t("Consent center")}
          </h2>
          <span className="pg-panel-hint">
            {t("Consent history entries: {count}", {
              count: consents.historyCount,
            })}
          </span>
        </div>

        <p className="pg-helper">
          {t(
            "Terms of service and privacy policy consents are required to use SentinelPay. Marketing, analytics and data sharing are optional and can be withdrawn at any time; withdrawal is recorded and audited.",
          )}
        </p>

        {consents.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
            <span>{t("Loading…")}</span>
          </div>
        )}

        {!consents.isLoading && consents.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>{t("Unable to load data.")}</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void consents.refetch()}
            >
              {t("Try again")}
            </button>
          </div>
        )}

        {!consents.isLoading && !consents.isError && (
          <div className="pg-table-wrap">
            <table className="pg-table pg-table--stack">
              <caption className="pg-visually-hidden">
                {t("Grant or withdraw consent")}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Consent</th>
                  <th scope="col">{t("Status")}</th>
                  <th scope="col">{t("When")}</th>
                  <th scope="col">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {CONSENT_TYPES.map((consentType) => {
                  const granted = stateByType.get(consentType);
                  const record = consents.consents.find(
                    (item) => item.consentType === consentType,
                  );
                  const required =
                    consentType === "TERMS_OF_SERVICE" ||
                    consentType === "PRIVACY_POLICY";

                  return (
                    <tr key={consentType}>
                      <td>
                        <span className="pg-table-main">
                          {CONSENT_LABELS[consentType]}
                        </span>
                        <span className="pg-table-sub">
                          {required ? "Required" : "Optional"}
                        </span>
                      </td>
                      <td data-label={t("Status")}>
                        <span
                          className={`pg-badge ${
                            granted === undefined
                              ? "pg-badge--neutral"
                              : granted
                                ? "pg-badge--positive"
                                : "pg-badge--negative"
                          }`}
                        >
                          {granted === undefined
                            ? t("Not recorded")
                            : granted
                              ? t("Granted")
                              : t("Withdrawn")}
                        </span>
                      </td>
                      <td className="pg-table-date" data-label={t("When")}>
                        {record ? formatDate(record.createdAt) : "—"}
                      </td>
                      <td data-label={t("Actions")}>
                        {granted === true ? (
                          <button
                            type="button"
                            className="sp-button sp-button--secondary"
                            onClick={() =>
                              void handleConsent(consentType, false)
                            }
                            disabled={recordConsent.isPending}
                          >
                            {t("Withdraw")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="sp-button"
                            onClick={() =>
                              void handleConsent(consentType, true)
                            }
                            disabled={recordConsent.isPending}
                          >
                            {t("Grant")}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="pg-grid-2">
        <section className="pg-panel" aria-labelledby="export-heading">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title" id="export-heading">
              {t("Data export")}
            </h2>
            <Download size={16} strokeWidth={1.9} aria-hidden="true" />
          </div>
          <p className="pg-helper">
            {t(
              "Download a machine-readable copy of your profile, wallets, transactions, notifications and refunds.",
            )}
          </p>
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button sp-button--primary"
              onClick={() => void handleExport()}
              disabled={isExporting}
            >
              {isExporting ? (
                <RefreshCw
                  size={14}
                  className="sp-loading-icon"
                  aria-hidden="true"
                />
              ) : (
                <Download size={14} strokeWidth={2} aria-hidden="true" />
              )}
              {t("Export my data")}
            </button>
          </div>
        </section>

        <section className="pg-panel" aria-labelledby="erasure-heading">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title" id="erasure-heading">
              {t("Data erasure")}
            </h2>
            <ShieldOff size={16} strokeWidth={1.9} aria-hidden="true" />
          </div>
          <p className="pg-helper">
            {t(
              "Financial and ledger records are retained for accounting and regulatory periods and are never deleted by this request. Identity and contact data that can be removed will be anonymised after review.",
            )}
          </p>

          {pendingErasure ? (
            <p className="pg-feedback pg-feedback--info" role="status">
              <LockKeyhole size={15} strokeWidth={2} aria-hidden="true" />
              {t("You already have a pending erasure request.")}
            </p>
          ) : (
            <form className="pg-form" onSubmit={handleErasure}>
              <div className="pg-field">
                <label className="pg-label" htmlFor="erasure-reason">
                  {t("Reason for erasure request")}
                </label>
                <textarea
                  id="erasure-reason"
                  className="pg-textarea"
                  rows={4}
                  minLength={10}
                  maxLength={500}
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  aria-describedby="erasure-reason-help"
                />
                <p className="pg-helper" id="erasure-reason-help">
                  {t(
                    "Describe why you want your non-financial personal data erased (minimum 10 characters).",
                  )}
                </p>
              </div>

              <label className="pg-check-row" htmlFor="erasure-confirm">
                <input
                  id="erasure-confirm"
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                {t(
                  "I understand financial records are retained and that erasure cannot be undone.",
                )}
              </label>

              <div className="pg-panel-actions">
                <button
                  type="submit"
                  className="sp-button sp-button--primary"
                  disabled={
                    erasure.isPending ||
                    !confirmed ||
                    reason.trim().length < 10
                  }
                >
                  {erasure.isPending ? (
                    <RefreshCw
                      size={14}
                      className="sp-loading-icon"
                      aria-hidden="true"
                    />
                  ) : (
                    <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                  )}
                  {t("Request erasure")}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <section className="pg-panel" aria-labelledby="requests-heading">
        <div className="pg-panel-head pg-panel-head--spaced">
          <h2 className="pg-panel-title" id="requests-heading">
            {t("My privacy requests")}
          </h2>
          <span className="pg-note">
            {requests.total} {t("Requests").toLowerCase()}
          </span>
        </div>

        <div className="pg-filter-row">
          <div className="pg-field">
            <label className="pg-label" htmlFor="request-type">
              {t("Type")}
            </label>
            <select
              id="request-type"
              className="pg-select"
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value as PrivacyRequestType | "");
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="EXPORT">Export</option>
              <option value="ERASURE">Erasure</option>
            </select>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="request-status">
              {t("Status")}
            </label>
            <select
              id="request-status"
              className="pg-select"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as PrivacyRequestStatus | "",
                );
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="PENDING">Pending</option>
              <option value="PROCESSING">Processing</option>
              <option value="COMPLETED">Completed</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {requests.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
            <span>{t("Loading…")}</span>
          </div>
        )}

        {!requests.isLoading && requests.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>{t("Unable to load data.")}</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void requests.refetch()}
            >
              {t("Try again")}
            </button>
          </div>
        )}

        {!requests.isLoading &&
          !requests.isError &&
          requests.items.length === 0 && (
            <div className="pg-empty pg-empty--compact">
              <LockKeyhole size={20} strokeWidth={1.7} aria-hidden="true" />
              <span>{t("No requests yet.")}</span>
            </div>
          )}

        {!requests.isLoading &&
          !requests.isError &&
          requests.items.length > 0 && (
            <div className="pg-table-wrap">
              <table className="pg-table pg-table--stack">
                <caption className="pg-visually-hidden">
                  {t("My privacy requests")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("Reference")}</th>
                    <th scope="col">{t("Type")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col">{t("Submitted")}</th>
                    <th scope="col">{t("Resolution")}</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.items.map((row) => (
                    <tr key={row.id}>
                      <td className="pg-table-mono">{row.reference}</td>
                      <td data-label={t("Type")}>{row.requestType}</td>
                      <td data-label={t("Status")}>
                        <span
                          className={`pg-badge pg-badge--${STATUS_TONE[row.status]}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="pg-table-date" data-label={t("Submitted")}>
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td data-label={t("Resolution")}>
                        {row.resolutionNote ?? "—"}
                        {row.processedAt && (
                          <span className="pg-table-sub">
                            {formatDateTime(row.processedAt)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        {requests.totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={requests.page <= 1}
            >
              {t("Previous")}
            </button>
            <span className="pg-helper">
              {t("Page {page} of {total}", {
                page: requests.page,
                total: requests.totalPages,
              })}
            </span>
            <button
              type="button"
              className="sp-button"
              onClick={() =>
                setPage((current) =>
                  Math.min(requests.totalPages, current + 1),
                )
              }
              disabled={requests.page >= requests.totalPages}
            >
              {t("Next")}
            </button>
          </div>
        )}
      </section>
    </>
  );
}

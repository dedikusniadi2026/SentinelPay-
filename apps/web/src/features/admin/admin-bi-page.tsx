import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
  Users,
  Wallet,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import {
  downloadBiDataset,
  isFeatureDisabled,
  useBiOverview,
  type BiDataset,
  type BiRange,
} from "./admin-bi-api";
import "../shared/pages.css";
import "./admin.css";

const DAY_MS = 86_400_000;
const JAKARTA_OFFSET = "+07:00";

// Captured once at module load; preset clicks refresh this anchor explicitly so
// rendering stays pure.
const INITIAL_ANCHOR_MS = Date.now();

type Preset = "7" | "30" | "90" | "365" | "custom";

const PRESETS: Array<{ id: Exclude<Preset, "custom">; label: string }> = [
  { id: "7", label: "Last 7 days" },
  { id: "30", label: "Last 30 days" },
  { id: "90", label: "Last 90 days" },
  { id: "365", label: "Last 365 days" },
];

function jakartaDay(date: Date): string {
  const shifted = new Date(date.getTime() + 7 * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}

function startOfJakartaDay(date: Date): string {
  return new Date(`${jakartaDay(date)}T00:00:00${JAKARTA_OFFSET}`).toISOString();
}

function endOfJakartaDay(day: string): string {
  return new Date(`${day}T23:59:59.999${JAKARTA_OFFSET}`).toISOString();
}

export function AdminBiPage() {
  const { user } = useAuth();
  const { t, formatDate, formatNumber, formatCurrency } = useI18n();
  const canExport = can(user, "reports:export");

  const [preset, setPreset] = useState<Preset>("30");
  const [anchor, setAnchor] = useState(INITIAL_ANCHOR_MS);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [exporting, setExporting] = useState<BiDataset | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const range = useMemo<BiRange>(() => {
    if (preset === "custom") {
      if (!customFrom || !customTo) return {};
      return {
        from: new Date(
          `${customFrom}T00:00:00${JAKARTA_OFFSET}`,
        ).toISOString(),
        to: endOfJakartaDay(customTo),
      };
    }

    const days = Number(preset);
    return {
      from: startOfJakartaDay(new Date(anchor - (days - 1) * DAY_MS)),
    };
  }, [preset, customFrom, customTo, anchor]);

  const customInvalid =
    preset === "custom" &&
    Boolean(customFrom) &&
    Boolean(customTo) &&
    customFrom > customTo;

  const active = useBiOverview(customInvalid ? {} : range);
  const overview = active.overview;

  async function handleExport(dataset: BiDataset) {
    setExportError(null);
    setExportNotice(null);
    setExporting(dataset);

    try {
      const fileName = await downloadBiDataset(dataset, range);
      setExportNotice(`${fileName} — ${t("Export started.")}`);
    } catch (error) {
      setExportError(
        getApiErrorMessage(error, t("Export failed.")),
      );
    } finally {
      setExporting(null);
    }
  }

  if (active.isError && isFeatureDisabled(active.error)) {
    return (
      <>
        <section className="pg-page-header">
          <div>
            <p className="sp-eyebrow">ANALYTICS</p>
            <h1 className="sp-page-title">{t("Business Intelligence")}</h1>
          </div>
        </section>

        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">
              <ShieldAlert size={17} strokeWidth={1.9} aria-hidden="true" />
              {t("Analytics feature is disabled")}
            </h2>
          </div>
          <p className="pg-helper">
            {t(
              "Advanced analytics is disabled by the bi.advanced_analytics feature flag. Ask a release manager to enable it.",
            )}
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ANALYTICS</p>
          <h1 className="sp-page-title">{t("Business intelligence")}</h1>
          <p className="sp-page-description">
            {t(
              "Operational activity and ledger-derived accounting figures with explicit definitions. Operational metrics are not accounting statements.",
            )}
          </p>
        </div>

        <button
          type="button"
          className="sp-button"
          onClick={() => void active.refetch()}
          disabled={active.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={active.isFetching ? "sp-loading-icon" : undefined}
            aria-hidden="true"
          />
          {t("Refresh")}
        </button>
      </section>

      <section className="pg-panel" aria-labelledby="bi-range-heading">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title" id="bi-range-heading">
            {t("Data range")}
          </h2>
          {overview && (
            <span className="pg-badge pg-badge--neutral">
              {overview.cache.hit
                ? t("Service cached result")
                : t("Fresh computation")}
            </span>
          )}
        </div>

        <div className="pg-header-actions" role="group" aria-label={t("Data range")}>
          {PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sp-button ${
                preset === item.id ? "sp-button--primary" : "sp-button--secondary"
              }`}
              onClick={() => {
                setPreset(item.id);
                setAnchor(Date.now());
              }}
              aria-pressed={preset === item.id}
            >
              {t(item.label)}
            </button>
          ))}
          <button
            type="button"
            className={`sp-button ${
              preset === "custom" ? "sp-button--primary" : "sp-button--secondary"
            }`}
            onClick={() => setPreset("custom")}
            aria-pressed={preset === "custom"}
          >
            Custom
          </button>
        </div>

        {preset === "custom" && (
          <div className="pg-form-row">
            <div className="pg-field">
              <label className="pg-label" htmlFor="bi-from">
                From
              </label>
              <input
                id="bi-from"
                type="date"
                className="pg-input"
                value={customFrom}
                max={customTo || undefined}
                onChange={(event) => setCustomFrom(event.target.value)}
              />
            </div>

            <div className="pg-field">
              <label className="pg-label" htmlFor="bi-to">
                To
              </label>
              <input
                id="bi-to"
                type="date"
                className="pg-input"
                value={customTo}
                min={customFrom || undefined}
                onChange={(event) => setCustomTo(event.target.value)}
              />
            </div>
          </div>
        )}

        <p className="pg-helper">
          {t("Timezone: {zone}", { zone: "Asia/Jakarta" })}. The maximum range
          is 366 days; ranges are evaluated at the start and end of the selected
          Jakarta day.
        </p>

        {customInvalid && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
            The start date must be before the end date.
          </p>
        )}

        {overview && (
          <p className="pg-note">
            {formatDate(overview.range.from)} — {formatDate(overview.range.to)}
          </p>
        )}

        <div className="pg-header-actions" role="group" aria-label="Export datasets">
          {(
            [
              ["transactions", "Export transactions"],
              ["revenue", "Export revenue"],
              ["customers", "Export customers"],
              ["risk", "Export risk"],
            ] as Array<[BiDataset, string]>
          ).map(([dataset, label]) => (
            <button
              key={dataset}
              type="button"
              className="sp-button sp-button--secondary"
              onClick={() => void handleExport(dataset)}
              disabled={!canExport || exporting !== null || customInvalid}
              title={
                canExport
                  ? undefined
                  : "Requires reports:export permission"
              }
            >
              {exporting === dataset ? (
                <RefreshCw
                  size={14}
                  className="sp-loading-icon"
                  aria-hidden="true"
                />
              ) : (
                <Download size={14} strokeWidth={2} aria-hidden="true" />
              )}
              {t(label)}
            </button>
          ))}
        </div>

        {!canExport && (
          <p className="pg-note">
            CSV exports require the reports:export permission in addition to
            bi:read.
          </p>
        )}

        <div aria-live="polite" role="status">
          {exportNotice && (
            <p className="pg-feedback pg-feedback--success">
              <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
              {exportNotice}
            </p>
          )}
        </div>

        {exportError && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
            {exportError}
          </p>
        )}
      </section>

      {active.isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" aria-hidden="true" />
          <span>{t("Loading…")}</span>
        </div>
      )}

      {!active.isLoading && active.isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>{t("Unable to load data.")}</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void active.refetch()}
          >
            {t("Try again")}
          </button>
        </div>
      )}

      {overview && (
        <>
          <p className="pg-feedback pg-feedback--info">
            <BarChart3 size={15} strokeWidth={2} aria-hidden="true" />
            {t(overview.definitions.operational)}
          </p>

          <section className="pg-panel" aria-labelledby="kpi-heading">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title" id="kpi-heading">
                {t("Transactional KPIs")}
              </h2>
            </div>

            {overview.operational.kpis.length === 0 && (
              <div className="pg-empty pg-empty--compact">
                <Activity size={20} strokeWidth={1.7} aria-hidden="true" />
                <span>No completed transactions in this range.</span>
              </div>
            )}

            <div className="pg-grid-2">
              {overview.operational.kpis.map((kpi) => (
                <div className="pg-panel" key={kpi.currency}>
                  <div className="pg-panel-head">
                    <h3 className="pg-panel-title">{kpi.currency}</h3>
                    <span className="pg-badge pg-badge--neutral">
                      {t("Success rate")}:{" "}
                      {kpi.successRate === null ? "—" : `${kpi.successRate}%`}
                    </span>
                  </div>
                  <dl className="pg-detail-list">
                    <div className="pg-detail-row">
                      <dt>{t("Completed")}</dt>
                      <dd>{formatNumber(kpi.completed)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>{t("Failed")}</dt>
                      <dd>{formatNumber(kpi.failed)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>{t("Pending")}</dt>
                      <dd>{formatNumber(kpi.pending)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>Deposit volume</dt>
                      <dd>{formatCurrency(kpi.depositVolume, kpi.currency)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>Withdrawal volume</dt>
                      <dd>
                        {formatCurrency(kpi.withdrawalVolume, kpi.currency)}
                      </dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>Transfer volume</dt>
                      <dd>{formatCurrency(kpi.transferVolume, kpi.currency)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>{t("Fees")}</dt>
                      <dd>{formatCurrency(kpi.fees, kpi.currency)}</dd>
                    </div>
                    <div className="pg-detail-row">
                      <dt>{t("Average ticket")}</dt>
                      <dd>{formatCurrency(kpi.averageTicket, kpi.currency)}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </section>

          <div className="pg-grid-2">
            <section className="pg-panel" aria-labelledby="customer-activity-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="customer-activity-heading">
                  {t("Customer activity")}
                </h2>
                <Users size={17} strokeWidth={1.9} aria-hidden="true" />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>{t("New customers")}</dt>
                  <dd>{formatNumber(overview.operational.customers.newCustomers)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Active customers")}</dt>
                  <dd>
                    {formatNumber(overview.operational.customers.activeCustomers)}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Logged in customers")}</dt>
                  <dd>
                    {formatNumber(
                      overview.operational.customers.loggedInCustomers,
                    )}
                  </dd>
                </div>
              </dl>

              <h3 className="pg-panel-title">Sign-ups by day</h3>
              {overview.operational.customerSignupsByDay.length === 0 ? (
                <p className="pg-note">No new customers in this range.</p>
              ) : (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <caption className="pg-visually-hidden">
                      Customer sign-ups by day
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("Day")}</th>
                        <th scope="col">{t("New customers")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.operational.customerSignupsByDay.map((row) => (
                        <tr key={row.day}>
                          <td className="pg-table-date">{formatDate(row.day)}</td>
                          <td>{formatNumber(row.newCustomers)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="pg-panel" aria-labelledby="risk-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="risk-heading">
                  {t("Risk and compliance")}
                </h2>
                <ShieldAlert size={17} strokeWidth={1.9} aria-hidden="true" />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>{t("Risk assessments")}</dt>
                  <dd>{formatNumber(overview.operational.fraud.assessments)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("High risk")}</dt>
                  <dd>{formatNumber(overview.operational.fraud.highRisk)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Flagged")}</dt>
                  <dd>{formatNumber(overview.operational.fraud.flagged)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Cleared")}</dt>
                  <dd>{formatNumber(overview.operational.fraud.cleared)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Average score")}</dt>
                  <dd>{overview.operational.fraud.averageScore}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Open AML alerts")}</dt>
                  <dd>{formatNumber(overview.operational.aml.open)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Critical AML alerts")}</dt>
                  <dd>{formatNumber(overview.operational.aml.criticalOpen)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Open compliance cases")}</dt>
                  <dd>
                    {formatNumber(overview.operational.complianceCases.open)}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Overdue cases")}</dt>
                  <dd>
                    {formatNumber(overview.operational.complianceCases.overdue)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <div className="pg-grid-2">
            <section className="pg-panel" aria-labelledby="refunds-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="refunds-heading">
                  {t("Refund operations")}
                </h2>
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>{t("Total refunds")}</dt>
                  <dd>{formatNumber(overview.operational.refunds.total)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Awaiting second approval")}</dt>
                  <dd>
                    {formatNumber(
                      overview.operational.refunds.awaitingSecondApproval,
                    )}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Approved")}</dt>
                  <dd>{formatNumber(overview.operational.refunds.approved)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Processed")}</dt>
                  <dd>{formatNumber(overview.operational.refunds.processed)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Rejected")}</dt>
                  <dd>{formatNumber(overview.operational.refunds.rejected)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Expired")}</dt>
                  <dd>{formatNumber(overview.operational.refunds.expired)}</dd>
                </div>
              </dl>
            </section>

            <section className="pg-panel" aria-labelledby="ops-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="ops-heading">
                  {t("Event delivery")}
                </h2>
                <Database size={17} strokeWidth={1.9} aria-hidden="true" />
              </div>
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>{t("Outbox pending")}</dt>
                  <dd>{formatNumber(overview.operational.events.pending)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Outbox failed")}</dt>
                  <dd>{formatNumber(overview.operational.events.failed)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Outbox dead letter")}</dt>
                  <dd>{formatNumber(overview.operational.events.deadLetter)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Webhook delivered")}</dt>
                  <dd>
                    {formatNumber(
                      overview.operational.webhookDeliveries.delivered,
                    )}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Webhook failed")}</dt>
                  <dd>
                    {formatNumber(overview.operational.webhookDeliveries.failed)}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Webhook dead letter")}</dt>
                  <dd>
                    {formatNumber(
                      overview.operational.webhookDeliveries.deadLetter,
                    )}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Privacy requests")}</dt>
                  <dd>
                    {formatNumber(
                      overview.operational.privacyRequests.pending +
                        overview.operational.privacyRequests.processing,
                    )}
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>{t("Failed sign-ins")}</dt>
                  <dd>
                    {formatNumber(overview.operational.failedLogins.failedLogins)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <section className="pg-panel" aria-labelledby="activity-heading">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title" id="activity-heading">
                {t("Transaction activity")}
              </h2>
              <Wallet size={17} strokeWidth={1.9} aria-hidden="true" />
            </div>

            {overview.operational.transactionActivity.length === 0 ? (
              <div className="pg-empty pg-empty--compact">
                <Activity size={20} strokeWidth={1.7} aria-hidden="true" />
                <span>{t("No transaction activity in this range.")}</span>
              </div>
            ) : (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <caption className="pg-visually-hidden">
                    {t("Transaction activity")}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("Day")}</th>
                      <th scope="col">{t("Type")}</th>
                      <th scope="col">{t("Currency")}</th>
                      <th scope="col">{t("Count")}</th>
                      <th scope="col">{t("Completed")}</th>
                      <th scope="col">{t("Failed")}</th>
                      <th scope="col">{t("Volume")}</th>
                      <th scope="col">{t("Fees")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.operational.transactionActivity.map((row) => (
                      <tr key={`${row.day}-${row.type}-${row.currency}`}>
                        <td className="pg-table-date">{formatDate(row.day)}</td>
                        <td>{row.type}</td>
                        <td>{row.currency}</td>
                        <td>{formatNumber(row.count)}</td>
                        <td>{formatNumber(row.completed)}</td>
                        <td>
                          {row.failed > 0 ? (
                            <span className="pg-badge pg-badge--negative">
                              <TriangleAlert
                                size={12}
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              {formatNumber(row.failed)}
                            </span>
                          ) : (
                            formatNumber(row.failed)
                          )}
                        </td>
                        <td className="pg-table-amount">
                          {formatCurrency(row.volume, row.currency)}
                        </td>
                        <td className="pg-table-amount">
                          {formatCurrency(row.fees, row.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="pg-feedback pg-feedback--info">
            <Database size={15} strokeWidth={2} aria-hidden="true" />
            {t(overview.definitions.accounting)}
          </p>

          <div className="pg-grid-2">
            <section className="pg-panel" aria-labelledby="trial-balance-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="trial-balance-heading">
                  {t("Accounting · trial balance")}
                </h2>
              </div>
              <p className="pg-helper">
                {t(
                  "Accounting figures are derived from posted double-entry journals only (debit-positive wallet accounts).",
                )}
              </p>

              {overview.accounting.trialBalance.length === 0 ? (
                <p className="pg-note">No posted journals in this range.</p>
              ) : (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <caption className="pg-visually-hidden">
                      {t("Trial balance")}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("Currency")}</th>
                        <th scope="col">{t("Debits")}</th>
                        <th scope="col">{t("Credits")}</th>
                        <th scope="col">{t("Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.accounting.trialBalance.map((row) => (
                        <tr key={row.currency}>
                          <td>{row.currency}</td>
                          <td className="pg-table-amount">
                            {formatCurrency(row.debits, row.currency)}
                          </td>
                          <td className="pg-table-amount">
                            {formatCurrency(row.credits, row.currency)}
                          </td>
                          <td>
                            <span
                              className={`pg-badge ${
                                row.balanced
                                  ? "pg-badge--positive"
                                  : "pg-badge--negative"
                              }`}
                            >
                              {row.balanced
                                ? t("Balanced")
                                : t("Unbalanced")}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="pg-panel" aria-labelledby="fee-heading">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title" id="fee-heading">
                  {t("Fee income · ledger")}
                </h2>
              </div>

              {overview.accounting.feeIncome.length === 0 ? (
                <p className="pg-note">{t("No fee income in this range.")}</p>
              ) : (
                <div className="pg-table-wrap">
                  <table className="pg-table">
                    <caption className="pg-visually-hidden">
                      {t("Fee income")}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("Currency")}</th>
                        <th scope="col">{t("Ledger fee income")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.accounting.feeIncome.map((row) => (
                        <tr key={row.currency}>
                          <td>{row.currency}</td>
                          <td className="pg-table-amount">
                            {formatCurrency(row.feeIncome, row.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

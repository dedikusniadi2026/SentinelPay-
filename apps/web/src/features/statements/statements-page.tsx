import { useState } from "react";
import {
  AlertCircle,
  CalendarRange,
  Download,
  FileText,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router";

import { getApiErrorMessage } from "../../lib/errors";
import { downloadStatement } from "../transactions/transfer-api";
import "../shared/pages.css";

const DAY_MS = 86_400_000;

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  return toIsoDay(new Date(Date.now() - days * DAY_MS));
}

function monthRange(offsetMonths: number): { from: string; to: string } {
  const now = new Date();
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1),
  );
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths + 1, 0),
  );

  return { from: toIsoDay(start), to: toIsoDay(end) };
}

export function StatementsPage() {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  async function handleDownload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setFileName("");
    setIsDownloading(true);

    try {
      const downloaded = await downloadStatement({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setFileName(downloaded);
    } catch (downloadError) {
      setError(
        getApiErrorMessage(
          downloadError,
          "Unable to generate the statement.",
        ),
      );
    } finally {
      setIsDownloading(false);
    }
  }

  function applyPreset(from: string, to: string) {
    setDateFrom(from);
    setDateTo(to);
    setError("");
    setFileName("");
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">STATEMENTS & REPORTS</p>
          <h1 className="sp-page-title">Statements & Reports</h1>
          <p className="sp-page-description">
            Export a signed-in transaction statement as CSV for
            reconciliation, tax or personal records.
          </p>
        </div>

        <Link to="/transactions" className="sp-button sp-button--secondary">
          <FileText size={15} strokeWidth={2} />
          View transactions
        </Link>
      </section>

      <div className="pg-grid-2 pg-grid-2--wide">
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">
              <CalendarRange size={15} strokeWidth={1.9} /> Date range
            </h2>
            <span className="pg-panel-hint">
              Empty dates default to the last 30 days
            </span>
          </div>

          <div className="pg-header-actions">
            <button
              type="button"
              className="sp-button sp-button--secondary"
              onClick={() => applyPreset(daysAgo(29), toIsoDay(new Date()))}
            >
              Last 30 days
            </button>
            <button
              type="button"
              className="sp-button sp-button--secondary"
              onClick={() => {
                const range = monthRange(0);
                applyPreset(range.from, range.to);
              }}
            >
              This month
            </button>
            <button
              type="button"
              className="sp-button sp-button--secondary"
              onClick={() => {
                const range = monthRange(-1);
                applyPreset(range.from, range.to);
              }}
            >
              Last month
            </button>
            <button
              type="button"
              className="sp-button sp-button--secondary"
              onClick={() => applyPreset(daysAgo(89), toIsoDay(new Date()))}
            >
              Last 90 days
            </button>
          </div>

          <form className="pg-form" onSubmit={handleDownload}>
            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="statement-from">
                  From
                </label>
                <input
                  id="statement-from"
                  type="date"
                  className="pg-input"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="statement-to">
                  To
                </label>
                <input
                  id="statement-to"
                  type="date"
                  className="pg-input"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </div>
            </div>

            <p className="pg-helper">
              Statements cover at most 366 days and 10,000 transactions per
              export. CSV cells are escaped against spreadsheet formula
              injection.
            </p>

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={isDownloading}
              >
                {isDownloading ? (
                  <RefreshCw size={14} className="sp-loading-icon" />
                ) : (
                  <Download size={14} strokeWidth={2} />
                )}
                {isDownloading ? "Generating…" : "Download CSV"}
              </button>
            </div>
          </form>

          {error && (
            <p className="pg-feedback pg-feedback--error" role="alert">
              <AlertCircle size={15} strokeWidth={2} />
              {error}
            </p>
          )}

          {fileName && (
            <p className="pg-feedback pg-feedback--success" role="status">
              <Download size={15} strokeWidth={2} />
              {fileName} downloaded.
            </p>
          )}
        </section>

        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Included columns</h2>
          </div>
          <p className="pg-note">
            Date, reference, type, status, from wallet, to wallet, amount,
            fee, currency and description. Rows are ordered by booking time
            and scoped to your own account.
          </p>
          <p className="pg-note">
            PDF statements, scheduled delivery and emailed statements are
            not available in this build; the UI does not offer them.
          </p>
        </section>
      </div>
    </>
  );
}

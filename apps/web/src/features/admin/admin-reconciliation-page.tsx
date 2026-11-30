import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Scale,
  ShieldAlert,
  Wallet,
} from "lucide-react";

import { useReconciliation } from "./admin-api";

function groupDigits(value: string): string {
  const [integerPart, fraction] = value.split(".");

  return (
    integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (fraction ? `.${fraction}` : "")
  );
}

export function AdminReconciliationPage() {
  const { data: report, isLoading, isError, refetch } = useReconciliation();

  return (
    <>
      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Ledger reconciliation</h2>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} />
            Re-run check
          </button>
        </div>

        <p className="pg-helper">
          Every journal must have debits equal to credits, and each wallet
          balance must match the net movement of its ledger account.
        </p>

        {isLoading && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Checking the ledger…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty">
            <AlertCircle size={22} strokeWidth={1.7} />
            <strong>Unable to run reconciliation</strong>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && report && (
          <>
            <section className="pg-stat-grid">
              <article className="pg-stat-card">
                <span className="pg-stat-icon pg-stat-icon--blue">
                  <Scale size={16} strokeWidth={1.9} />
                </span>
                <span className="pg-stat-label">Journals</span>
                <strong className="pg-stat-value">{report.journals}</strong>
              </article>
              <article className="pg-stat-card">
                <span className="pg-stat-icon pg-stat-icon--amber">
                  <ShieldAlert size={16} strokeWidth={1.9} />
                </span>
                <span className="pg-stat-label">Unbalanced journals</span>
                <strong className="pg-stat-value">
                  {report.unbalancedJournals}
                </strong>
              </article>
              <article className="pg-stat-card">
                <span className="pg-stat-icon pg-stat-icon--violet">
                  <Wallet size={16} strokeWidth={1.9} />
                </span>
                <span className="pg-stat-label">Wallet mismatches</span>
                <strong className="pg-stat-value">
                  {report.walletMismatches}
                </strong>
              </article>
              <article className="pg-stat-card">
                <span
                  className={`pg-stat-icon pg-stat-icon--${
                    report.balanced ? "green" : "red"
                  }`}
                >
                  {report.balanced ? (
                    <CheckCircle2 size={16} strokeWidth={1.9} />
                  ) : (
                    <AlertCircle size={16} strokeWidth={1.9} />
                  )}
                </span>
                <span className="pg-stat-label">Ledger state</span>
                <strong className="pg-stat-value">
                  {report.balanced ? "Balanced" : "Needs review"}
                </strong>
              </article>
            </section>

            <div className="ap-summary-grid">
              <section className="pg-panel">
                <div className="pg-panel-head">
                  <h3 className="pg-panel-title">Ledger totals</h3>
                  <Scale size={16} strokeWidth={1.9} />
                </div>
                <dl className="pg-detail-list">
                  <div className="pg-detail-row">
                    <dt>Total debits</dt>
                    <dd className="pg-table-mono">
                      {groupDigits(report.totalDebits)}
                    </dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Total credits</dt>
                    <dd className="pg-table-mono">
                      {groupDigits(report.totalCredits)}
                    </dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Difference</dt>
                    <dd>
                      <span
                        className={`pg-badge pg-badge--${
                          report.balanced ? "positive" : "negative"
                        }`}
                      >
                        {report.balanced ? "None" : "Unbalanced"}
                      </span>
                    </dd>
                  </div>
                </dl>
                <p className="pg-note">
                  Totals aggregate raw ledger units across every currency, so
                  they are shown unformatted. Equality of debits and credits is
                  the invariant that must hold.
                </p>
              </section>

              <section className="pg-panel">
                <div className="pg-panel-head">
                  <h3 className="pg-panel-title">What was checked</h3>
                </div>
                <dl className="pg-detail-list">
                  <div className="pg-detail-row">
                    <dt>Journal balance</dt>
                    <dd>
                      {report.unbalancedJournals === 0
                        ? "All journals balanced"
                        : `${report.unbalancedJournals} unbalanced`}
                    </dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Wallet balances</dt>
                    <dd>
                      {report.walletMismatches === 0
                        ? "All wallets match the ledger"
                        : `${report.walletMismatches} mismatched`}
                    </dd>
                  </div>
                  <div className="pg-detail-row">
                    <dt>Ledger accounts</dt>
                    <dd>{report.journals} journals inspected</dd>
                  </div>
                </dl>
                <p className="pg-note">
                  Reconciliation is read-only; it never modifies wallets or
                  ledger entries.
                </p>
              </section>
            </div>
          </>
        )}
      </section>
    </>
  );
}

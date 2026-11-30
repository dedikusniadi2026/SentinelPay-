import { formatMoney } from "../../lib/money";
import { formatAdminDate } from "./admin-format";
import {
  useOverviewReport,
  useRefundReport,
  useSettlementReport,
  useTransferReport,
  type ReportRangeParams,
} from "./admin-reports-api";
import {
  ReportExportButton,
  ReportPanelState,
} from "./admin-reports-controls";

interface PanelProps {
  range: ReportRangeParams;
  canExport: boolean;
}

export function OverviewReportPanel({ range }: { range: ReportRangeParams }) {
  const report = useOverviewReport(range);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Financial overview</h2>
        {report.data && (
          <span className="pg-note">
            Generated {formatAdminDate(report.data.generatedAt)}
          </span>
        )}
      </div>

      <ReportPanelState
        isLoading={report.isPending}
        isError={report.isError}
        label="the overview report"
        onRetry={() => void report.refetch()}
      />

      {report.data && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th>Transactions</th>
                  <th>Completed</th>
                  <th>Volume</th>
                  <th>Fees</th>
                  <th>Deposits</th>
                  <th>Withdrawals</th>
                  <th>Transfers</th>
                  <th>Wallet balance</th>
                  <th>Refunded</th>
                  <th>Settled</th>
                </tr>
              </thead>
              <tbody>
                {report.data.currencies.length === 0 && (
                  <tr>
                    <td colSpan={11} className="pg-table-sub">
                      No financial activity in this reporting window.
                    </td>
                  </tr>
                )}
                {report.data.currencies.map((row) => (
                  <tr key={row.currency}>
                    <td className="pg-table-main">
                      <strong>{row.currency}</strong>
                    </td>
                    <td>{row.transactionCount}</td>
                    <td>{row.completedTransactions}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.volume, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.fees, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.deposits, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.withdrawals, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.transfers, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.walletBalance, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.refundedAmount, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.settledAmount, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pg-panel-head">
            <h3 className="pg-panel-title">
              Daily completed volume by time zone
            </h3>
            <span className="pg-note">
              Grouped in {report.data.range.timeZone ?? "UTC"}
            </span>
          </div>

          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Currency</th>
                  <th>Completed</th>
                  <th>Volume</th>
                  <th>Fees</th>
                </tr>
              </thead>
              <tbody>
                {report.data.series.length === 0 && (
                  <tr>
                    <td colSpan={5} className="pg-table-sub">
                      No completed transactions in this window.
                    </td>
                  </tr>
                )}
                {report.data.series.map((row) => (
                  <tr key={`${row.day}-${row.currency}`}>
                    <td className="pg-table-main">{row.day}</td>
                    <td>{row.currency}</td>
                    <td>{row.count}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.volume, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.fees, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function TransfersReportPanel({ range, canExport }: PanelProps) {
  const report = useTransferReport(range);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Transfer performance</h2>
        {canExport && <ReportExportButton kind="transfers" range={range} />}
      </div>

      <ReportPanelState
        isLoading={report.isPending}
        isError={report.isError}
        label="the transfer report"
        onRetry={() => void report.refetch()}
      />

      {report.data && (
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>Currency</th>
                <th>Completed</th>
                <th>Failed</th>
                <th>Pending</th>
                <th>Reversed</th>
                <th>Volume</th>
                <th>Fees</th>
                <th>Average ticket</th>
                <th>Success rate</th>
              </tr>
            </thead>
            <tbody>
              {report.data.currencies.length === 0 && (
                <tr>
                  <td colSpan={9} className="pg-table-sub">
                    No transfers in this reporting window.
                  </td>
                </tr>
              )}
              {report.data.currencies.map((row) => (
                <tr key={row.currency}>
                  <td className="pg-table-main">
                    <strong>{row.currency}</strong>
                  </td>
                  <td>{row.completed}</td>
                  <td>{row.failed}</td>
                  <td>{row.pending}</td>
                  <td>{row.reversed}</td>
                  <td className="pg-table-amount">
                    {formatMoney(row.volume, row.currency)}
                  </td>
                  <td className="pg-table-amount">
                    {formatMoney(row.fees, row.currency)}
                  </td>
                  <td className="pg-table-amount">
                    {row.averageTicket === null
                      ? "—"
                      : formatMoney(row.averageTicket, row.currency)}
                  </td>
                  <td>
                    {row.successRate === null
                      ? "—"
                      : `${row.successRate.toFixed(2)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function RefundsReportPanel({ range, canExport }: PanelProps) {
  const report = useRefundReport(range);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Refund workflow</h2>
        {canExport && <ReportExportButton kind="refunds" range={range} />}
      </div>

      <ReportPanelState
        isLoading={report.isPending}
        isError={report.isError}
        label="the refund report"
        onRetry={() => void report.refetch()}
      />

      {report.data && (
        <>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Currency</th>
                  <th>Requests</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {report.data.rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="pg-table-sub">
                      No refund requests in this reporting window.
                    </td>
                  </tr>
                )}
                {report.data.rows.map((row) => (
                  <tr key={`${row.status}-${row.currency}`}>
                    <td className="pg-table-main">
                      {row.status.replaceAll("_", " ")}
                    </td>
                    <td>{row.currency}</td>
                    <td>{row.count}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pg-panel-head">
            <h3 className="pg-panel-title">Processed refunds</h3>
          </div>

          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th>Processed</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {report.data.processedByCurrency.length === 0 && (
                  <tr>
                    <td colSpan={3} className="pg-table-sub">
                      No processed refunds in this window.
                    </td>
                  </tr>
                )}
                {report.data.processedByCurrency.map((row) => (
                  <tr key={row.currency}>
                    <td className="pg-table-main">
                      <strong>{row.currency}</strong>
                    </td>
                    <td>{row.count}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function SettlementsReportPanel({ range, canExport }: PanelProps) {
  const report = useSettlementReport(range);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Settlement &amp; reconciliation</h2>
        {canExport && <ReportExportButton kind="settlements" range={range} />}
      </div>

      <ReportPanelState
        isLoading={report.isPending}
        isError={report.isError}
        label="the settlement report"
        onRetry={() => void report.refetch()}
      />

      {report.data && (
        <>
          <div className="pg-stat-grid">
            <article className="pg-stat-card">
              <span className="pg-stat-label">Settlement items</span>
              <strong className="pg-stat-value">{report.data.totalItems}</strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-label">Matched items</span>
              <strong className="pg-stat-value">
                {report.data.matchedItems}
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-label">Open exceptions</span>
              <strong className="pg-stat-value">
                {report.data.openExceptions}
              </strong>
            </article>
            <article className="pg-stat-card">
              <span className="pg-stat-label">Environment</span>
              <strong className="pg-stat-value">
                {report.data.environment}
              </strong>
            </article>
          </div>

          {report.data.environment === "SANDBOX" && (
            <p className="pg-note">
              All recorded settlement batches use the sandbox environment. No
              bank or payment provider settlement has been executed.
            </p>
          )}

          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Currency</th>
                  <th>Batches</th>
                  <th>Total amount</th>
                  <th>Fees</th>
                </tr>
              </thead>
              <tbody>
                {report.data.rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="pg-table-sub">
                      No settlement batches in this reporting window.
                    </td>
                  </tr>
                )}
                {report.data.rows.map((row) => (
                  <tr key={`${row.status}-${row.currency}`}>
                    <td className="pg-table-main">
                      {row.status.replaceAll("_", " ")}
                    </td>
                    <td>{row.currency}</td>
                    <td>{row.count}</td>
                    <td className="pg-table-amount">
                      {formatMoney(row.totalAmount, row.currency)}
                    </td>
                    <td className="pg-table-amount">
                      {formatMoney(row.feeTotal, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

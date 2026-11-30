import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  Download,
  RefreshCw,
  Users,
  Wallet,
} from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { can, roleLabels } from "../../lib/permissions";
import { formatMoney } from "../../lib/money";
import type { UserRole } from "../../types/auth";
import { formatAdminDate } from "./admin-format";
import type { ReportRangeParams } from "./admin-reports-api";
import {
  rangeForDays,
  useCustomerReport,
  useFinancialReport,
  useTransactionReport,
  useWalletReport,
} from "./admin-reports-api";
import {
  ReportExportButton,
  ReportPanelState,
} from "./admin-reports-controls";
import {
  OverviewReportPanel,
  RefundsReportPanel,
  SettlementsReportPanel,
  TransfersReportPanel,
} from "./admin-reports-panels";

const RANGE_OPTIONS = [7, 30, 90] as const;

const TIME_ZONES = [
  "UTC",
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "America/New_York",
] as const;

type TabKey =
  | "overview"
  | "financial"
  | "transactions"
  | "transfers"
  | "refunds"
  | "settlements"
  | "wallets"
  | "customers";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "financial", label: "Financial" },
  { key: "transactions", label: "Transactions" },
  { key: "transfers", label: "Transfers" },
  { key: "refunds", label: "Refunds" },
  { key: "settlements", label: "Settlements" },
  { key: "wallets", label: "Wallets" },
  { key: "customers", label: "Customers" },
];

export function AdminReportsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canExport = can(user, "reports:export");

  const [days, setDays] = useState<number>(30);
  const [timeZone, setTimeZone] = useState<string>("UTC");
  const [range, setRange] = useState<ReportRangeParams>(() =>
    rangeForDays(30, "UTC"),
  );
  const [tab, setTab] = useState<TabKey>("overview");

  const financial = useFinancialReport(range);
  const transactions = useTransactionReport(range);
  const customers = useCustomerReport(range);
  const wallets = useWalletReport(range);

  function updateWindow(nextDays: number, nextTimeZone: string) {
    setDays(nextDays);
    setTimeZone(nextTimeZone);
    setRange(rangeForDays(nextDays, nextTimeZone));
  }

  const statCards = [
    {
      label: "Transactions",
      value: financial.data?.transactionCount,
      icon: ArrowLeftRight,
      tone: "blue",
    },
    {
      label: "Completed",
      value: financial.data?.completedCount,
      icon: BarChart3,
      tone: "green",
    },
    {
      label: "Failed",
      value: financial.data?.failedCount,
      icon: AlertCircle,
      tone: "amber",
    },
    {
      label: "Pending",
      value: financial.data?.pendingCount,
      icon: RefreshCw,
      tone: "violet",
    },
  ];

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">FINANCIAL OPERATIONS</p>
          <h1 className="sp-page-title">Financial reports</h1>
          <p className="sp-page-description">
            Overview, transactions, transfers, refunds, settlements, wallets
            and customer reports for the selected window and time zone.
          </p>
        </div>
      </section>

      <div className="pg-toolbar">
        <label className="pg-filter">
          <span className="pg-label">Reporting window</span>
          <select
            className="pg-select"
            value={days}
            onChange={(event) =>
              updateWindow(Number(event.target.value), timeZone)
            }
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                Last {option} days
              </option>
            ))}
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Time zone</span>
          <select
            className="pg-select"
            value={timeZone}
            onChange={(event) => updateWindow(days, event.target.value)}
          >
            {TIME_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </label>

        <span className="pg-note">
          {formatAdminDate(range.from)} — {formatAdminDate(range.to)}
        </span>

        <button
          type="button"
          className="sp-button"
          onClick={() =>
            void queryClient.invalidateQueries({ queryKey: ["admin"] })
          }
        >
          <RefreshCw size={14} strokeWidth={2} />
          Refresh
        </button>
      </div>

      <section className="pg-stat-grid">
        {statCards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className="pg-stat-card">
            <span className={`pg-stat-icon pg-stat-icon--${tone}`}>
              <Icon size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">{label}</span>
            <strong className="pg-stat-value">
              {financial.isPending ? "…" : (value ?? "—")}
            </strong>
          </article>
        ))}
      </section>

      <div className="pg-tabs" role="tablist" aria-label="Report sections">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`pg-tab${tab === key ? " is-active" : ""}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewReportPanel range={range} />}

      {tab === "financial" && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Financial summary</h2>
            {canExport && (
              <ReportExportButton kind="financial" range={range} />
            )}
          </div>

          <ReportPanelState
            isLoading={financial.isPending}
            isError={financial.isError}
            label="the financial report"
            onRetry={() => void financial.refetch()}
          />

          {financial.data && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th>Completed</th>
                    <th>Failed</th>
                    <th>Pending</th>
                    <th>Volume</th>
                    <th>Fees</th>
                    <th>Deposits</th>
                    <th>Withdrawals</th>
                    <th>Success rate</th>
                  </tr>
                </thead>
                <tbody>
                  {financial.data.currencies.length === 0 && (
                    <tr>
                      <td colSpan={9} className="pg-table-sub">
                        No transactions in this reporting window.
                      </td>
                    </tr>
                  )}
                  {financial.data.currencies.map((row) => (
                    <tr key={row.currency}>
                      <td className="pg-table-main">
                        <strong>{row.currency}</strong>
                      </td>
                      <td>{row.completedCount}</td>
                      <td>{row.failedCount}</td>
                      <td>{row.pendingCount}</td>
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
      )}

      {tab === "transactions" && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Transactions by type</h2>
            {canExport && (
              <ReportExportButton kind="transactions" range={range} />
            )}
          </div>

          <ReportPanelState
            isLoading={transactions.isPending}
            isError={transactions.isError}
            label="the transaction report"
            onRetry={() => void transactions.refetch()}
          />

          {transactions.data && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Currency</th>
                    <th>Count</th>
                    <th>Volume</th>
                    <th>Fees</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.data.rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="pg-table-sub">
                        No transactions in this reporting window.
                      </td>
                    </tr>
                  )}
                  {transactions.data.rows.map((row) => (
                    <tr key={`${row.type}-${row.status}-${row.currency}`}>
                      <td className="pg-table-main">
                        <strong>{row.type}</strong>
                      </td>
                      <td>{row.status}</td>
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
          )}
        </section>
      )}

      {tab === "transfers" && (
        <TransfersReportPanel range={range} canExport={canExport} />
      )}

      {tab === "refunds" && (
        <RefundsReportPanel range={range} canExport={canExport} />
      )}

      {tab === "settlements" && (
        <SettlementsReportPanel range={range} canExport={canExport} />
      )}

      {tab === "wallets" && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Wallets</h2>
            {canExport && (
              <ReportExportButton kind="wallets" range={range} />
            )}
          </div>

          <ReportPanelState
            isLoading={wallets.isPending}
            isError={wallets.isError}
            label="the wallet report"
            onRetry={() => void wallets.refetch()}
          />

          {wallets.data && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th>Wallets</th>
                    <th>Active</th>
                    <th>Frozen</th>
                    <th>Balance</th>
                    <th>New</th>
                  </tr>
                </thead>
                <tbody>
                  {wallets.data.currencies.length === 0 && (
                    <tr>
                      <td colSpan={6} className="pg-table-sub">
                        No wallets recorded.
                      </td>
                    </tr>
                  )}
                  {wallets.data.currencies.map((row) => (
                    <tr key={row.currency}>
                      <td className="pg-table-main">
                        <strong>{row.currency}</strong>
                      </td>
                      <td>{row.total}</td>
                      <td>{row.active}</td>
                      <td>{row.frozen}</td>
                      <td className="pg-table-amount">
                        {formatMoney(row.balance, row.currency)}
                      </td>
                      <td>{row.createdInRange}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "customers" && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Customers</h2>
            {canExport && (
              <ReportExportButton kind="customers" range={range} />
            )}
          </div>

          <ReportPanelState
            isLoading={customers.isPending}
            isError={customers.isError}
            label="the customer report"
            onRetry={() => void customers.refetch()}
          />

          {customers.data && (
            <div className="pg-grid-2">
              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Total customers</dt>
                  <dd>{customers.data.summary.total}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>New in range</dt>
                  <dd>{customers.data.summary.newInRange}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Email verified</dt>
                  <dd>{customers.data.summary.verified}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Active</dt>
                  <dd>{customers.data.summary.active}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Suspended</dt>
                  <dd>{customers.data.summary.suspended}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Closed</dt>
                  <dd>{customers.data.summary.closed}</dd>
                </div>
              </dl>

              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>Role</th>
                      <th>Users</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.data.roles.map((row) => (
                      <tr key={row.role}>
                        <td className="pg-table-main">
                          <span className="pg-table-sub">
                            {roleLabels[row.role as UserRole] ?? row.role}
                          </span>
                        </td>
                        <td>{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">
            <Download size={16} strokeWidth={1.9} /> Exports
          </h2>
          <Users size={16} strokeWidth={1.8} />
        </div>
        <p className="pg-note">
          CSV exports contain the same live figures shown above and are
          recorded in the administrative audit log. The consolidated overview
          has no export kind; export its individual sections instead.
          {!canExport && " Your role can view reports but not export them."}
        </p>
        {canExport && (
          <div className="pg-toolbar">
            <ReportExportButton kind="financial" range={range} />
            <ReportExportButton kind="transactions" range={range} />
            <ReportExportButton kind="transfers" range={range} />
            <ReportExportButton kind="refunds" range={range} />
            <ReportExportButton kind="settlements" range={range} />
            <ReportExportButton kind="customers" range={range} />
            <ReportExportButton kind="wallets" range={range} />
          </div>
        )}
        <p className="pg-note">
          <Wallet size={14} strokeWidth={1.8} /> Balances and volumes are
          aggregated directly from the transactional tables.
        </p>
      </section>
    </>
  );
}

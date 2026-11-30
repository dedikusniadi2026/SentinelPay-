import { useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import { RuleForm } from "./admin-rule-form";
import {
  useCreateRule,
  useRuleSummary,
  useRules,
  useSetRuleActive,
  type RuleCurrency,
  type RuleInput,
  type RuleQuery,
  type RuleScope,
  type RuleTransactionType,
  type TransactionRule,
} from "./admin-rules-api";

const SCOPE_LABEL: Record<RuleScope, string> = {
  GLOBAL: "Global",
  CURRENCY: "Currency",
  TYPE: "Transaction type",
};

function stateOf(rule: TransactionRule): {
  label: string;
  tone: "positive" | "neutral" | "negative";
} {
  const now = Date.now();
  const from = new Date(rule.effectiveFrom).getTime();
  const to = rule.effectiveTo ? new Date(rule.effectiveTo).getTime() : null;

  if (!rule.active) return { label: "Inactive", tone: "neutral" };
  if (from > now) return { label: "Scheduled", tone: "neutral" };
  if (to !== null && to <= now) return { label: "Expired", tone: "negative" };

  return { label: "Enforcing", tone: "positive" };
}

function targetOf(rule: TransactionRule): string {
  if (rule.scope === "CURRENCY") return rule.currency ?? "—";
  if (rule.scope === "TYPE") return rule.transactionType ?? "—";

  return "All currencies";
}

function limit(value: string | null): string {
  return value === null ? "—" : value;
}

export function AdminRulesPage() {
  const { user } = useAuth();
  const canManage = can(user, "rules:manage");

  const [query, setQuery] = useState<RuleQuery>({ page: 1, pageSize: 25 });
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const summary = useRuleSummary();
  const rules = useRules(query);
  const createRule = useCreateRule();
  const setActive = useSetRuleActive();

  function applyFilter(patch: Partial<RuleQuery>) {
    setQuery((current) => ({ ...current, ...patch, page: 1 }));
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = search.trim();
    applyFilter({ q: term || undefined });
  }

  function handleCreate(input: RuleInput) {
    createRule.mutate(input, {
      onSuccess: () => {
        setShowCreate(false);
      },
    });
  }

  const statCards = [
    { label: "Total rules", value: summary.data?.total },
    { label: "Active", value: summary.data?.active },
    { label: "Scheduled", value: summary.data?.scheduled },
    { label: "Expired", value: summary.data?.expired },
  ];

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">RISK &amp; COMPLIANCE</p>
          <h1 className="sp-page-title">Transaction rules &amp; limits</h1>
          <p className="sp-page-description">
            Per-transaction, daily, monthly and per-customer limits evaluated
            inside the server transaction before funds move.
          </p>
        </div>
        {canManage && (
          <div className="pg-header-actions">
            <button
              type="button"
              className="sp-button sp-button--primary"
              onClick={() => setShowCreate((open) => !open)}
            >
              {showCreate ? (
                <X size={15} strokeWidth={2} />
              ) : (
                <Plus size={15} strokeWidth={2} />
              )}
              {showCreate ? "Close form" : "New rule"}
            </button>
          </div>
        )}
      </section>

      <section className="pg-stat-grid">
        {statCards.map(({ label, value }) => (
          <article key={label} className="pg-stat-card">
            <span className="pg-stat-icon pg-stat-icon--amber">
              <Gauge size={16} strokeWidth={1.9} />
            </span>
            <span className="pg-stat-label">{label}</span>
            <strong className="pg-stat-value">
              {summary.isPending ? "…" : (value ?? "—")}
            </strong>
          </article>
        ))}
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">
            <ShieldCheck size={16} strokeWidth={1.9} /> Enforcement
          </h2>
        </div>
        <p className="pg-note">
          {summary.data?.note ??
            "Rules are enforced server-side. The interface never authorizes or blocks a transaction on its own."}
        </p>
      </section>

      {showCreate && canManage && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Create rule</h2>
          </div>
          <RuleForm
            mode="create"
            submitLabel="Create rule"
            busy={createRule.isPending}
            includeActive
            onSubmit={handleCreate}
            onCancel={() => setShowCreate(false)}
          />
          {createRule.isError && (
            <p className="pg-feedback pg-feedback--error" role="alert">
              {getApiErrorMessage(createRule.error)}
            </p>
          )}
        </section>
      )}

      <div className="pg-toolbar">
        <form className="pg-search" onSubmit={submitSearch}>
          <Search size={15} strokeWidth={2} />
          <input
            className="pg-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search rule name"
            aria-label="Search rules"
          />
          <button type="submit" className="sp-button">
            Search
          </button>
        </form>

        <label className="pg-filter">
          <span className="pg-label">Scope</span>
          <select
            className="pg-select"
            value={query.scope ?? ""}
            onChange={(event) =>
              applyFilter({
                scope: (event.target.value || undefined) as
                  | RuleScope
                  | undefined,
              })
            }
          >
            <option value="">All scopes</option>
            <option value="GLOBAL">Global</option>
            <option value="CURRENCY">Currency</option>
            <option value="TYPE">Transaction type</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Currency</span>
          <select
            className="pg-select"
            value={query.currency ?? ""}
            onChange={(event) =>
              applyFilter({
                currency: (event.target.value || undefined) as
                  | RuleCurrency
                  | undefined,
              })
            }
          >
            <option value="">All currencies</option>
            <option value="IDR">IDR</option>
            <option value="USD">USD</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Type</span>
          <select
            className="pg-select"
            value={query.transactionType ?? ""}
            onChange={(event) =>
              applyFilter({
                transactionType: (event.target.value || undefined) as
                  | RuleTransactionType
                  | undefined,
              })
            }
          >
            <option value="">All types</option>
            <option value="TRANSFER">Transfer</option>
            <option value="DEPOSIT">Deposit</option>
            <option value="WITHDRAWAL">Withdrawal</option>
          </select>
        </label>

        <label className="pg-filter">
          <span className="pg-label">Status</span>
          <select
            className="pg-select"
            value={
              query.active === undefined ? "" : query.active ? "true" : "false"
            }
            onChange={(event) =>
              applyFilter({
                active:
                  event.target.value === ""
                    ? undefined
                    : event.target.value === "true",
              })
            }
          >
            <option value="">All</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </label>

        <button
          type="button"
          className="sp-button"
          onClick={() => void rules.refetch()}
          disabled={rules.isFetching}
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={rules.isFetching ? "sp-loading-icon" : undefined}
          />
          Refresh
        </button>
      </div>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Rules</h2>
          <span className="pg-note">{rules.total} total</span>
        </div>

        {rules.isLoading && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading rules…</span>
          </div>
        )}

        {rules.isError && (
          <div className="pg-empty">
            <AlertCircle size={22} strokeWidth={1.7} />
            <strong>Unable to load rules</strong>
            <button
              type="button"
              className="sp-button"
              onClick={() => void rules.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!rules.isLoading && !rules.isError && rules.items.length === 0 && (
          <div className="pg-empty">
            <ShieldCheck size={22} strokeWidth={1.7} />
            <strong>No transaction rules match these filters</strong>
            <span>Create a rule to start enforcing limits server-side.</span>
          </div>
        )}

        {rules.items.length > 0 && (
          <>
            <div className="pg-table-wrap">
              <table className="pg-table">
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Scope</th>
                    <th>Target</th>
                    <th>Per transaction</th>
                    <th>Daily / monthly</th>
                    <th>Per customer</th>
                    <th>Effective</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rules.items.map((rule) => {
                    const state = stateOf(rule);

                    return (
                      <tr key={rule.id}>
                        <td className="pg-table-main">
                          <Link
                            className="sp-text-link"
                            to={`/admin/rules/${rule.id}`}
                          >
                            {rule.name}
                          </Link>
                          {rule.description && (
                            <span className="pg-table-sub">
                              {rule.description}
                            </span>
                          )}
                        </td>
                        <td>{SCOPE_LABEL[rule.scope]}</td>
                        <td>{targetOf(rule)}</td>
                        <td>
                          {limit(rule.minAmount)} – {limit(rule.maxAmount)}
                        </td>
                        <td>
                          {limit(rule.dailyLimit)} / {limit(rule.monthlyLimit)}
                        </td>
                        <td>{limit(rule.perUserDailyLimit)}</td>
                        <td>
                          {formatAdminDate(rule.effectiveFrom)}
                          {rule.effectiveTo && (
                            <span className="pg-table-sub">
                              until {formatAdminDate(rule.effectiveTo)}
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`pg-badge pg-badge--${state.tone}`}
                          >
                            {state.label}
                          </span>
                        </td>
                        <td>{rule.priority}</td>
                        <td>
                          {canManage ? (
                            <button
                              type="button"
                              className="sp-button"
                              disabled={
                                setActive.isPending &&
                                setActive.variables?.id === rule.id
                              }
                              onClick={() =>
                                setActive.mutate({
                                  id: rule.id,
                                  active: !rule.active,
                                })
                              }
                            >
                              {rule.active ? "Deactivate" : "Activate"}
                            </button>
                          ) : (
                            <Link
                              className="sp-text-link"
                              to={`/admin/rules/${rule.id}`}
                            >
                              View
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              className="pg-header-actions"
              role="navigation"
              aria-label="Rules pagination"
            >
              <button
                type="button"
                className="sp-button"
                onClick={() =>
                  setQuery((current) => ({
                    ...current,
                    page: Math.max(1, (current.page ?? 1) - 1),
                  }))
                }
                disabled={rules.page <= 1 || rules.isFetching}
              >
                <ChevronLeft size={15} strokeWidth={2} />
                Previous
              </button>
              <span className="pg-note">
                Page {rules.page} of {rules.totalPages} · {rules.total} rules
              </span>
              <button
                type="button"
                className="sp-button"
                onClick={() =>
                  setQuery((current) => ({
                    ...current,
                    page: Math.min(rules.totalPages, (current.page ?? 1) + 1),
                  }))
                }
                disabled={rules.page >= rules.totalPages || rules.isFetching}
              >
                Next
                <ChevronRight size={15} strokeWidth={2} />
              </button>
            </div>
          </>
        )}

        {setActive.isError && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            {getApiErrorMessage(setActive.error)}
          </p>
        )}
      </section>

      <p className="pg-helper">
        Limits use decimal strings and integer minor units. Volumes above a
        ceiling are rejected by the API, not hidden here.{" "}
        {summary.data?.generatedAt &&
          `Summary generated ${formatAdminDate(summary.data.generatedAt)}.`}
      </p>
    </>
  );
}

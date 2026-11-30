import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  History,
  RefreshCw,
  Save,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import { RuleForm } from "./admin-rule-form";
import {
  useRuleDetail,
  useSetRuleActive,
  useUpdateRule,
  type RuleInput,
} from "./admin-rules-api";

function formatHistoryValue(value: Record<string, unknown> | null): string {
  if (!value) return "—";

  const entries = Object.entries(value).filter(
    ([key]) => key !== "history" && key !== "updatedAt",
  );

  if (entries.length === 0) return "—";

  return entries
    .map(([key, entry]) => `${key}: ${String(entry ?? "—")}`)
    .join(", ");
}

export function AdminRuleDetailPage() {
  const { ruleId } = useParams();
  const { user } = useAuth();
  const canManage = can(user, "rules:manage");
  const [editing, setEditing] = useState(false);

  const detail = useRuleDetail(ruleId);
  const update = useUpdateRule();
  const setActive = useSetRuleActive();
  const rule = detail.data?.rule;

  function handleUpdate(input: RuleInput) {
    if (!ruleId) return;

    update.mutate(
      { id: ruleId, input },
      { onSuccess: () => setEditing(false) },
    );
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <Link className="sp-text-link" to="/admin/rules">
            <ArrowLeft size={14} strokeWidth={2} /> Back to rules
          </Link>
          <p className="sp-eyebrow">RISK &amp; COMPLIANCE</p>
          <h1 className="sp-page-title">{rule?.name ?? "Rule detail"}</h1>
          <p className="sp-page-description">
            {rule?.description ||
              "Server-enforced transaction limits and their change history."}
          </p>
        </div>
        {rule && canManage && (
          <div className="pg-header-actions">
            <button
              type="button"
              className="sp-button"
              onClick={() => setEditing((open) => !open)}
            >
              {editing ? "Close editor" : "Edit rule"}
            </button>
            <button
              type="button"
              className="sp-button"
              disabled={setActive.isPending}
              onClick={() =>
                setActive.mutate({ id: rule.id, active: !rule.active })
              }
            >
              {rule.active ? "Deactivate" : "Activate"}
            </button>
          </div>
        )}
      </section>

      {detail.isPending && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading rule…</span>
        </div>
      )}

      {detail.isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load this rule</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void detail.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {rule && (
        <>
          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Rule configuration</h2>
              <span
                className={`pg-badge pg-badge--${
                  rule.active ? "positive" : "neutral"
                }`}
              >
                {rule.active ? "Active" : "Inactive"}
              </span>
            </div>

            <dl className="pg-detail-list">
              <div className="pg-detail-row">
                <dt>Scope</dt>
                <dd>
                  {rule.scope}
                  {rule.scope === "CURRENCY" && ` · ${rule.currency}`}
                  {rule.scope === "TYPE" && ` · ${rule.transactionType}`}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Priority</dt>
                <dd>{rule.priority}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Minimum per transaction</dt>
                <dd>{rule.minAmount ?? "Unrestricted"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Maximum per transaction</dt>
                <dd>{rule.maxAmount ?? "Unrestricted"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Platform daily ceiling</dt>
                <dd>{rule.dailyLimit ?? "Unrestricted"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Platform monthly ceiling</dt>
                <dd>{rule.monthlyLimit ?? "Unrestricted"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Per-customer daily ceiling</dt>
                <dd>{rule.perUserDailyLimit ?? "Unrestricted"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Effective from</dt>
                <dd>{formatAdminDate(rule.effectiveFrom)}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Effective to</dt>
                <dd>
                  {rule.effectiveTo
                    ? formatAdminDate(rule.effectiveTo)
                    : "Open-ended"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Last updated</dt>
                <dd>{formatAdminDate(rule.updatedAt)}</dd>
              </div>
            </dl>

            <p className="pg-note">
              Limits are checked inside the transactional write path. This
              screen records policy only; it cannot release a blocked
              transaction.
            </p>
          </section>

          {editing && canManage && (
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">
                  <Save size={16} strokeWidth={1.9} /> Edit rule
                </h2>
              </div>
              <RuleForm
                mode="update"
                initial={rule}
                submitLabel="Save changes"
                busy={update.isPending}
                onSubmit={handleUpdate}
                onCancel={() => setEditing(false)}
              />
              {update.isError && (
                <p className="pg-feedback pg-feedback--error" role="alert">
                  {getApiErrorMessage(update.error)}
                </p>
              )}
            </section>
          )}

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <History size={16} strokeWidth={1.9} /> Change history
              </h2>
              <span className="pg-note">
                {detail.data?.history.length ?? 0} entries
              </span>
            </div>

            {detail.data && detail.data.history.length === 0 && (
              <div className="pg-empty pg-empty--compact">
                <History size={18} strokeWidth={1.8} />
                <span>No changes recorded yet.</span>
              </div>
            )}

            {detail.data && detail.data.history.length > 0 && (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Action</th>
                      <th>By</th>
                      <th>Before</th>
                      <th>After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.history.map((entry) => (
                      <tr key={entry.id}>
                        <td>{formatAdminDate(entry.createdAt)}</td>
                        <td className="pg-table-main">
                          {entry.action.replaceAll("_", " ")}
                        </td>
                        <td>{entry.actorEmail ?? "system"}</td>
                        <td className="pg-table-sub">
                          {formatHistoryValue(entry.before)}
                        </td>
                        <td className="pg-table-sub">
                          {formatHistoryValue(entry.after)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {setActive.isError && (
            <p className="pg-feedback pg-feedback--error" role="alert">
              {getApiErrorMessage(setActive.error)}
            </p>
          )}
        </>
      )}
    </>
  );
}

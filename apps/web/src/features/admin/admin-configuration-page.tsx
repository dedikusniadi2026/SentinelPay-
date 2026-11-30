import { useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Check,
  LockKeyhole,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import {
  useConfigurationCatalog,
  useConfigurationHistory,
  useUpdateConfiguration,
  type ConfigurationHistoryQuery,
  type ConfigurationSetting,
  type SettingCategory,
} from "./admin-configuration-api";

type CategoryFilter = "ALL" | SettingCategory;

const CATEGORIES: CategoryFilter[] = [
  "ALL",
  "GENERAL",
  "SECURITY",
  "SESSION",
  "NOTIFICATIONS",
  "OPERATIONS",
  "INTEGRATIONS",
];

function displayValue(setting: ConfigurationSetting): string {
  if (setting.masked) return "••••••••";

  if (typeof setting.value === "boolean") {
    return setting.value ? "Enabled" : "Disabled";
  }

  if (setting.value === null || setting.value === undefined) return "—";

  return String(setting.value);
}

function historyValue(value: unknown): string {
  if (value === null || value === undefined) return "—";

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

export function AdminConfigurationPage() {
  const { user } = useAuth();
  const canManage = can(user, "settings:manage");

  const [category, setCategory] = useState<CategoryFilter>("ALL");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftBoolean, setDraftBoolean] = useState(false);
  const [historyQuery, setHistoryQuery] = useState<ConfigurationHistoryQuery>({
    page: 1,
    pageSize: 10,
  });
  const [historyKey, setHistoryKey] = useState("");

  const catalog = useConfigurationCatalog();
  const history = useConfigurationHistory(historyQuery);
  const update = useUpdateConfiguration();

  const settings = (catalog.data ?? []).filter(
    (setting) => category === "ALL" || setting.category === category,
  );

  function startEdit(setting: ConfigurationSetting) {
    setEditingKey(setting.key);

    if (setting.type === "boolean") {
      setDraftBoolean(Boolean(setting.value));
      setDraftText("");
    } else {
      setDraftText(
        setting.value === null || setting.value === undefined
          ? ""
          : String(setting.value),
      );
      setDraftBoolean(false);
    }
  }

  function cancelEdit() {
    setEditingKey(null);
    setDraftText("");
  }

  function save(setting: ConfigurationSetting) {
    let value: string | number | boolean;

    if (setting.type === "boolean") {
      value = draftBoolean;
    } else if (setting.type === "integer") {
      value = Number(draftText);
    } else {
      value = draftText.trim();
    }

    update.mutate(
      { key: setting.key, value },
      { onSuccess: () => cancelEdit() },
    );
  }

  function submitHistoryKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = historyKey.trim();
    setHistoryQuery((current) => ({
      ...current,
      key: term || undefined,
      page: 1,
    }));
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">PLATFORM OPERATIONS</p>
          <h1 className="sp-page-title">System configuration</h1>
          <p className="sp-page-description">
            Allow-listed runtime and advisory settings. Secrets stay in the
            deployment environment and are never shown or editable here.
          </p>
        </div>
        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => {
              void catalog.refetch();
              void history.refetch();
            }}
          >
            <RefreshCw size={14} strokeWidth={2} />
            Refresh
          </button>
        </div>
      </section>

      <div className="pg-toolbar" role="tablist" aria-label="Configuration categories">
        {CATEGORIES.map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={category === option}
            className={`pg-tab${category === option ? " is-active" : ""}`}
            onClick={() => setCategory(option)}
          >
            {option === "ALL" ? "All" : option}
          </button>
        ))}
      </div>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">
            <SlidersHorizontal size={16} strokeWidth={1.9} /> Settings
          </h2>
          <span className="pg-note">{settings.length} entries</span>
        </div>

        {catalog.isPending && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading configuration…</span>
          </div>
        )}

        {catalog.isError && (
          <div className="pg-empty">
            <AlertCircle size={22} strokeWidth={1.7} />
            <strong>Unable to load configuration</strong>
            <button
              type="button"
              className="sp-button"
              onClick={() => void catalog.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!catalog.isPending && !catalog.isError && settings.length === 0 && (
          <div className="pg-empty">
            <SlidersHorizontal size={22} strokeWidth={1.7} />
            <strong>No settings in this category</strong>
          </div>
        )}

        {settings.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Setting</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Value</th>
                  <th>Application</th>
                  <th>Last updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {settings.map((setting) => {
                  const editing = editingKey === setting.key;
                  const busy =
                    update.isPending && update.variables?.key === setting.key;

                  return (
                    <tr key={setting.key}>
                      <td className="pg-table-main">
                        <code>{setting.key}</code>
                        {setting.description && (
                          <span className="pg-table-sub">
                            {setting.description}
                          </span>
                        )}
                      </td>
                      <td>{setting.category}</td>
                      <td>{setting.type ?? "—"}</td>
                      <td>
                        {editing && canManage ? (
                          setting.type === "boolean" ? (
                            <label className="pg-check-row">
                              <input
                                type="checkbox"
                                checked={draftBoolean}
                                onChange={(event) =>
                                  setDraftBoolean(event.target.checked)
                                }
                              />
                              <span>{draftBoolean ? "Enabled" : "Disabled"}</span>
                            </label>
                          ) : (
                            <input
                              className="pg-input"
                              type={
                                setting.type === "integer" ? "number" : "text"
                              }
                              inputMode={
                                setting.type === "money" ? "decimal" : undefined
                              }
                              value={draftText}
                              onChange={(event) =>
                                setDraftText(event.target.value)
                              }
                              aria-label={`New value for ${setting.key}`}
                            />
                          )
                        ) : setting.masked ? (
                          <span className="pg-note">
                            <LockKeyhole size={13} strokeWidth={1.9} />{" "}
                            {displayValue(setting)}
                          </span>
                        ) : (
                          displayValue(setting)
                        )}
                      </td>
                      <td>
                        <span
                          className={`pg-badge pg-badge--${
                            setting.applied === "runtime"
                              ? "positive"
                              : "neutral"
                          }`}
                        >
                          {setting.applied}
                        </span>
                      </td>
                      <td>
                        {formatAdminDate(setting.updatedAt)}
                        {setting.updatedByEmail && (
                          <span className="pg-table-sub">
                            {setting.updatedByEmail}
                          </span>
                        )}
                      </td>
                      <td>
                        {!setting.editable ? (
                          <span className="pg-table-sub">Managed externally</span>
                        ) : editing ? (
                          <div className="pg-header-actions">
                            <button
                              type="button"
                              className="sp-button sp-button--primary"
                              disabled={busy}
                              onClick={() => save(setting)}
                            >
                              <Check size={14} strokeWidth={2} />
                              {busy ? "Saving…" : "Save"}
                            </button>
                            <button
                              type="button"
                              className="sp-button"
                              onClick={cancelEdit}
                            >
                              <X size={14} strokeWidth={2} />
                              Cancel
                            </button>
                          </div>
                        ) : canManage ? (
                          <button
                            type="button"
                            className="sp-button"
                            onClick={() => startEdit(setting)}
                          >
                            <Pencil size={14} strokeWidth={2} />
                            Edit
                          </button>
                        ) : (
                          <span className="pg-table-sub">Read only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {update.isError && (
          <p className="pg-feedback pg-feedback--error" role="alert">
            {getApiErrorMessage(update.error)}
          </p>
        )}

        <p className="pg-note">
          Runtime values apply to checks the API already performs. Advisory
          values record intent only and do not reconfigure the deployment.
          Arbitrary environment variables cannot be changed from this console.
        </p>
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Change history</h2>
          <form className="pg-search" onSubmit={submitHistoryKey}>
            <input
              className="pg-input"
              value={historyKey}
              onChange={(event) => setHistoryKey(event.target.value)}
              placeholder="Filter by setting key"
              aria-label="Filter configuration history by key"
            />
            <button type="submit" className="sp-button">
              Filter
            </button>
          </form>
        </div>

        {history.isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading history…</span>
          </div>
        )}

        {history.isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={18} strokeWidth={1.8} />
            <span>Unable to load configuration history.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void history.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!history.isLoading && !history.isError && history.items.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <SlidersHorizontal size={18} strokeWidth={1.8} />
            <span>No configuration changes recorded.</span>
          </div>
        )}

        {history.items.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Setting</th>
                  <th>Previous</th>
                  <th>New</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatAdminDate(entry.createdAt)}</td>
                    <td className="pg-table-main">
                      <code>{entry.configKey}</code>
                    </td>
                    <td className="pg-table-sub">
                      {historyValue(entry.previousValue)}
                    </td>
                    <td className="pg-table-sub">
                      {historyValue(entry.newValue)}
                    </td>
                    <td>{entry.actorEmail ?? "system"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {history.items.length > 0 && (
          <div
            className="pg-header-actions"
            role="navigation"
            aria-label="Configuration history pagination"
          >
            <button
              type="button"
              className="sp-button"
              disabled={history.page <= 1 || history.isFetching}
              onClick={() =>
                setHistoryQuery((current) => ({
                  ...current,
                  page: Math.max(1, (current.page ?? 1) - 1),
                }))
              }
            >
              <ChevronLeft size={15} strokeWidth={2} />
              Previous
            </button>
            <span className="pg-note">
              Page {history.page} of {history.totalPages} · {history.total}{" "}
              changes
            </span>
            <button
              type="button"
              className="sp-button"
              disabled={
                history.page >= history.totalPages || history.isFetching
              }
              onClick={() =>
                setHistoryQuery((current) => ({
                  ...current,
                  page: Math.min(
                    history.totalPages,
                    (current.page ?? 1) + 1,
                  ),
                }))
              }
            >
              Next
              <ChevronRight size={15} strokeWidth={2} />
            </button>
          </div>
        )}
      </section>
    </>
  );
}

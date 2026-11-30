import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Save,
  ShieldAlert,
  Webhook,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import {
  useProvider,
  useProviderEvents,
  useUpdateProvider,
  type ProviderEnvironment,
  type ProviderEventQuery,
  type ProviderEventStatus,
  type ProviderStatus,
  type UpdateProviderInput,
} from "./admin-integrations-api";

const STATUSES: ProviderStatus[] = [
  "NOT_CONFIGURED",
  "ACTIVE",
  "DEGRADED",
  "DISABLED",
];

const EVENT_STATUSES: ProviderEventStatus[] = [
  "RECEIVED",
  "PROCESSED",
  "IGNORED",
  "FAILED",
];

export function AdminIntegrationDetailPage() {
  const { providerId } = useParams();
  const { user } = useAuth();
  const canManage = can(user, "integrations:manage");

  const provider = useProvider(providerId);
  const [eventQuery, setEventQuery] = useState<ProviderEventQuery>({
    page: 1,
    pageSize: 20,
  });
  const events = useProviderEvents(providerId, eventQuery);
  const update = useUpdateProvider();

  const [name, setName] = useState("");
  const [environment, setEnvironment] =
    useState<ProviderEnvironment>("SANDBOX");
  const [status, setStatus] = useState<ProviderStatus>("NOT_CONFIGURED");
  const [credentialReference, setCredentialReference] = useState("");
  const [webhookPath, setWebhookPath] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const data = provider.data;

  if (data && loadedFor !== data.id) {
    setLoadedFor(data.id);
    setName(data.name);
    setEnvironment(data.environment);
    setStatus(data.status);
    setCredentialReference(data.credentialReference ?? "");
    setWebhookPath(data.webhookPath ?? "");
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!providerId) return;

    const input: UpdateProviderInput = {
      name: name.trim(),
      environment,
      status,
      credentialReference: credentialReference.trim(),
      webhookPath: webhookPath.trim(),
    };

    update.mutate({ id: providerId, input });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <Link className="sp-text-link" to="/admin/integrations">
            <ArrowLeft size={14} strokeWidth={2} /> Back to integrations
          </Link>
          <p className="sp-eyebrow">PLATFORM OPERATIONS</p>
          <h1 className="sp-page-title">{data?.name ?? "Provider detail"}</h1>
          <p className="sp-page-description">
            {data
              ? `${data.code} · ${data.kind} · ${data.environment}`
              : "Provider definition and received webhook events."}
          </p>
        </div>
      </section>

      {provider.isPending && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading provider…</span>
        </div>
      )}

      {provider.isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load this provider</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void provider.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {data && (
        <>
          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">Definition</h2>
              <span className="pg-badge pg-badge--negative">
                Connectivity unverified
              </span>
            </div>

            <dl className="pg-detail-list">
              <div className="pg-detail-row">
                <dt>Code</dt>
                <dd>
                  <code>{data.code}</code>
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Integration</dt>
                <dd>
                  {data.integration === "INTERNAL_LEDGER_SIMULATOR"
                    ? "Internal ledger simulator"
                    : "No adapter implemented"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Credential variable</dt>
                <dd>
                  {data.credentialReference ? (
                    <>
                      <code>{data.credentialReference}</code>{" "}
                      <span
                        className={`pg-badge pg-badge--${
                          data.credentialConfigured ? "positive" : "negative"
                        }`}
                      >
                        {data.credentialConfigured
                          ? "Environment value present"
                          : "Environment value missing"}
                      </span>
                    </>
                  ) : (
                    "None"
                  )}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Webhook path</dt>
                <dd>{data.webhookPath ?? "Not declared"}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Settlement batches</dt>
                <dd>{data.settlementCount}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Webhook events</dt>
                <dd>{data.webhookEventCount}</dd>
              </div>
              <div className="pg-detail-row">
                <dt>Last webhook</dt>
                <dd>
                  {data.lastWebhookAt
                    ? formatAdminDate(data.lastWebhookAt)
                    : "None received"}
                </dd>
              </div>
              <div className="pg-detail-row">
                <dt>Updated</dt>
                <dd>{formatAdminDate(data.updatedAt)}</dd>
              </div>
            </dl>

            <p className="pg-note">
              <ShieldAlert size={14} strokeWidth={1.8} /> {data.note}
            </p>
          </section>

          {canManage && (
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">
                  <Save size={16} strokeWidth={1.9} /> Update definition
                </h2>
              </div>

              <form className="pg-form" onSubmit={save}>
                <div className="pg-form-row">
                  <div className="pg-field">
                    <label className="pg-label" htmlFor="edit-name">
                      Display name
                    </label>
                    <input
                      id="edit-name"
                      className="pg-input"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="pg-field">
                    <label className="pg-label" htmlFor="edit-environment">
                      Environment
                    </label>
                    <select
                      id="edit-environment"
                      className="pg-select"
                      value={environment}
                      onChange={(event) =>
                        setEnvironment(
                          event.target.value as ProviderEnvironment,
                        )
                      }
                    >
                      <option value="SANDBOX">Sandbox</option>
                      <option value="PRODUCTION">Production</option>
                    </select>
                  </div>
                  <div className="pg-field">
                    <label className="pg-label" htmlFor="edit-status">
                      Declared status
                    </label>
                    <select
                      id="edit-status"
                      className="pg-select"
                      value={status}
                      onChange={(event) =>
                        setStatus(event.target.value as ProviderStatus)
                      }
                    >
                      {STATUSES.map((option) => (
                        <option key={option} value={option}>
                          {option.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pg-form-row">
                  <div className="pg-field">
                    <label className="pg-label" htmlFor="edit-credential">
                      Credential environment variable
                    </label>
                    <input
                      id="edit-credential"
                      className="pg-input"
                      value={credentialReference}
                      onChange={(event) =>
                        setCredentialReference(event.target.value)
                      }
                      placeholder="PROVIDER_BANK_API_KEY"
                    />
                    <span className="pg-helper">
                      Leave blank to clear. The secret value is never stored.
                    </span>
                  </div>
                  <div className="pg-field">
                    <label className="pg-label" htmlFor="edit-webhook">
                      Webhook path
                    </label>
                    <input
                      id="edit-webhook"
                      className="pg-input"
                      value={webhookPath}
                      onChange={(event) => setWebhookPath(event.target.value)}
                      placeholder="/webhooks/provider"
                    />
                  </div>
                </div>

                <div className="pg-panel-actions">
                  <button
                    type="submit"
                    className="sp-button sp-button--primary"
                    disabled={update.isPending}
                  >
                    <Save size={14} strokeWidth={2} />
                    {update.isPending ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </form>

              {update.isError && (
                <p className="pg-feedback pg-feedback--error" role="alert">
                  {getApiErrorMessage(update.error)}
                </p>
              )}

              <p className="pg-note">
                Changing the declared status does not open a connection. A
                production provider still requires a real adapter and verified
                credentials outside this console.
              </p>
            </section>
          )}

          <section className="pg-panel">
            <div className="pg-panel-head">
              <h2 className="pg-panel-title">
                <Webhook size={16} strokeWidth={1.9} /> Webhook events
              </h2>
              <label className="pg-filter">
                <span className="pg-label">Status</span>
                <select
                  className="pg-select"
                  value={eventQuery.status ?? ""}
                  onChange={(event) =>
                    setEventQuery((current) => ({
                      ...current,
                      status: (event.target.value || undefined) as
                        | ProviderEventStatus
                        | undefined,
                      page: 1,
                    }))
                  }
                >
                  <option value="">All statuses</option>
                  {EVENT_STATUSES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {events.isLoading && (
              <div className="pg-empty pg-empty--compact">
                <RefreshCw size={18} className="sp-loading-icon" />
                <span>Loading webhook events…</span>
              </div>
            )}

            {events.isError && (
              <div className="pg-empty pg-empty--compact">
                <AlertCircle size={18} strokeWidth={1.8} />
                <span>Unable to load webhook events.</span>
                <button
                  type="button"
                  className="sp-button"
                  onClick={() => void events.refetch()}
                >
                  Try again
                </button>
              </div>
            )}

            {!events.isLoading &&
              !events.isError &&
              events.items.length === 0 && (
                <div className="pg-empty pg-empty--compact">
                  <Webhook size={18} strokeWidth={1.8} />
                  <span>No webhook events received for this provider.</span>
                </div>
              )}

            {events.items.length > 0 && (
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th>Received</th>
                      <th>Event ID</th>
                      <th>Type</th>
                      <th>Signature</th>
                      <th>Status</th>
                      <th>Processed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.items.map((event) => (
                      <tr key={event.id}>
                        <td>{formatAdminDate(event.receivedAt)}</td>
                        <td className="pg-table-main">
                          <code>{event.providerEventId}</code>
                        </td>
                        <td>{event.eventType}</td>
                        <td>
                          <span
                            className={`pg-badge pg-badge--${
                              event.signatureVerified
                                ? "positive"
                                : "negative"
                            }`}
                          >
                            {event.signatureVerified
                              ? "Verified"
                              : "Not verified"}
                          </span>
                        </td>
                        <td>{event.status}</td>
                        <td>
                          {event.processedAt
                            ? formatAdminDate(event.processedAt)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {events.items.length > 0 && (
              <div
                className="pg-header-actions"
                role="navigation"
                aria-label="Webhook event pagination"
              >
                <button
                  type="button"
                  className="sp-button"
                  disabled={events.page <= 1 || events.isFetching}
                  onClick={() =>
                    setEventQuery((current) => ({
                      ...current,
                      page: Math.max(1, (current.page ?? 1) - 1),
                    }))
                  }
                >
                  <ChevronLeft size={15} strokeWidth={2} />
                  Previous
                </button>
                <span className="pg-note">
                  Page {events.page} of {events.totalPages} · {events.total}{" "}
                  events
                </span>
                <button
                  type="button"
                  className="sp-button"
                  disabled={
                    events.page >= events.totalPages || events.isFetching
                  }
                  onClick={() =>
                    setEventQuery((current) => ({
                      ...current,
                      page: Math.min(
                        events.totalPages,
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
      )}
    </>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  Landmark,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import { formatAdminDate } from "./admin-format";
import {
  useCreateProvider,
  useProviders,
  type CreateProviderInput,
  type ProviderEnvironment,
  type ProviderKind,
  type ProviderStatus,
} from "./admin-integrations-api";

const STATUS_TONE: Record<ProviderStatus, string> = {
  ACTIVE: "positive",
  DEGRADED: "negative",
  DISABLED: "neutral",
  NOT_CONFIGURED: "neutral",
};

const KINDS: ProviderKind[] = ["BANK", "EWALLET", "CARD", "AGGREGATOR"];

export function AdminIntegrationsPage() {
  const { user } = useAuth();
  const canManage = can(user, "integrations:manage");
  const providers = useProviders();
  const createProvider = useCreateProvider();

  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProviderKind>("BANK");
  const [environment, setEnvironment] =
    useState<ProviderEnvironment>("SANDBOX");
  const [credentialReference, setCredentialReference] = useState("");
  const [webhookPath, setWebhookPath] = useState("");

  function resetForm() {
    setCode("");
    setName("");
    setKind("BANK");
    setEnvironment("SANDBOX");
    setCredentialReference("");
    setWebhookPath("");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const input: CreateProviderInput = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      kind,
      environment,
    };

    if (credentialReference.trim()) {
      input.credentialReference = credentialReference.trim();
    }

    if (webhookPath.trim()) {
      input.webhookPath = webhookPath.trim();
    }

    createProvider.mutate(input, {
      onSuccess: () => {
        setShowForm(false);
        resetForm();
      },
    });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">PLATFORM OPERATIONS</p>
          <h1 className="sp-page-title">Bank &amp; payment integrations</h1>
          <p className="sp-page-description">
            Provider registry, declared status and received webhook events.
            Registration does not connect a provider; only the internal ledger
            simulator is implemented.
          </p>
        </div>
        {canManage && (
          <div className="pg-header-actions">
            <button
              type="button"
              className="sp-button sp-button--primary"
              onClick={() => setShowForm((open) => !open)}
            >
              {showForm ? (
                <X size={15} strokeWidth={2} />
              ) : (
                <Plus size={15} strokeWidth={2} />
              )}
              {showForm ? "Close form" : "Register provider"}
            </button>
          </div>
        )}
      </section>

      {showForm && canManage && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Register provider definition</h2>
          </div>

          <form className="pg-form" onSubmit={submit}>
            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-code">
                  Code
                </label>
                <input
                  id="provider-code"
                  className="pg-input"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="BANK_SANDBOX"
                  pattern="[A-Z][A-Z0-9_]{2,39}"
                  title="Uppercase letters, digits and underscores"
                  required
                />
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-name">
                  Display name
                </label>
                <input
                  id="provider-name"
                  className="pg-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-kind">
                  Kind
                </label>
                <select
                  id="provider-kind"
                  className="pg-select"
                  value={kind}
                  onChange={(event) =>
                    setKind(event.target.value as ProviderKind)
                  }
                >
                  {KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-env">
                  Environment
                </label>
                <select
                  id="provider-env"
                  className="pg-select"
                  value={environment}
                  onChange={(event) =>
                    setEnvironment(event.target.value as ProviderEnvironment)
                  }
                >
                  <option value="SANDBOX">Sandbox</option>
                  <option value="PRODUCTION">Production</option>
                </select>
              </div>
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-credential">
                  Credential environment variable
                </label>
                <input
                  id="provider-credential"
                  className="pg-input"
                  value={credentialReference}
                  onChange={(event) =>
                    setCredentialReference(event.target.value)
                  }
                  placeholder="PROVIDER_BANK_API_KEY"
                />
                <span className="pg-helper">
                  Name only. Values are never stored or displayed.
                </span>
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="provider-webhook">
                  Webhook path
                </label>
                <input
                  id="provider-webhook"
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
                disabled={createProvider.isPending}
              >
                <Plus size={14} strokeWidth={2} />
                {createProvider.isPending ? "Registering…" : "Register"}
              </button>
            </div>
          </form>

          {createProvider.isError && (
            <p className="pg-feedback pg-feedback--error" role="alert">
              {getApiErrorMessage(createProvider.error)}
            </p>
          )}
        </section>
      )}

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">
            <Landmark size={16} strokeWidth={1.9} /> Providers
          </h2>
          <button
            type="button"
            className="sp-button"
            onClick={() => void providers.refetch()}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={providers.isFetching ? "sp-loading-icon" : undefined}
            />
            Refresh
          </button>
        </div>

        {providers.isPending && (
          <div className="pg-empty">
            <RefreshCw size={20} className="sp-loading-icon" />
            <span>Loading providers…</span>
          </div>
        )}

        {providers.isError && (
          <div className="pg-empty">
            <AlertCircle size={22} strokeWidth={1.7} />
            <strong>Unable to load providers</strong>
            <button
              type="button"
              className="sp-button"
              onClick={() => void providers.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {providers.data && providers.data.providers.length === 0 && (
          <div className="pg-empty">
            <Landmark size={22} strokeWidth={1.7} />
            <strong>No providers registered</strong>
            <span>
              The ledger simulator is seeded by migration; external providers
              must be registered explicitly.
            </span>
          </div>
        )}

        {providers.data && providers.data.providers.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Kind</th>
                  <th>Environment</th>
                  <th>Declared status</th>
                  <th>Integration</th>
                  <th>Credential</th>
                  <th>Verified</th>
                  <th>Settlements</th>
                  <th>Webhooks</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {providers.data.providers.map((provider) => (
                  <tr key={provider.id}>
                    <td className="pg-table-main">
                      <Link
                        className="sp-text-link"
                        to={`/admin/integrations/${provider.id}`}
                      >
                        {provider.name}
                      </Link>
                      <span className="pg-table-sub">{provider.code}</span>
                    </td>
                    <td>{provider.kind}</td>
                    <td>{provider.environment}</td>
                    <td>
                      <span
                        className={`pg-badge pg-badge--${
                          STATUS_TONE[provider.status]
                        }`}
                      >
                        {provider.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>
                      <span className="pg-badge pg-badge--neutral">
                        {provider.integration === "INTERNAL_LEDGER_SIMULATOR"
                          ? "Ledger simulator"
                          : "Not implemented"}
                      </span>
                    </td>
                    <td>
                      {provider.credentialReference ? (
                        provider.credentialConfigured ? (
                          <span className="pg-badge pg-badge--positive">
                            Env present
                          </span>
                        ) : (
                          <span className="pg-badge pg-badge--negative">
                            Env missing
                          </span>
                        )
                      ) : (
                        <span className="pg-table-sub">None</span>
                      )}
                    </td>
                    <td>
                      <span className="pg-badge pg-badge--negative">
                        Unverified
                      </span>
                    </td>
                    <td>{provider.settlementCount}</td>
                    <td>
                      {provider.webhookEventCount}
                      {provider.lastWebhookAt && (
                        <span className="pg-table-sub">
                          {formatAdminDate(provider.lastWebhookAt)}
                        </span>
                      )}
                    </td>
                    <td>
                      <Link
                        className="sp-text-link"
                        to={`/admin/integrations/${provider.id}`}
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="pg-note">
          <ShieldAlert size={14} strokeWidth={1.8} /> Declared status is an
          administrative label. It is not a connectivity check, and no money is
          moved through any provider from this console.
        </p>
      </section>
    </>
  );
}

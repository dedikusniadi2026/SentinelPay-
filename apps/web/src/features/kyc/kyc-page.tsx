import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { getApiErrorMessage } from "../../lib/errors";
import {
  useKyc,
  useSubmitKyc,
  type KycDocumentType,
  type KycStatus,
} from "./kyc-api";
import "../shared/pages.css";

const statusMeta: Record<
  KycStatus,
  {
    label: string;
    tone: "positive" | "negative" | "neutral";
    icon: typeof CheckCircle2;
  }
> = {
  NOT_STARTED: {
    label: "Not started",
    tone: "neutral",
    icon: FileCheck2,
  },
  PENDING: { label: "Pending review", tone: "neutral", icon: Clock },
  APPROVED: {
    label: "Approved",
    tone: "positive",
    icon: CheckCircle2,
  },
  REJECTED: { label: "Rejected", tone: "negative", icon: XCircle },
  EXPIRED: { label: "Expired", tone: "negative", icon: AlertCircle },
};

const documentLabels: Record<KycDocumentType, string> = {
  NATIONAL_ID: "National ID",
  PASSPORT: "Passport",
  DRIVERS_LICENSE: "Driver's license",
};

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function KycPage() {
  const { profile, isLoading, isError, refetch } = useKyc();
  const submit = useSubmitKyc();

  const [legalName, setLegalName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [country, setCountry] = useState("ID");
  const [documentType, setDocumentType] =
    useState<KycDocumentType>("NATIONAL_ID");
  const [documentLast4, setDocumentLast4] = useState("");
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  const canSubmit =
    profile?.status === "NOT_STARTED" ||
    profile?.status === "REJECTED" ||
    profile?.status === "EXPIRED";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    submit.mutate(
      {
        legalName: legalName.trim(),
        dateOfBirth,
        country: country.trim().toUpperCase(),
        documentType,
        documentLast4,
      },
      {
        onSuccess: () => {
          setFeedback({
            tone: "success",
            message: "Details submitted for manual review.",
          });
          setLegalName("");
          setDateOfBirth("");
          setDocumentLast4("");
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(
              error,
              "Unable to submit your identity details.",
            ),
          });
        },
      },
    );
  }

  if (isLoading) {
    return (
      <div className="pg-empty">
        <RefreshCw size={20} className="sp-loading-icon" />
        <span>Loading verification status…</span>
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>Unable to load your verification status</strong>
        <button
          type="button"
          className="sp-button"
          onClick={() => void refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  const meta = statusMeta[profile.status];
  const StatusIcon = meta.icon;

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ACCOUNT VERIFICATION</p>
          <h1 className="sp-page-title">Identity Verification</h1>
          <p className="sp-page-description">
            Submit your identity details for manual review by the compliance
            team.
          </p>
        </div>

        <div className="pg-header-actions">
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            <RefreshCw size={14} strokeWidth={2} />
            Refresh
          </button>
        </div>
      </section>

      <p className="pg-feedback pg-feedback--info">
        <ShieldCheck size={15} strokeWidth={2} />
        SentinelPay has no external identity or sanctions provider connected.
        Reviews are performed manually by staff and decisions are recorded in
        the audit log.
      </p>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">
            <StatusIcon size={16} strokeWidth={1.9} /> Current status
          </h2>
          <span className={`pg-badge pg-badge--${meta.tone}`}>
            {meta.label}
          </span>
        </div>

        {profile.status === "APPROVED" && (
          <p className="pg-helper">
            Your identity was approved
            {profile.reviewedAt
              ? ` on ${dateFormatter.format(new Date(profile.reviewedAt))}`
              : ""}
            .
          </p>
        )}

        {profile.status === "PENDING" && (
          <p className="pg-helper">
            Submitted
            {profile.submittedAt
              ? ` ${dateFormatter.format(new Date(profile.submittedAt))}`
              : ""}
            . A compliance reviewer will process your submission.
          </p>
        )}

        {profile.status === "REJECTED" && (
          <p className="pg-feedback pg-feedback--error">
            <AlertCircle size={15} strokeWidth={2} />
            {profile.rejectionReason ??
              "Your submission was rejected. Update your details and resubmit."}
          </p>
        )}

        {(profile.legalName || profile.country) && (
          <dl className="pg-detail-list">
            {profile.legalName && (
              <div className="pg-detail-row">
                <dt>Legal name</dt>
                <dd>{profile.legalName}</dd>
              </div>
            )}
            {profile.country && (
              <div className="pg-detail-row">
                <dt>Country</dt>
                <dd>{profile.country}</dd>
              </div>
            )}
            {profile.documentType && (
              <div className="pg-detail-row">
                <dt>Document</dt>
                <dd>
                  {documentLabels[profile.documentType]} · ••••{" "}
                  {profile.documentLast4}
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>

      {canSubmit && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">
              <FileCheck2 size={16} strokeWidth={1.9} />
              {profile.status === "NOT_STARTED"
                ? "Submit your details"
                : "Resubmit your details"}
            </h2>
          </div>

          <form className="pg-form" onSubmit={handleSubmit}>
            <div className="pg-field">
              <label className="pg-label" htmlFor="kyc-name">
                Legal name
              </label>
              <input
                id="kyc-name"
                className="pg-input"
                value={legalName}
                onChange={(event) => setLegalName(event.target.value)}
                maxLength={120}
                minLength={2}
                required
                autoComplete="name"
              />
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="kyc-dob">
                  Date of birth
                </label>
                <input
                  id="kyc-dob"
                  className="pg-input"
                  type="date"
                  value={dateOfBirth}
                  onChange={(event) => setDateOfBirth(event.target.value)}
                  required
                />
                <span className="pg-helper">
                  You must be at least 18 years old.
                </span>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="kyc-country">
                  Country
                </label>
                <input
                  id="kyc-country"
                  className="pg-input"
                  value={country}
                  onChange={(event) =>
                    setCountry(
                      event.target.value
                        .replace(/[^a-zA-Z]/g, "")
                        .slice(0, 2)
                        .toUpperCase(),
                    )
                  }
                  maxLength={2}
                  minLength={2}
                  required
                  placeholder="ID"
                />
              </div>
            </div>

            <div className="pg-form-row">
              <div className="pg-field">
                <label className="pg-label" htmlFor="kyc-document">
                  Document type
                </label>
                <select
                  id="kyc-document"
                  className="pg-select"
                  value={documentType}
                  onChange={(event) =>
                    setDocumentType(
                      event.target.value as KycDocumentType,
                    )
                  }
                >
                  {Object.entries(documentLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor="kyc-last4">
                  Last four digits
                </label>
                <input
                  id="kyc-last4"
                  className="pg-input"
                  value={documentLast4}
                  onChange={(event) =>
                    setDocumentLast4(
                      event.target.value.replace(/\D/g, "").slice(0, 4),
                    )
                  }
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  required
                />
                <span className="pg-helper">
                  Never upload or enter a full document number.
                </span>
              </div>
            </div>

            {feedback && (
              <p
                className={`pg-feedback pg-feedback--${feedback.tone}`}
                role={feedback.tone === "error" ? "alert" : "status"}
              >
                {feedback.message}
              </p>
            )}

            <div className="pg-panel-actions">
              <button
                type="submit"
                className="sp-button sp-button--primary"
                disabled={submit.isPending}
              >
                {submit.isPending ? "Submitting…" : "Submit for review"}
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}

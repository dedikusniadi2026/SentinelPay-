-- Engineering maturity expansion: data governance/privacy, transaction outbox,
-- webhook delivery, access reviews, release tracking, refund approval workflows,
-- risk explainability and query indexes. Additive only.

-- ---------------------------------------------------------------------------
-- Data retention and privacy
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS data_retention_policies (
    data_category VARCHAR(40) PRIMARY KEY,
    description VARCHAR(300) NOT NULL,
    legal_basis VARCHAR(300) NOT NULL,
    retention_days INTEGER CHECK (retention_days IS NULL OR retention_days > 0),
    action VARCHAR(20) NOT NULL
        CHECK (action IN ('DELETE', 'ANONYMIZE', 'RETAIN')),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_run_at TIMESTAMPTZ,
    last_run_deleted INTEGER,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO data_retention_policies (
    data_category, description, legal_basis, retention_days, action
)
VALUES
    ('NOTIFICATIONS',
     'In-app notification messages',
     'Operational notification delivery', 365, 'DELETE'),
    ('SESSION_TOKENS',
     'Used or expired password reset and email verification tokens',
     'Security token hygiene', 90, 'DELETE'),
    ('OUTBOX_EVENTS',
     'Published integration outbox events',
     'Integration delivery and replay window', 180, 'DELETE'),
    ('WEBHOOK_DELIVERIES',
     'Webhook delivery attempts',
     'Integration troubleshooting window', 90, 'DELETE'),
    ('SECURITY_EVENTS',
     'Authentication and account security events',
     'Security investigation and statutory audit retention', 2555, 'DELETE'),
    ('AUDIT_LOGS',
     'Administrative action audit trail',
     'Regulatory audit evidence retention', 2555, 'DELETE'),
    ('RISK_ASSESSMENTS',
     'Transaction risk assessments',
     'Fraud investigation retention', 1825, 'DELETE'),
    ('PRIVACY_REQUESTS',
     'Data subject export and erasure requests',
     'Privacy request handling evidence', 1825, 'DELETE'),
    ('TRANSACTIONS',
     'Financial transactions',
     'Accounting and regulatory record keeping; never deleted', NULL, 'RETAIN'),
    ('LEDGER_ENTRIES',
     'Double-entry ledger journals and entries',
     'Accounting and regulatory record keeping; never deleted', NULL, 'RETAIN'),
    ('KYC_PROFILES',
     'Identity verification records',
     'AML/KYC statutory retention; anonymisation requires legal review', NULL, 'RETAIN')
ON CONFLICT (data_category) DO NOTHING;

CREATE TABLE IF NOT EXISTS consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    consent_type VARCHAR(40) NOT NULL
        CHECK (consent_type IN (
            'TERMS_OF_SERVICE', 'PRIVACY_POLICY', 'MARKETING',
            'ANALYTICS', 'DATA_SHARING'
        )),
    document_version VARCHAR(20) NOT NULL,
    granted BOOLEAN NOT NULL,
    ip_address VARCHAR(64),
    user_agent VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consents_user_type
    ON consents(user_id, consent_type, created_at DESC);

CREATE TABLE IF NOT EXISTS privacy_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(32) NOT NULL
        CONSTRAINT privacy_requests_reference_unique UNIQUE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    request_type VARCHAR(20) NOT NULL
        CHECK (request_type IN ('EXPORT', 'ERASURE')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN (
            'PENDING', 'PROCESSING', 'COMPLETED', 'REJECTED', 'CANCELLED'
        )),
    reason VARCHAR(500),
    resolution_note VARCHAR(500),
    processed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_privacy_requests_user
    ON privacy_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_privacy_requests_status
    ON privacy_requests(status, created_at ASC);

-- Sensitive-data access evidence. Identifiers are stored without foreign keys
-- for the same reason as audit_logs: account deletion must not rewrite history.
CREATE TABLE IF NOT EXISTS data_access_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID,
    actor_role VARCHAR(30),
    subject_user_id UUID,
    resource VARCHAR(40) NOT NULL,
    action VARCHAR(20) NOT NULL
        CHECK (action IN ('READ', 'EXPORT', 'ERASE', 'ANONYMIZE')),
    purpose VARCHAR(120) NOT NULL,
    record_count INTEGER NOT NULL DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_access_subject
    ON data_access_logs(subject_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_access_actor
    ON data_access_logs(actor_user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Transactional outbox and webhooks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS event_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(80) NOT NULL,
    event_version SMALLINT NOT NULL DEFAULT 1
        CHECK (event_version > 0),
    aggregate_type VARCHAR(40) NOT NULL,
    aggregate_id UUID NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN (
            'PENDING', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'DEAD_LETTER'
        )),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error VARCHAR(500),
    published_at TIMESTAMPTZ,
    replay_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_outbox_pending
    ON event_outbox(status, available_at, created_at);
CREATE INDEX IF NOT EXISTS idx_event_outbox_aggregate
    ON event_outbox(aggregate_type, aggregate_id);
CREATE INDEX IF NOT EXISTS idx_event_outbox_type_created
    ON event_outbox(event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS event_consumer_receipts (
    consumer VARCHAR(80) NOT NULL,
    event_id UUID NOT NULL REFERENCES event_outbox(id) ON DELETE RESTRICT,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (consumer, event_id)
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label VARCHAR(80) NOT NULL,
    url VARCHAR(500) NOT NULL CHECK (url ~ '^https?://'),
    secret_encrypted TEXT NOT NULL,
    event_types TEXT[] NOT NULL DEFAULT '{}',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'DISABLED')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rotated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_status
    ON webhook_endpoints(status, created_at DESC);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id UUID NOT NULL
        REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    outbox_event_id UUID NOT NULL
        REFERENCES event_outbox(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'DELIVERING', 'DELIVERED', 'FAILED', 'DEAD_LETTER')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    response_status INTEGER,
    last_error VARCHAR(500),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivered_at TIMESTAMPTZ,
    replay_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT webhook_deliveries_endpoint_event_unique
        UNIQUE (endpoint_id, outbox_event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending
    ON webhook_deliveries(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint
    ON webhook_deliveries(endpoint_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_event
    ON webhook_deliveries(outbox_event_id);

-- ---------------------------------------------------------------------------
-- Access governance and release engineering
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS access_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(32) NOT NULL
        CONSTRAINT access_reviews_reference_unique UNIQUE,
    scope VARCHAR(80) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    due_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_access_reviews_status
    ON access_reviews(status, created_at DESC);

CREATE TABLE IF NOT EXISTS access_review_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id UUID NOT NULL
        REFERENCES access_reviews(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    user_email VARCHAR(254) NOT NULL,
    role VARCHAR(30) NOT NULL,
    permission_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (decision IN ('PENDING', 'RETAINED', 'REVOKED')),
    decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ,
    note VARCHAR(500),
    CONSTRAINT access_review_items_review_user_unique
        UNIQUE (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_access_review_items_review
    ON access_review_items(review_id, decision);

CREATE TABLE IF NOT EXISTS feature_flags (
    key VARCHAR(80) PRIMARY KEY,
    description VARCHAR(300) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO feature_flags (key, description, enabled)
VALUES
    ('webhooks.enabled',
     'Fan out committed outbox events to registered webhook endpoints',
     TRUE),
    ('bi.advanced_analytics',
     'Enable the business intelligence dashboard and CSV exports',
     TRUE),
    ('privacy.self_service_export',
     'Allow customers to request their own data export',
     TRUE)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS application_releases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version VARCHAR(40) NOT NULL,
    commit_sha VARCHAR(64),
    environment VARCHAR(20) NOT NULL
        CHECK (environment IN ('development', 'staging', 'production')),
    status VARCHAR(20) NOT NULL DEFAULT 'PLANNED'
        CHECK (status IN ('PLANNED', 'DEPLOYED', 'ROLLED_BACK', 'FAILED')),
    notes VARCHAR(1000),
    deployed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    deployed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT application_releases_version_env_unique
        UNIQUE (version, environment)
);

CREATE INDEX IF NOT EXISTS idx_application_releases_env
    ON application_releases(environment, created_at DESC);

-- ---------------------------------------------------------------------------
-- Multi-level refund approvals, delegation and expiry
-- ---------------------------------------------------------------------------

ALTER TABLE refund_requests
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS required_approvals SMALLINT NOT NULL DEFAULT 1
        CHECK (required_approvals BETWEEN 1 AND 3),
    ADD COLUMN IF NOT EXISTS approvals_received SMALLINT NOT NULL DEFAULT 0
        CHECK (approvals_received BETWEEN 0 AND 3);

ALTER TABLE refund_requests
    DROP CONSTRAINT IF EXISTS refund_requests_status_check;
ALTER TABLE refund_requests
    ADD CONSTRAINT refund_requests_status_check
    CHECK (status IN (
        'REQUESTED', 'AWAITING_SECOND_APPROVAL', 'APPROVED', 'REJECTED',
        'PROCESSING', 'PROCESSED', 'CANCELLED', 'EXPIRED'
    ));

DROP INDEX IF EXISTS idx_refund_requests_live_transaction;
CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_requests_live_transaction
    ON refund_requests(transaction_id)
    WHERE status IN (
        'REQUESTED', 'AWAITING_SECOND_APPROVAL', 'APPROVED',
        'PROCESSING', 'PROCESSED'
    );

CREATE INDEX IF NOT EXISTS idx_refund_requests_expiry
    ON refund_requests(expires_at)
    WHERE status IN ('REQUESTED', 'AWAITING_SECOND_APPROVAL');

CREATE TABLE IF NOT EXISTS refund_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    refund_id UUID NOT NULL
        REFERENCES refund_requests(id) ON DELETE CASCADE,
    approver_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    delegated_from UUID REFERENCES users(id) ON DELETE RESTRICT,
    decision VARCHAR(10) NOT NULL
        CHECK (decision IN ('APPROVED', 'REJECTED')),
    note VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT refund_approvals_refund_approver_unique
        UNIQUE (refund_id, approver_id)
);

CREATE INDEX IF NOT EXISTS idx_refund_approvals_refund
    ON refund_approvals(refund_id, created_at ASC);

CREATE TABLE IF NOT EXISTS refund_approval_delegations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delegator_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    delegate_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ NOT NULL,
    reason VARCHAR(300) NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT refund_delegations_not_self CHECK (delegate_id <> delegator_id),
    CONSTRAINT refund_delegations_window CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_refund_delegations_delegate
    ON refund_approval_delegations(delegate_id, ends_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_delegations_delegator
    ON refund_approval_delegations(delegator_id, ends_at DESC);

INSERT INTO system_settings (key, value)
VALUES
    ('refund.dual_approval_threshold_idr', '"10000000.00"'::jsonb),
    ('refund.dual_approval_threshold_usd', '"1000.00"'::jsonb),
    ('refund.expiry_hours', '72'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Risk explainability and investigation escalation
-- ---------------------------------------------------------------------------

ALTER TABLE transaction_risk_assessments
    ADD COLUMN IF NOT EXISTS model_version VARCHAR(40) NOT NULL DEFAULT 'rules-v1',
    ADD COLUMN IF NOT EXISTS anomaly_score NUMERIC(6, 4)
        CHECK (anomaly_score IS NULL OR anomaly_score BETWEEN 0 AND 1),
    ADD COLUMN IF NOT EXISTS baseline_amount NUMERIC(20, 2),
    ADD COLUMN IF NOT EXISTS decision VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (decision IN ('PENDING', 'CLEARED', 'FLAGGED')),
    ADD COLUMN IF NOT EXISTS decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS decision_note VARCHAR(500);

ALTER TABLE compliance_cases
    ADD COLUMN IF NOT EXISTS escalation_level SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS compliance_case_escalations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES compliance_cases(id) ON DELETE CASCADE,
    from_priority VARCHAR(10),
    to_priority VARCHAR(10) NOT NULL
        CHECK (to_priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    escalation_level SMALLINT NOT NULL CHECK (escalation_level > 0),
    reason VARCHAR(500) NOT NULL,
    escalated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_case_escalations_case
    ON compliance_case_escalations(case_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Query support for reporting, queues and retention scans
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_transactions_type_created
    ON transactions(type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_status_created
    ON transactions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallets_currency_status
    ON wallets(currency, status);
CREATE INDEX IF NOT EXISTS idx_aml_alerts_severity
    ON aml_alerts(severity, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read
    ON notifications(user_id, read_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refunds_status_created
    ON refund_requests(status, created_at DESC);

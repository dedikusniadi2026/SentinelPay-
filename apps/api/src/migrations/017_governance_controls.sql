-- Governance tables: risk register, change management, security control
-- evidence and security incident records. Additive only.
-- Seeded rows describe the controls that genuinely exist in this repository;
-- they are internal evidence records, not an external certification claim.

CREATE TABLE IF NOT EXISTS risk_register (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(24) NOT NULL
        CONSTRAINT risk_register_reference_unique UNIQUE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(20) NOT NULL
        CHECK (category IN (
            'OPERATIONAL', 'SECURITY', 'FINANCIAL', 'COMPLIANCE', 'TECHNOLOGY'
        )),
    likelihood SMALLINT NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
    impact SMALLINT NOT NULL CHECK (impact BETWEEN 1 AND 5),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'MITIGATING', 'ACCEPTED', 'CLOSED')),
    owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    mitigation_plan TEXT,
    target_date DATE,
    review_due_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_register_status
    ON risk_register(status, likelihood DESC, impact DESC);

CREATE TABLE IF NOT EXISTS change_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(24) NOT NULL
        CONSTRAINT change_requests_reference_unique UNIQUE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    change_type VARCHAR(20) NOT NULL DEFAULT 'NORMAL'
        CHECK (change_type IN ('STANDARD', 'NORMAL', 'EMERGENCY')),
    risk_level VARCHAR(10) NOT NULL DEFAULT 'MEDIUM'
        CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH')),
    status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN (
            'DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED',
            'IMPLEMENTED', 'ROLLED_BACK', 'CANCELLED'
        )),
    requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
    approval_note VARCHAR(500),
    planned_at TIMESTAMPTZ,
    implemented_at TIMESTAMPTZ,
    release_id UUID REFERENCES application_releases(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT change_requests_requester_not_approver
        CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

CREATE INDEX IF NOT EXISTS idx_change_requests_status
    ON change_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_change_requests_requester
    ON change_requests(requested_by, created_at DESC);

CREATE TABLE IF NOT EXISTS security_controls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_code VARCHAR(24) NOT NULL
        CONSTRAINT security_controls_code_unique UNIQUE,
    control_name VARCHAR(200) NOT NULL,
    domain VARCHAR(40) NOT NULL,
    description TEXT NOT NULL,
    implementation_status VARCHAR(20) NOT NULL DEFAULT 'IMPLEMENTED'
        CHECK (implementation_status IN ('IMPLEMENTED', 'PARTIAL', 'PLANNED')),
    evidence_reference VARCHAR(500) NOT NULL,
    last_verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    next_review_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_controls_status
    ON security_controls(implementation_status, next_review_at);

CREATE TABLE IF NOT EXISTS security_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(24) NOT NULL
        CONSTRAINT security_incidents_reference_unique UNIQUE,
    title VARCHAR(200) NOT NULL,
    severity VARCHAR(10) NOT NULL
        CHECK (severity IN ('SEV1', 'SEV2', 'SEV3', 'SEV4')),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'CLOSED')),
    summary TEXT NOT NULL,
    root_cause TEXT,
    corrective_actions TEXT,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    contained_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_incidents_status
    ON security_incidents(status, severity, detected_at DESC);

INSERT INTO risk_register (
    reference, title, description, category, likelihood, impact, status,
    mitigation_plan, review_due_at
)
VALUES
    (
        'RSK-001',
        'No external payment provider integration',
        'Deposits and withdrawals are ledger-simulated; no licensed payment rail or settlement provider is integrated. Production launch depends on provider selection, contracting and compliance approval.',
        'COMPLIANCE', 4, 5, 'ACCEPTED',
        'Track provider onboarding as a launch dependency; do not advertise live money movement until contracted.',
        NOW() + INTERVAL '90 days'
    ),
    (
        'RSK-002',
        'Backup copies remain on the primary host',
        'Encrypted database backups are produced locally. Offsite replication and immutable storage are not configured in this environment.',
        'OPERATIONAL', 3, 5, 'MITIGATING',
        'Add encrypted offsite object storage with lifecycle retention before production rollout.',
        NOW() + INTERVAL '60 days'
    ),
    (
        'RSK-003',
        'Webhook signing secret rotation is manual',
        'Endpoint secrets can be rotated through the admin API but no automatic rotation schedule is enforced.',
        'SECURITY', 2, 3, 'OPEN',
        'Define a rotation cadence and add operator runbook steps; automate in a later iteration.',
        NOW() + INTERVAL '120 days'
    )
ON CONFLICT (reference) DO NOTHING;

INSERT INTO security_controls (
    control_code, control_name, domain, description,
    implementation_status, evidence_reference, last_verified_at, next_review_at
)
VALUES
    (
        'AC-01', 'Session authentication with HttpOnly cookies', 'ACCESS_CONTROL',
        'Customer and staff sessions use server-side Redis storage, HttpOnly cookies and exact-origin CSRF checks; tokens are never stored in localStorage.',
        'IMPLEMENTED', 'apps/api/src/auth + apps/api/src/configure-http-app.ts',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'AC-02', 'Role and permission enforcement', 'ACCESS_CONTROL',
        'Staff APIs require explicit permissions via PermissionsGuard; the web client hides routes using the same permission catalogue.',
        'IMPLEMENTED', 'apps/api/src/auth/permissions.ts + apps/api/src/auth/permissions.guard.ts',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'AC-03', 'Maker-checker and separation of duties', 'ACCESS_CONTROL',
        'Refund requests enforce requester/approver/processor separation, independent second approval above the configured threshold, and delegation windows.',
        'IMPLEMENTED', 'apps/api/src/refunds/refunds.service.ts',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'CR-01', 'Ledger integrity invariants', 'FINANCIAL_INTEGRITY',
        'Double-entry journals are append-only, amounts use BigInt minor units, and every journal balances debits and credits per currency.',
        'IMPLEMENTED', 'apps/api/src/ledger/ledger.service.ts + apps/api/src/common/money',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'AU-01', 'Audit trail for privileged actions', 'AUDIT',
        'Administrative mutations record actor, action, target, metadata, IP and user agent in audit_logs.',
        'IMPLEMENTED', 'apps/api/src/audit/audit.service.ts',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'DP-01', 'PII masking and data access evidence', 'DATA_PROTECTION',
        'PII classification and masking helpers exist, exports and erasures write data_access_logs, and retention refuses financial record deletion.',
        'IMPLEMENTED', 'apps/api/src/common/privacy/pii.ts + apps/api/src/privacy/privacy.service.ts',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'EV-01', 'Transactional outbox with idempotent delivery', 'RELIABILITY',
        'Financial mutations enqueue outbox events inside the same transaction; delivery uses signed webhooks, retries with backoff, deduplication receipts and dead-letter replay.',
        'IMPLEMENTED', 'apps/api/src/events + apps/api/scripts/outbox-worker.mjs',
        NOW(), NOW() + INTERVAL '180 days'
    ),
    (
        'BC-01', 'Encrypted backups with restore drill', 'BUSINESS_CONTINUITY',
        'Backups are encrypted before leaving PostgreSQL and a restore drill validates a scratch database. Offsite replication is still partial.',
        'PARTIAL', 'apps/api/scripts/backup.mjs + docs/BUSINESS_CONTINUITY.md',
        NOW(), NOW() + INTERVAL '90 days'
    )
ON CONFLICT (control_code) DO NOTHING;

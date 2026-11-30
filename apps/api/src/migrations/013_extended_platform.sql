-- Extended platform schema: MFA/devices/lockout, KYC/AML/compliance cases,
-- transaction risk assessments, beneficiaries/templates, system settings and
-- failed-operation monitoring. Additive only; existing rows are preserved.

-- ---------------------------------------------------------------------------
-- Identity security
-- ---------------------------------------------------------------------------

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT,
    ADD COLUMN IF NOT EXISTS mfa_enabled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS transaction_pin_hash TEXT,
    ADD COLUMN IF NOT EXISTS transaction_pin_set_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_failed_login_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash CHAR(64) NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT mfa_recovery_codes_hash_unique UNIQUE (code_hash)
);

CREATE INDEX IF NOT EXISTS idx_mfa_recovery_codes_user
    ON mfa_recovery_codes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_hash CHAR(64) NOT NULL,
    label VARCHAR(80) NOT NULL,
    user_agent VARCHAR(500),
    ip_address VARCHAR(64),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    CONSTRAINT user_devices_hash_unique UNIQUE (user_id, device_hash)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user
    ON user_devices(user_id, last_seen_at DESC);

ALTER TABLE user_sessions
    ADD COLUMN IF NOT EXISTS device_id UUID
        REFERENCES user_devices(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_user_sessions_device
    ON user_sessions(device_id);

-- ---------------------------------------------------------------------------
-- KYC and compliance
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS kyc_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'NOT_STARTED'
        CHECK (status IN (
            'NOT_STARTED', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'
        )),
    legal_name VARCHAR(120),
    date_of_birth DATE,
    country CHAR(2),
    document_type VARCHAR(20)
        CHECK (document_type IS NULL OR document_type IN (
            'NATIONAL_ID', 'PASSPORT', 'DRIVERS_LICENSE'
        )),
    document_last4 CHAR(4)
        CHECK (document_last4 IS NULL OR document_last4 ~ '^[0-9]{4}$'),
    submitted_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    rejection_reason VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kyc_profiles_status
    ON kyc_profiles(status, submitted_at);

CREATE TABLE IF NOT EXISTS transaction_risk_assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL UNIQUE
        REFERENCES transactions(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    score SMALLINT NOT NULL CHECK (score BETWEEN 0 AND 100),
    level VARCHAR(10) NOT NULL CHECK (level IN ('LOW', 'MEDIUM', 'HIGH')),
    signals JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_assessments_level
    ON transaction_risk_assessments(level, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_risk_assessments_user
    ON transaction_risk_assessments(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS aml_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(40) NOT NULL,
    transaction_id UUID REFERENCES transactions(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    rule_code VARCHAR(40) NOT NULL,
    severity VARCHAR(10) NOT NULL
        CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED')),
    risk_score SMALLINT NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    resolution_note VARCHAR(500),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT aml_alerts_reference_unique UNIQUE (reference)
);

CREATE INDEX IF NOT EXISTS idx_aml_alerts_status
    ON aml_alerts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aml_alerts_user
    ON aml_alerts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aml_alerts_transaction
    ON aml_alerts(transaction_id);

CREATE TABLE IF NOT EXISTS compliance_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(40) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    case_type VARCHAR(20) NOT NULL
        CHECK (case_type IN ('AML', 'FRAUD', 'KYC', 'OTHER')),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED')),
    priority VARCHAR(10) NOT NULL DEFAULT 'NORMAL'
        CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    summary VARCHAR(500) NOT NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    CONSTRAINT compliance_cases_reference_unique UNIQUE (reference)
);

CREATE INDEX IF NOT EXISTS idx_compliance_cases_status
    ON compliance_cases(status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compliance_cases_user
    ON compliance_cases(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS compliance_case_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES compliance_cases(id) ON DELETE CASCADE,
    author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    body VARCHAR(2000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_case_notes_case
    ON compliance_case_notes(case_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- Customer experience
-- ---------------------------------------------------------------------------

ALTER TABLE payment_methods
    ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payment_methods_favorite
    ON payment_methods(user_id, is_favorite, created_at DESC);

CREATE TABLE IF NOT EXISTS transfer_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(60) NOT NULL,
    from_wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    to_wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    amount NUMERIC(20, 2) CHECK (amount IS NULL OR amount > 0),
    description VARCHAR(200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT transfer_templates_name_unique UNIQUE (user_id, name),
    CONSTRAINT transfer_templates_wallets_differ
        CHECK (from_wallet_id <> to_wallet_id)
);

CREATE INDEX IF NOT EXISTS idx_transfer_templates_user
    ON transfer_templates(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Administration and operations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS system_settings (
    key VARCHAR(60) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO system_settings (key, value)
VALUES
    ('support.contact_email', '"support@sentinelpay.local"'::jsonb),
    ('platform.maintenance_notice', '""'::jsonb),
    ('risk.high_value_threshold_idr', '"10000000.00"'::jsonb),
    ('risk.high_value_threshold_usd', '"1000.00"'::jsonb),
    ('risk.velocity_window_minutes', '10'::jsonb),
    ('risk.velocity_max_transactions', '5'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Failed money-movement attempts are recorded separately because a failed
-- operation rolls back its transaction row. No amounts or balances are
-- fabricated; this is an operational audit trail only.
CREATE TABLE IF NOT EXISTS transaction_attempts (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID,
    type VARCHAR(20) NOT NULL
        CHECK (type IN ('TRANSFER', 'DEPOSIT', 'WITHDRAWAL', 'REVERSAL')),
    amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    wallet_id UUID,
    failure_code VARCHAR(40) NOT NULL,
    failure_message VARCHAR(300) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transaction_attempts_created
    ON transaction_attempts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transaction_attempts_user
    ON transaction_attempts(user_id, created_at DESC);

-- New notification categories used by compliance and device security.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN (
        'WELCOME', 'TRANSFER', 'DEPOSIT', 'WITHDRAWAL',
        'SECURITY', 'LOGIN', 'SYSTEM', 'SUPPORT', 'REFUND',
        'COMPLIANCE', 'KYC'
    ));

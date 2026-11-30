-- Enterprise administration: settlements, reconciliation, transaction rules,
-- configuration history and payment provider registry.
--
-- All statements are additive. No existing financial table is altered and no
-- historical row is removed. Settlement batches created by this application
-- are explicitly sandbox records unless a real provider is configured.

CREATE TABLE IF NOT EXISTS payment_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    kind VARCHAR(20) NOT NULL
        CHECK (kind IN ('BANK', 'EWALLET', 'CARD', 'AGGREGATOR')),
    environment VARCHAR(10) NOT NULL DEFAULT 'SANDBOX'
        CHECK (environment IN ('SANDBOX', 'PRODUCTION')),
    status VARCHAR(20) NOT NULL DEFAULT 'NOT_CONFIGURED'
        CHECK (status IN ('NOT_CONFIGURED', 'ACTIVE', 'DEGRADED', 'DISABLED')),
    -- Name of the environment variable or secret-store key. Raw credentials
    -- are never persisted or returned by the API.
    credential_reference VARCHAR(120),
    webhook_path VARCHAR(200),
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL
        REFERENCES payment_providers(id) ON DELETE CASCADE,
    provider_event_id VARCHAR(120) NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED'
        CHECK (status IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    CONSTRAINT provider_webhook_events_unique
        UNIQUE (provider_id, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_provider_webhook_events_provider
    ON provider_webhook_events(provider_id, received_at DESC);

CREATE TABLE IF NOT EXISTS settlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(40) NOT NULL UNIQUE,
    provider_id UUID REFERENCES payment_providers(id) ON DELETE SET NULL,
    provider_reference VARCHAR(120),
    environment VARCHAR(10) NOT NULL DEFAULT 'SANDBOX'
        CHECK (environment IN ('SANDBOX', 'PRODUCTION')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PROCESSING', 'SETTLED', 'FAILED', 'CANCELLED')),
    currency CHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    total_amount NUMERIC(20, 2) NOT NULL DEFAULT 0
        CHECK (total_amount >= 0),
    fee_total NUMERIC(20, 2) NOT NULL DEFAULT 0
        CHECK (fee_total >= 0),
    item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
    matched_count INTEGER NOT NULL DEFAULT 0 CHECK (matched_count >= 0),
    exception_count INTEGER NOT NULL DEFAULT 0
        CHECK (exception_count >= 0),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    failure_reason VARCHAR(300),
    idempotency_key VARCHAR(120) NOT NULL UNIQUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    settled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT settlements_period_valid CHECK (period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS idx_settlements_status
    ON settlements(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_settlements_provider
    ON settlements(provider_id, created_at DESC);

CREATE TABLE IF NOT EXISTS settlement_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    settlement_id UUID NOT NULL
        REFERENCES settlements(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    internal_reference VARCHAR(40),
    provider_reference VARCHAR(120),
    amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
    fee_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    currency CHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'MATCHED', 'UNMATCHED', 'DISCREPANCY')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT settlement_items_reference_present
        CHECK (internal_reference IS NOT NULL OR provider_reference IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_settlement_items_settlement
    ON settlement_items(settlement_id, status);
CREATE INDEX IF NOT EXISTS idx_settlement_items_transaction
    ON settlement_items(transaction_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_settlement_items_internal_ref
    ON settlement_items(settlement_id, internal_reference)
    WHERE internal_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS reconciliation_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    settlement_id UUID NOT NULL
        REFERENCES settlements(id) ON DELETE CASCADE,
    settlement_item_id UUID NOT NULL UNIQUE
        REFERENCES settlement_items(id) ON DELETE CASCADE,
    internal_reference VARCHAR(40),
    provider_reference VARCHAR(120),
    internal_amount NUMERIC(20, 2),
    provider_amount NUMERIC(20, 2),
    difference NUMERIC(20, 2),
    currency CHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    status VARCHAR(20) NOT NULL
        CHECK (status IN (
            'MATCHED', 'AMOUNT_MISMATCH', 'MISSING_INTERNAL',
            'MISSING_PROVIDER', 'RESOLVED'
        )),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolution_note VARCHAR(500),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_records_settlement
    ON reconciliation_records(settlement_id, status);

CREATE TABLE IF NOT EXISTS reconciliation_exceptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    settlement_id UUID NOT NULL
        REFERENCES settlements(id) ON DELETE CASCADE,
    record_id UUID NOT NULL UNIQUE
        REFERENCES reconciliation_records(id) ON DELETE CASCADE,
    severity VARCHAR(10) NOT NULL
        CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'RESOLVED', 'WAIVED')),
    note VARCHAR(500),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_exceptions_status
    ON reconciliation_exceptions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reconciliation_exceptions_settlement
    ON reconciliation_exceptions(settlement_id, status);

CREATE TABLE IF NOT EXISTS transaction_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    description VARCHAR(500),
    scope VARCHAR(20) NOT NULL DEFAULT 'GLOBAL'
        CHECK (scope IN ('GLOBAL', 'CURRENCY', 'TYPE')),
    currency CHAR(3) CHECK (currency IN ('IDR', 'USD')),
    transaction_type VARCHAR(20)
        CHECK (transaction_type IN ('TRANSFER', 'DEPOSIT', 'WITHDRAWAL')),
    min_amount NUMERIC(20, 2)
        CHECK (min_amount IS NULL OR min_amount >= 0),
    max_amount NUMERIC(20, 2)
        CHECK (max_amount IS NULL OR max_amount > 0),
    daily_limit NUMERIC(20, 2)
        CHECK (daily_limit IS NULL OR daily_limit > 0),
    monthly_limit NUMERIC(20, 2)
        CHECK (monthly_limit IS NULL OR monthly_limit > 0),
    per_user_daily_limit NUMERIC(20, 2)
        CHECK (per_user_daily_limit IS NULL OR per_user_daily_limit > 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_to TIMESTAMPTZ,
    priority INTEGER NOT NULL DEFAULT 100,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT transaction_rules_window_valid
        CHECK (effective_to IS NULL OR effective_to > effective_from),
    CONSTRAINT transaction_rules_amount_valid
        CHECK (
            min_amount IS NULL OR max_amount IS NULL OR max_amount >= min_amount
        ),
    CONSTRAINT transaction_rules_scope_valid
        CHECK (
            (scope = 'GLOBAL' AND currency IS NULL AND transaction_type IS NULL)
            OR (scope = 'CURRENCY' AND currency IS NOT NULL AND transaction_type IS NULL)
            OR (scope = 'TYPE' AND transaction_type IS NOT NULL AND currency IS NULL)
        )
);

CREATE INDEX IF NOT EXISTS idx_transaction_rules_active
    ON transaction_rules(active, effective_from, effective_to);
CREATE INDEX IF NOT EXISTS idx_transaction_rules_scope
    ON transaction_rules(scope, currency, transaction_type);

CREATE TABLE IF NOT EXISTS transaction_rule_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id UUID NOT NULL
        REFERENCES transaction_rules(id) ON DELETE CASCADE,
    action VARCHAR(20) NOT NULL
        CHECK (action IN ('CREATED', 'UPDATED', 'ACTIVATED', 'DEACTIVATED')),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    before_value JSONB,
    after_value JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transaction_rule_history_rule
    ON transaction_rule_history(rule_id, created_at DESC);

ALTER TABLE system_settings
    ADD COLUMN IF NOT EXISTS category VARCHAR(40) NOT NULL DEFAULT 'GENERAL',
    ADD COLUMN IF NOT EXISTS is_sensitive BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS system_configuration_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_key VARCHAR(60) NOT NULL,
    previous_value JSONB,
    new_value JSONB,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_configuration_history_key
    ON system_configuration_history(config_key, created_at DESC);

-- The sandbox provider represents the internal ledger simulator. It is not a
-- bank or payment rail and is labelled as such throughout the admin UI.
INSERT INTO payment_providers (
    code, name, kind, environment, status, credential_reference
)
VALUES (
    'LEDGER_SANDBOX',
    'Internal ledger sandbox',
    'AGGREGATOR',
    'SANDBOX',
    'ACTIVE',
    NULL
)
ON CONFLICT (code) DO NOTHING;

UPDATE system_settings
SET category = CASE key
    WHEN 'support.contact_email' THEN 'NOTIFICATIONS'
    WHEN 'platform.maintenance_notice' THEN 'OPERATIONS'
    WHEN 'risk.high_value_threshold_idr' THEN 'SECURITY'
    WHEN 'risk.high_value_threshold_usd' THEN 'SECURITY'
    WHEN 'risk.velocity_window_minutes' THEN 'SECURITY'
    WHEN 'risk.velocity_max_transactions' THEN 'SECURITY'
    ELSE category
END
WHERE category = 'GENERAL';

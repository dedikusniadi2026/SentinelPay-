-- SentinelPay production foundation.
-- Adds roles/account status, session registry, security events, audit logs,
-- notification preferences, unified transactions and a double-entry ledger.
-- Existing data is preserved; transfers are backfilled into the ledger.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'CUSTOMER' WHERE role = 'USER';
ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('CUSTOMER', 'ADMIN', 'SUPER_ADMIN'));

ALTER TABLE users
    ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
    ADD COLUMN email_verified_at TIMESTAMPTZ,
    ADD COLUMN last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_role_status
    ON users(role, status);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT password_reset_tokens_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS idx_password_reset_user
    ON password_reset_tokens(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT email_verification_tokens_hash_unique UNIQUE (token_hash)
);

CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id_hash CHAR(64) NOT NULL,
    user_agent VARCHAR(500),
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT user_sessions_hash_unique UNIQUE (session_id_hash)
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user
    ON user_sessions(user_id, created_at DESC);

-- Security events and audit logs are append-only. They intentionally keep the
-- actor UUID without a foreign key so a user deletion can never rewrite them.
CREATE TABLE IF NOT EXISTS security_events (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID,
    identifier VARCHAR(254),
    event_type VARCHAR(40) NOT NULL,
    ip_address VARCHAR(64),
    user_agent VARCHAR(500),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_events_created
    ON security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_user_created
    ON security_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_type_created
    ON security_events(event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID,
    action VARCHAR(80) NOT NULL,
    target_type VARCHAR(40),
    target_id VARCHAR(64),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address VARCHAR(64),
    user_agent VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
    ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
    ON audit_logs(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target
    ON audit_logs(target_type, target_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    transfer_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    security_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    login_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO notification_preferences (user_id)
SELECT id FROM users
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE wallets
    ADD COLUMN frozen_at TIMESTAMPTZ,
    ADD COLUMN frozen_by UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN (
        'WELCOME', 'TRANSFER', 'DEPOSIT', 'WITHDRAWAL',
        'SECURITY', 'LOGIN', 'SYSTEM'
    ));

CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    type VARCHAR(20) NOT NULL
        CHECK (type IN ('TRANSFER', 'DEPOSIT', 'WITHDRAWAL', 'REVERSAL')),
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
        CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED')),
    amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
    fee_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    reference VARCHAR(40) NOT NULL,
    idempotency_key UUID NOT NULL,
    from_wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    to_wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    description VARCHAR(200),
    original_transaction_id UUID REFERENCES transactions(id) ON DELETE RESTRICT,
    review_status VARCHAR(20) NOT NULL DEFAULT 'UNREVIEWED'
        CHECK (review_status IN ('UNREVIEWED', 'CLEARED', 'FLAGGED')),
    review_note VARCHAR(500),
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT transactions_reference_unique UNIQUE (reference),
    CONSTRAINT transactions_idempotency_unique
        UNIQUE (user_id, idempotency_key),
    CONSTRAINT transactions_wallet_present
        CHECK (from_wallet_id IS NOT NULL OR to_wallet_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created
    ON transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type_status
    ON transactions(type, status);
CREATE INDEX IF NOT EXISTS idx_transactions_created
    ON transactions(created_at DESC);

INSERT INTO transactions (
    id,
    user_id,
    type,
    status,
    amount,
    fee_amount,
    currency,
    reference,
    idempotency_key,
    from_wallet_id,
    to_wallet_id,
    created_at
)
SELECT
    t.id,
    t.user_id,
    'TRANSFER',
    t.status,
    t.amount,
    0,
    t.currency,
    'LEGACY-' || REPLACE(t.id::TEXT, '-', ''),
    t.idempotency_key,
    t.from_wallet_id,
    t.to_wallet_id,
    t.created_at
FROM transfers t
ON CONFLICT (id) DO NOTHING;

ALTER TABLE transfers DROP CONSTRAINT IF EXISTS transfers_status_check;
ALTER TABLE transfers
    ADD CONSTRAINT transfers_status_check
    CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED'));

CREATE TABLE IF NOT EXISTS ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(80) NOT NULL,
    account_type VARCHAR(10) NOT NULL
        CHECK (account_type IN ('WALLET', 'SYSTEM')),
    wallet_id UUID REFERENCES wallets(id) ON DELETE RESTRICT,
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ledger_accounts_code_unique UNIQUE (code),
    CONSTRAINT ledger_accounts_wallet_unique UNIQUE (wallet_id)
);

CREATE TABLE IF NOT EXISTS ledger_journals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_type VARCHAR(30) NOT NULL
        CHECK (reference_type IN (
            'TRANSFER', 'DEPOSIT', 'WITHDRAWAL', 'REVERSAL', 'OPENING'
        )),
    reference_id UUID,
    transaction_id UUID REFERENCES transactions(id) ON DELETE RESTRICT,
    description VARCHAR(200) NOT NULL,
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_journals_transaction
    ON ledger_journals(transaction_id);
CREATE INDEX IF NOT EXISTS idx_ledger_journals_created
    ON ledger_journals(created_at DESC);

CREATE TABLE IF NOT EXISTS ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id UUID NOT NULL REFERENCES ledger_journals(id) ON DELETE RESTRICT,
    account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
    direction VARCHAR(6) NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_journal
    ON ledger_entries(journal_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account
    ON ledger_entries(account_id, created_at);

INSERT INTO ledger_accounts (code, account_type, wallet_id, currency)
SELECT
    'WALLET:' || w.id::TEXT,
    'WALLET',
    w.id,
    w.currency
FROM wallets w
ON CONFLICT (wallet_id) DO NOTHING;

INSERT INTO ledger_accounts (code, account_type, wallet_id, currency)
VALUES
    ('SYSTEM:CASH:IDR', 'SYSTEM', NULL, 'IDR'),
    ('SYSTEM:CASH:USD', 'SYSTEM', NULL, 'USD'),
    ('SYSTEM:FEE:IDR', 'SYSTEM', NULL, 'IDR'),
    ('SYSTEM:FEE:USD', 'SYSTEM', NULL, 'USD'),
    ('SYSTEM:EQUITY:IDR', 'SYSTEM', NULL, 'IDR'),
    ('SYSTEM:EQUITY:USD', 'SYSTEM', NULL, 'USD')
ON CONFLICT (code) DO NOTHING;

INSERT INTO ledger_journals (
    reference_type,
    reference_id,
    transaction_id,
    description,
    currency,
    created_at
)
SELECT
    'TRANSFER',
    t.id,
    t.id,
    'Legacy transfer backfill',
    t.currency,
    t.created_at
FROM transactions t
WHERE t.type = 'TRANSFER'
  AND NOT EXISTS (
      SELECT 1 FROM ledger_journals j WHERE j.transaction_id = t.id
  );

INSERT INTO ledger_entries (journal_id, account_id, direction, amount, created_at)
SELECT
    j.id,
    dest_account.id,
    'DEBIT',
    t.amount,
    t.created_at
FROM transactions t
INNER JOIN ledger_journals j ON j.transaction_id = t.id
INNER JOIN ledger_accounts dest_account
    ON dest_account.wallet_id = t.to_wallet_id
WHERE t.type = 'TRANSFER'
  AND NOT EXISTS (
      SELECT 1 FROM ledger_entries e
      WHERE e.journal_id = j.id AND e.direction = 'DEBIT'
  );

INSERT INTO ledger_entries (journal_id, account_id, direction, amount, created_at)
SELECT
    j.id,
    source_account.id,
    'CREDIT',
    t.amount,
    t.created_at
FROM transactions t
INNER JOIN ledger_journals j ON j.transaction_id = t.id
INNER JOIN ledger_accounts source_account
    ON source_account.wallet_id = t.from_wallet_id
WHERE t.type = 'TRANSFER'
  AND NOT EXISTS (
      SELECT 1 FROM ledger_entries e
      WHERE e.journal_id = j.id AND e.direction = 'CREDIT'
  );

-- Opening-balance journals reconcile pre-existing wallet balances with the
-- ledger after transfer backfill. New operations always post both sides.
-- The opening amount is computed exactly once into a temporary table so the
-- wallet side and the equity side always receive the same figure.
CREATE TEMP TABLE opening_balances ON COMMIT DROP AS
SELECT
    w.id AS wallet_id,
    w.currency,
    w.balance - COALESCE(
        SUM(
            CASE
                WHEN le.direction = 'DEBIT' THEN le.amount
                ELSE -le.amount
            END
        ),
        0
    ) AS amount
FROM wallets w
LEFT JOIN ledger_accounts la ON la.wallet_id = w.id
LEFT JOIN ledger_entries le ON le.account_id = la.id
GROUP BY w.id, w.currency, w.balance
HAVING w.balance - COALESCE(
    SUM(
        CASE
            WHEN le.direction = 'DEBIT' THEN le.amount
            ELSE -le.amount
        END
    ),
    0
) <> 0;

INSERT INTO ledger_journals (
    reference_type,
    reference_id,
    description,
    currency,
    created_at
)
SELECT
    'OPENING',
    o.wallet_id,
    'Opening balance reconciliation',
    o.currency,
    NOW()
FROM opening_balances o
WHERE NOT EXISTS (
    SELECT 1 FROM ledger_journals j
    WHERE j.reference_type = 'OPENING'
      AND j.reference_id = o.wallet_id
);

-- Wallet asset side: a positive opening balance is a debit (asset increase).
INSERT INTO ledger_entries (journal_id, account_id, direction, amount)
SELECT
    j.id,
    la.id,
    CASE WHEN o.amount > 0 THEN 'DEBIT' ELSE 'CREDIT' END,
    ABS(o.amount)
FROM opening_balances o
INNER JOIN ledger_journals j
    ON j.reference_type = 'OPENING'
   AND j.reference_id = o.wallet_id
INNER JOIN ledger_accounts la ON la.wallet_id = o.wallet_id
WHERE NOT EXISTS (
    SELECT 1 FROM ledger_entries e
    WHERE e.journal_id = j.id AND e.account_id = la.id
);

-- Equity side: the balancing entry against system equity.
INSERT INTO ledger_entries (journal_id, account_id, direction, amount)
SELECT
    j.id,
    equity.id,
    CASE WHEN o.amount > 0 THEN 'CREDIT' ELSE 'DEBIT' END,
    ABS(o.amount)
FROM opening_balances o
INNER JOIN ledger_journals j
    ON j.reference_type = 'OPENING'
   AND j.reference_id = o.wallet_id
INNER JOIN ledger_accounts equity
    ON equity.code = 'SYSTEM:EQUITY:' || o.currency
WHERE NOT EXISTS (
    SELECT 1 FROM ledger_entries e
    WHERE e.journal_id = j.id AND e.account_id = equity.id
);

DROP TABLE opening_balances;

CREATE OR REPLACE FUNCTION sentinelpay_block_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Append-only table: % cannot be modified or deleted', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS ledger_entries_append_only ON ledger_entries;
CREATE TRIGGER ledger_entries_append_only
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION sentinelpay_block_mutation();

DROP TRIGGER IF EXISTS ledger_journals_append_only ON ledger_journals;
CREATE TRIGGER ledger_journals_append_only
    BEFORE UPDATE OR DELETE ON ledger_journals
    FOR EACH ROW EXECUTE FUNCTION sentinelpay_block_mutation();

DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs;
CREATE TRIGGER audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION sentinelpay_block_mutation();

DROP TRIGGER IF EXISTS security_events_append_only ON security_events;
CREATE TRIGGER security_events_append_only
    BEFORE UPDATE OR DELETE ON security_events
    FOR EACH ROW EXECUTE FUNCTION sentinelpay_block_mutation();

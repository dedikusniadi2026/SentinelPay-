-- Enterprise RBAC vocabulary and customer payment-method metadata.
-- New staff roles are additive aliases with the same permission sets as their
-- existing counterparts; no existing row is rewritten.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN (
        'CUSTOMER',
        'ADMIN',
        'SUPER_ADMIN',
        'SECURITY_ADMIN',
        'SUPPORT',
        'SUPPORT_AGENT',
        'SUPPORT_MANAGER',
        'FINANCE',
        'FINANCE_OFFICER',
        'FINANCE_MANAGER',
        'TREASURY',
        'OPERATIONS',
        'OPERATIONS_MANAGER',
        'COMPLIANCE',
        'COMPLIANCE_MANAGER',
        'FRAUD_ANALYST',
        'RISK_ANALYST',
        'RISK_MANAGER',
        'AUDITOR',
        'SYSTEM_ADMIN',
        'DEVELOPER'
    ));

-- Customers save destination labels for reference. Full account numbers are
-- never accepted or stored; only the last four digits are kept.
CREATE TABLE IF NOT EXISTS payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL
        CHECK (kind IN ('BANK_ACCOUNT', 'CARD')),
    label VARCHAR(50) NOT NULL,
    institution VARCHAR(100) NOT NULL,
    account_last4 CHAR(4) NOT NULL
        CHECK (account_last4 ~ '^[0-9]{4}$'),
    currency CHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'REMOVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_user
    ON payment_methods(user_id, status, created_at DESC);

-- Savings goals: every goal owns a dedicated wallet so contributions,
-- withdrawals and progress are real ledger movements rather than earmarks.
-- Customer access is ownership-scoped in the service layer.

CREATE TABLE IF NOT EXISTS savings_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE RESTRICT,
    name VARCHAR(50) NOT NULL,
    target_amount NUMERIC(20,2) NOT NULL CHECK (target_amount > 0),
    currency CHAR(3) NOT NULL CHECK (currency IN ('IDR', 'USD')),
    target_date DATE,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT savings_goals_wallet_unique UNIQUE (wallet_id)
);

CREATE INDEX IF NOT EXISTS idx_savings_goals_user
    ON savings_goals(user_id, status, created_at DESC);

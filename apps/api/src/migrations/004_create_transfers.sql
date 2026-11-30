
CREATE TABLE IF NOT EXISTS transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES users(id)
        ON DELETE RESTRICT,

    from_wallet_id UUID NOT NULL
        REFERENCES wallets(id)
        ON DELETE RESTRICT,

    to_wallet_id UUID NOT NULL
        REFERENCES wallets(id)
        ON DELETE RESTRICT,

    amount NUMERIC(20, 2) NOT NULL
        CHECK (amount > 0),

    currency VARCHAR(3) NOT NULL
        CHECK (currency IN ('IDR', 'USD')),

    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
        CHECK (status IN ('COMPLETED')),

    idempotency_key UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT transfers_different_wallets
        CHECK (from_wallet_id <> to_wallet_id),

    CONSTRAINT transfers_idempotency_unique
        UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_transfers_user_created
    ON transfers(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transfers_from_wallet
    ON transfers(from_wallet_id);

CREATE INDEX IF NOT EXISTS idx_transfers_to_wallet
    ON transfers(to_wallet_id);

-- Refund requests with maker-checker separation:
-- support requests, finance approves, operations processes.
-- The requester can never approve or process their own request.

CREATE TABLE IF NOT EXISTS refund_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(24) NOT NULL
        CONSTRAINT refund_requests_reference_unique UNIQUE,
    transaction_id UUID NOT NULL
        REFERENCES transactions(id) ON DELETE RESTRICT,
    customer_user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE RESTRICT,
    amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN (
            'REQUESTED', 'APPROVED', 'REJECTED',
            'PROCESSING', 'PROCESSED', 'CANCELLED'
        )),
    requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_by UUID REFERENCES users(id) ON DELETE RESTRICT,
    decided_at TIMESTAMPTZ,
    decision_note TEXT,
    processed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
    processed_at TIMESTAMPTZ,
    resulting_transaction_id UUID
        REFERENCES transactions(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT refund_requests_requester_not_approver
        CHECK (decided_by IS NULL OR decided_by <> requested_by),
    CONSTRAINT refund_requests_requester_not_processor
        CHECK (processed_by IS NULL OR processed_by <> requested_by)
);

CREATE INDEX IF NOT EXISTS idx_refund_requests_status
    ON refund_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_requests_customer
    ON refund_requests(customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_requests_requester
    ON refund_requests(requested_by, created_at DESC);

-- One live or completed refund per transaction; rejected/cancelled requests
-- may be replaced by a new, corrected request.
CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_requests_live_transaction
    ON refund_requests(transaction_id)
    WHERE status IN ('REQUESTED', 'APPROVED', 'PROCESSING', 'PROCESSED');

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN (
        'WELCOME', 'TRANSFER', 'DEPOSIT', 'WITHDRAWAL',
        'SECURITY', 'LOGIN', 'SYSTEM', 'SUPPORT', 'REFUND'
    ));

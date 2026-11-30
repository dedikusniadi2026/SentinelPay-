-- Support tickets: customer requests, complaints, and staff responses.
-- Customer access is ownership-scoped in the service layer; staff access is
-- permission-gated by support:read / support:manage.

CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reference VARCHAR(24) NOT NULL,
    category VARCHAR(20) NOT NULL
        CHECK (category IN (
            'GENERAL', 'TRANSACTION', 'ACCOUNT',
            'PAYMENT', 'SECURITY', 'COMPLAINT'
        )),
    priority VARCHAR(10) NOT NULL DEFAULT 'NORMAL'
        CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN (
            'OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER',
            'RESOLVED', 'CLOSED'
        )),
    subject VARCHAR(140) NOT NULL,
    description TEXT NOT NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT support_tickets_reference_unique UNIQUE (reference)
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user
    ON support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status
    ON support_tickets(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned
    ON support_tickets(assigned_to, status);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    author_role VARCHAR(20) NOT NULL
        CHECK (author_role IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    body TEXT NOT NULL,
    internal BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket
    ON support_ticket_messages(ticket_id, created_at);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN (
        'WELCOME', 'TRANSFER', 'DEPOSIT', 'WITHDRAWAL',
        'SECURITY', 'LOGIN', 'SYSTEM', 'SUPPORT'
    ));

-- Widen refund status to accommodate AWAITING_SECOND_APPROVAL.
-- Migration 014 added the value to the CHECK constraint but the inherited
-- VARCHAR(20) limit truncated it, so the state could never be persisted.

ALTER TABLE refund_requests
    ALTER COLUMN status TYPE VARCHAR(30);

-- Keep event status columns aligned with the values the worker writes.
ALTER TABLE refund_requests
    DROP CONSTRAINT IF EXISTS refund_requests_status_check;

ALTER TABLE refund_requests
    ADD CONSTRAINT refund_requests_status_check
    CHECK (status IN (
        'REQUESTED', 'AWAITING_SECOND_APPROVAL', 'APPROVED', 'REJECTED',
        'PROCESSING', 'PROCESSED', 'EXPIRED', 'CANCELLED'
    ));

-- Outbox worker alignment.
-- 1. Track the last attempt so stale PUBLISHING claims can be recovered without
--    relying on created_at (which never changes after the row is inserted).
-- 2. Allow retention purges of old outbox events by cascading receipt and
--    delivery rows. Financial tables are unaffected: only event fan-out
--    bookkeeping is removed.

ALTER TABLE event_outbox
    ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_event_outbox_stale_claims
    ON event_outbox(status, last_attempt_at);

ALTER TABLE event_consumer_receipts
    DROP CONSTRAINT IF EXISTS event_consumer_receipts_event_id_fkey;

ALTER TABLE event_consumer_receipts
    ADD CONSTRAINT event_consumer_receipts_event_id_fkey
    FOREIGN KEY (event_id) REFERENCES event_outbox(id) ON DELETE CASCADE;

ALTER TABLE webhook_deliveries
    DROP CONSTRAINT IF EXISTS webhook_deliveries_outbox_event_id_fkey;

ALTER TABLE webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_outbox_event_id_fkey
    FOREIGN KEY (outbox_event_id) REFERENCES event_outbox(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_stale_claims
    ON webhook_deliveries(status, updated_at);

-- Explainable risk decisions and compliance case escalation workflow.
-- Risk scoring remains deterministic and rule-based; no machine-learning
-- model is implied by these columns.

ALTER TABLE transaction_risk_assessments
    ADD COLUMN IF NOT EXISTS assessment_version VARCHAR(20)
        NOT NULL DEFAULT 'rules-v1',
    ADD COLUMN IF NOT EXISTS decision VARCHAR(20) NOT NULL DEFAULT 'ALLOW'
        CHECK (decision IN ('ALLOW', 'REVIEW', 'BLOCK'));

CREATE INDEX IF NOT EXISTS idx_risk_assessments_decision
    ON transaction_risk_assessments(decision, created_at DESC);

ALTER TABLE compliance_cases
    ADD COLUMN IF NOT EXISTS escalation_level SMALLINT NOT NULL DEFAULT 0
        CHECK (escalation_level BETWEEN 0 AND 3),
    ADD COLUMN IF NOT EXISTS escalation_reason VARCHAR(500),
    ADD COLUMN IF NOT EXISTS escalated_by UUID
        REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_compliance_cases_sla
    ON compliance_cases(sla_due_at)
    WHERE status IN ('OPEN', 'INVESTIGATING');

CREATE TABLE IF NOT EXISTS compliance_case_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES compliance_cases(id) ON DELETE CASCADE,
    event_type VARCHAR(30) NOT NULL CHECK (event_type IN (
        'CREATED', 'UPDATED', 'STATUS_CHANGED', 'ASSIGNED', 'ESCALATED', 'NOTE'
    )),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    from_status VARCHAR(20),
    to_status VARCHAR(20),
    from_priority VARCHAR(10),
    to_priority VARCHAR(10),
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_case_events_case
    ON compliance_case_events(case_id, created_at ASC);

-- Existing cases receive an SLA based on their current priority. This is a
-- metadata backfill only; no case status or financial record is modified.
UPDATE compliance_cases
SET sla_due_at = created_at + CASE priority
    WHEN 'URGENT' THEN INTERVAL '4 hours'
    WHEN 'HIGH' THEN INTERVAL '24 hours'
    WHEN 'NORMAL' THEN INTERVAL '72 hours'
    ELSE INTERVAL '7 days'
END
WHERE sla_due_at IS NULL
  AND status IN ('OPEN', 'INVESTIGATING');

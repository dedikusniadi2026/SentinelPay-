# AGENTS.md

## Production data sources

This app does not ship a third-party APM agent. Operational evidence comes from components inside the repository:

- Structured JSON logs written by `src/common/observability/json-logger.ts`; every request carries a correlation id (`X-Request-Id`) that is also returned to the client.
- In-process HTTP metrics at `GET /api/v1/admin/operations/metrics` (request counts, durations, error rates, memory) and health probes at `/api/v1/health/live` and `/api/v1/health/ready`.
- Durable business events in the `event_outbox` table with an attempt counter, `DEAD_LETTER` status and an operator-facing replay endpoint. `pnpm --filter @sentinelpay/api verify:outbox` reports pending and dead-lettered rows.
- Audit evidence in `audit_events` and `data_access_logs` for privileged and privacy-sensitive actions.

When a task depends on how the app behaves in production, read those sources first rather than guessing from code alone. Do not add a hosted telemetry dependency without an explicit decision and the corresponding credentials; none is configured in this repository.

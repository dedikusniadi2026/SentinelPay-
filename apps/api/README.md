# SentinelPay API

NestJS 12 (ESM, strict TypeScript) service for the SentinelPay banking demo. It owns authentication, RBAC, the double-entry ledger, transactional outbox, privacy and governance workflows, BI aggregation and release records.

## Requirements

- Node.js 24+
- pnpm 10+
- PostgreSQL 17 and Redis 7 (use `pnpm infra:up` from the repository root)

## Setup

```bash
# from the repository root
pnpm install
cp .env.example .env       # fill in local values; never commit real secrets
pnpm --filter @sentinelpay/api migrate
pnpm --filter @sentinelpay/api dev
```

The API listens on `API_PORT` (default `3000`) and serves OpenAPI at `http://127.0.0.1:3000/docs`.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm --filter @sentinelpay/api dev` | Watch mode |
| `pnpm --filter @sentinelpay/api build` | Compile to `dist/` |
| `pnpm --filter @sentinelpay/api typecheck` | `tsc --noEmit` |
| `pnpm --filter @sentinelpay/api lint` | oxlint |
| `pnpm --filter @sentinelpay/api test` | Unit tests |
| `pnpm --filter @sentinelpay/api test:e2e` | Reset the test database, then run the e2e suite |
| `pnpm --filter @sentinelpay/api migrate` | Apply pending SQL migrations (advisory-locked, checksummed) |
| `pnpm --filter @sentinelpay/api verify:outbox` | Report pending and dead-lettered outbox events |

The e2e runner uses `sentinelpay_test` and Redis logical database 1. It never touches the development database.

## Observability

There is no third-party APM agent bundled. The service provides:

- Structured JSON logs (`src/common/observability/json-logger.ts`) with a per-request `X-Request-Id` returned to the caller.
- HTTP request metrics (count, status, duration, memory) at `GET /api/v1/admin/operations/metrics`.
- Liveness and readiness probes at `/api/v1/health/live` and `/api/v1/health/ready`.
- A durable `event_outbox`, `event_consumer_receipts` and `webhook_deliveries` ledger for event delivery evidence.

## Security model

- Server-side sessions in Redis with an HttpOnly `sentinel.sid` cookie; the browser never stores credentials or tokens.
- CSRF protection on state-changing routes via `X-CSRF-Token` from `GET /api/v1/auth/csrf`.
- Origin allow-list, Helmet headers, Redis-backed throttling, permission guards and resource-ownership checks.
- Financial amounts are stored and computed as integer minor units; JavaScript floating point is not used for money.

See `docs/SECURITY.md` and `docs/threat-model.md` for the full model and residual risks.

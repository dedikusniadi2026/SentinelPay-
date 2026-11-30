# SentinelPay — Performance and Scalability

Measured results from the repository's benchmark and load-test scripts. All
numbers below were produced on the development host against the dedicated
`sentinelpay_test` database; they are **not** production capacity claims.

## Environment and dataset

| Item | Value |
|---|---|
| Date of measurement | 2026-11-06 |
| Host | Windows 10.0.26300, Docker Desktop (WSL2 backend) |
| API runtime | Node.js v24.18.0, built `dist/main.js`, single process |
| PostgreSQL | 17 in `sentinelpay-postgres-1`, loopback 127.0.0.1:5434 |
| Redis | 7 in `sentinelpay-redis-1`, AOF enabled |
| API connection pool | `pg.Pool`, `max: 20` (`apps/api/src/common/database/database.service.ts`) |
| Dataset | 356 users, 448 transactions, 1,050 ledger entries, 176 outbox rows |
| Load-test Redis | logical DB 1 (isolated; never flushed) |

The dataset is small. Query plans on tables below a few thousand rows are
dominated by sequential scans because the planner correctly estimates that a
scan is cheaper than an index walk. Index effectiveness on high-cardinality
paths is visible in the plans, but a production-scale dataset is required
before drawing capacity conclusions.

## How to reproduce

```bash
pnpm build

# EXPLAIN ANALYZE, index/table statistics, pool latency
cd apps/api && node scripts/bench-db.mjs

# HTTP latency, Redis cache verification, concurrent-transfer integrity
cd apps/api && node scripts/load-test.mjs
```

Both scripts are read-only against development data. `bench-db.mjs` targets the
test database by default; `load-test.mjs` starts the built API on port 3100
against the test database and Redis DB 1, and stops that exact child process
when done. `load-test.mjs` writes only real API-driven test records (users,
wallets, a deposit, transfers) into the E2E database; it does not seed fake
balances or fabricated history.

## Representative query plans

Median of 7 `EXPLAIN (ANALYZE, BUFFERS)` runs per query, warm cache:

| Query | Median | p95 | Access path |
|---|---:|---:|---|
| Customer transaction history (20 rows) | 0.040 ms | 0.050 ms | `idx_transactions_user_created` |
| Admin transaction list (status + newest 50) | 0.127 ms | 0.180 ms | `idx_transactions_created` + `users_pkey` |
| Ledger entries for one transaction | 0.094 ms | 0.114 ms | `idx_ledger_journals_transaction` + `idx_ledger_entries_journal` |
| Wallet balance derived from ledger | 0.066 ms | 0.102 ms | `idx_ledger_entries_account` + seq scan on the small accounts table |
| Journal debit/credit balance | 0.058 ms | 0.073 ms | `idx_ledger_entries_journal` |
| Outbox due events (worker claim scan) | 0.082 ms | 0.140 ms | seq scan on 176 rows; `idx_event_outbox_pending` exists for scale |
| Risk assessments awaiting decision | 0.079 ms | 0.096 ms | seq scan on 129 rows; `idx_risk_assessments_decision` exists for scale |
| BI daily volume, 30 days | 0.444 ms | 0.528 ms | seq scan on 448 rows; `idx_transactions_created` for scale |
| Compliance cases past SLA | 0.036 ms | 0.046 ms | seq scan on 2 rows; `idx_compliance_cases_sla` |

Observations:

- Every high-cardinality path (transaction history, admin list, ledger by
  transaction/journal) used an index and stayed below 0.15 ms.
- The outbox due-event query filters `status IN ('PENDING','FAILED') AND
  available_at <= NOW()`. The composite index
  `idx_event_outbox_pending(status, available_at, created_at)` matches the
  worker claim pattern. At 176 rows PostgreSQL prefers a sequential scan;
  this is expected and not a missing-index signal.
- Sorts were in memory (`quicksort` / `top-N heapsort`) with no external sort.
- All sampled plans reported 0 shared block reads after warm-up.
- Wallet balance vs ledger produced **0 mismatches**.

Index inventory and usage are printed by `bench-db.mjs`
(`pg_stat_user_indexes`, `pg_stat_user_tables`). The indexes added in migration
014 for reporting, queues and retention scans were exercised by the E2E and
load tests (`idx_transactions_created`, `idx_transactions_user_created`,
`idx_ledger_entries_account`, `idx_event_outbox_pending`,
`idx_webhook_deliveries_pending`, `idx_security_events_user_created`).

### Redundant indexes (low-priority debt)

Prefix-redundant indexes remain from earlier migrations:

- `idx_refund_requests_status(status)` is a prefix of
  `idx_refunds_status_created(status, created_at DESC)`.
- `idx_wallets_user_id(user_id)` is a prefix of
  `idx_wallets_user_status(user_id, status)`.

They cost write amplification but are harmless at current volume. Removing them
was intentionally deferred to avoid a schema migration late in this cycle; drop
them in a reviewed migration once index usage over a full retention window is
available.

## Connection pool (PostgreSQL)

Measured with a `pg.Pool` of `max: 20` against the same instance:

| Mode | Queries | p50 | p95 | p99 | Throughput |
|---|---:|---:|---:|---:|---:|
| Sequential | 200 | 0.92 ms | 1.05 ms | — | 1,074 qps |
| Concurrency 10 | 300 | 2.01 ms | 2.83 ms | 22.07 ms | 3,799 qps |
| Concurrency 20 | 300 | 3.23 ms | 7.83 ms | 43.89 ms | 4,232 qps |

The pool is sized at 20 for a single API replica. With N replicas the cluster
would open up to `20 × N` connections; PostgreSQL `max_connections` must be sized
accordingly, or a PgBouncer pooler introduced before scaling out. This has not
been load-tested with multiple replicas.

## API load test

Built API, loopback network, JSON request logging set to `error`:

| Endpoint | Requests | Concurrency | p50 | p95 | p99 | RPS |
|---|---:|---:|---:|---:|---:|---:|
| `GET /health/live` | 400 | 20 | 16.13 ms | 25.91 ms | 31.45 ms | 1,159 |
| `GET /health/ready` | 200 | 10 | 14.11 ms | 21.65 ms | 46.69 ms | 632 |
| `GET /wallets` (session auth) | 500 | 20 | 37.08 ms | 47.31 ms | 101.27 ms | 511 |
| `GET /transactions?pageSize=20` | 300 | 10 | 22.33 ms | 27.79 ms | 34.55 ms | 434 |
| `GET /admin/bi/overview` (cache hit) | 60 | 5 | 13.83 ms | 15.14 ms | 15.51 ms | 359 |

All requests returned the expected status (no failures). Residency set grew from
175.7 MB to 232.6 MB during the run; the API process consumed 5.3 s of CPU.
`docker stats --no-stream` after the run showed PostgreSQL at 116.7 MiB and
Redis at 8.8 MiB, both near idle (0.02% / 0.40% CPU).

### Redis caching (BI overview)

The BI overview caches its assembled report in Redis for 30 seconds
(`sentinelpay:cache:bi:overview:<from>:<to>`). The implicit "now" upper bound is
bucketed to the 30-second cache window so repeated requests share one key.

| Call | Result |
|---|---|
| First call | 30.17 ms, `cache.hit = false` |
| Second call | `cache.hit = true` |
| 60 cached calls, concurrency 5 | p50 13.83 ms, p95 15.14 ms |

Cache failures are fail-open: a Redis error falls through to the database and
never blocks reporting.

## Concurrent transfer integrity

Setup: a fresh USD source wallet funded with **100.00** through the real deposit
endpoint, and an empty destination wallet owned by the same customer. Nine
unique transfers of **12.00** were issued concurrently, followed by one
idempotency replay (the transfer route allows 10 requests per user per minute,
so the test stays inside the configured limit instead of weakening it).

| Check | Result |
|---|---|
| Unique concurrent attempts | 9 |
| Completed | 8 |
| Rejected — insufficient funds | 1 |
| Unexpected statuses | 0 |
| Source balance | 4.00 (expected) |
| Destination balance | 96.00 (expected) |
| Transfer rows for the user | 8 |
| Outbox events written | 8 |
| Journals with unequal debits/credits | 0 |
| Wallet balance vs ledger mismatches | 0 |
| Idempotent replay | 201, same transaction id, 1 row for the key |
| Overall | **PASSED** |

This exercises wallet row locking (`SELECT ... FOR UPDATE`), the double-entry
posting, the transactional outbox insert inside the same database transaction,
and HTTP-level idempotency under concurrent load.

## Bottlenecks and recommendations

1. **Single API process.** Throughput is bounded by one Node.js event loop.
   The API is stateless (sessions in Redis, no in-memory rate-limit state), so
   it can be horizontally scaled behind a load balancer. This has not been
   exercised with multiple replicas in this environment.
2. **Connection pool math.** Define `max_connections` or add PgBouncer before
   adding replicas; 20 connections per replica is a deliberate ceiling.
3. **`/wallets` p99 under concurrency (≈101 ms).** The endpoint performs
   session lookup, user/role resolution and a wallet query per request.
   Short-lived caching of the authenticated user is a candidate, but it was not
   implemented because authorization freshness is a security trade-off.
4. **Small dataset.** Re-run both scripts against a restored production-sized
   backup (see `BACKUP_AND_RESTORE.md`) before capacity planning.
5. **Frontend bundle.** The web build reports a 921 kB minified entry bundle
   (239 kB gzip). Route-level code splitting is the main remaining frontend
   performance improvement.
6. **No WAL archiving / PITR.** Recovery point objective is the last logical
   backup; see `BACKUP_AND_RESTORE.md`. This is a recovery limitation, not a
   runtime bottleneck.

## What was not measured

- Multi-replica / horizontal scaling behaviour.
- Production-scale data volume and index bloat.
- WAN latency between clients and the API.
- Sustained soak performance (runs above are short bursts).
- Cloud infrastructure, autoscaling or CDN behaviour.

These require infrastructure and data that are not available in this
environment and must be validated during a pre-production performance test.

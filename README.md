# SentinelPay

SentinelPay is the customer-facing brand of this secure fintech workspace for
internal wallet transfers. It keeps balances in PostgreSQL, authenticates
through server-side Redis sessions, and records every transfer, deposit,
withdrawal, and reversal as a balanced double-entry journal.

> **Brand and identifiers:** the product name in the UI and documentation is
> **SentinelPay**. Package names (`@sentinelpay/*`), environment variables,
> database objects, Redis keys, storage keys, signed-header names
> (`X-SentinelPay-Signature`), and API routes keep the existing `sentinelpay`
> identifiers for compatibility. Only presentation copy changed.

- No fabricated balances or transactions: the UI renders only API data.
- No authentication material in browser storage: sessions stay in an
  HttpOnly cookie backed by Redis.
- Every state-changing request is CSRF-protected and ownership-checked.
- Every financial movement is atomic, idempotent where applicable, and posted
  to an append-only ledger.

## Contents

- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Environment setup](#environment-setup)
- [Running locally](#running-locally)
- [Database migrations](#database-migrations)
- [Docker](#docker)
- [RedisInsight](#redisinsight)
- [Testing and quality checks](#testing-and-quality-checks)
- [API documentation](#api-documentation)
- [Security architecture](#security-architecture)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)

## Architecture

```
Browser (React SPA, :5173)
   │  fetch/axios, credentials: include
   ▼
NestJS API (:3000, /api/v1)  ── Redis 7 (:6380)
   │   sessions, CSRF binding,       │  sessions + rate-limit buckets
   │   throttling, RBAC              │
   ▼                                 │
PostgreSQL 17 (:5434) ◄──────────────┘
   users, wallets, transactions, ledger, audit/security events
```

Production uses two API replicas behind nginx with least-connection load
balancing; nginx also serves the built SPA and terminates HTTP on port `8080`
(put a TLS terminator in front of it — see [Known limitations](#known-limitations)).

## Tech stack

| Layer | Technology |
|---|---|
| Web | React 19, TypeScript 6, Vite 8, React Router 8, TanStack Query 5, axios, React Hook Form + Zod, lucide-react |
| API | NestJS 12, TypeScript 6, `pg`, `express-session`, `connect-redis`, `ioredis`/`redis`, `argon2`, `helmet`, `@nestjs/throttler` with Redis storage, Swagger |
| Data | PostgreSQL 17, Redis 7 |
| Tests | Vitest (unit + e2e for API), Vitest + jsdom + Testing Library (web) |
| Tooling | pnpm 10 workspace, oxlint (API), ESLint 10 (web), Docker Compose, GitHub Actions |

## Prerequisites

- Node.js 24+ (the repo declares `>=22`; development used Node 24)
- pnpm 10 (`corepack enable` then `corepack prepare pnpm@10 --activate`)
- Docker Desktop (PostgreSQL and Redis containers)

## Environment setup

1. Create the root environment file from the template:

   ```bash
   cp .env.example .env
   ```

2. Fill every placeholder with your own values. Generate strong secrets, for
   example:

   ```bash
   openssl rand -base64 32   # SESSION_SECRET
   openssl rand -base64 24   # POSTGRES_PASSWORD
   openssl rand -base64 24   # REDIS_PASSWORD
   ```

3. Keep `DATABASE_URL` and `REDIS_URL` consistent with the `POSTGRES_*` and
   `REDIS_*` values. Percent-encode any URL-reserved characters appearing in a
   password.

| Variable | Purpose | Example shape |
|---|---|---|
| `NODE_ENV` | Runtime mode | `development` |
| `API_PORT` | API listen port | `3000` |
| `WEB_ORIGIN` | Exact allowed browser origin for CORS and CSRF | `http://127.0.0.1:5173` |
| `POSTGRES_HOST` / `POSTGRES_PORT` | PostgreSQL connection | `127.0.0.1` / `5434` |
| `POSTGRES_DB` / `POSTGRES_USER` | Database identity | `sentinelpay` / `sentinelpay_app` |
| `POSTGRES_PASSWORD` | Database password | generated secret |
| `REDIS_HOST` / `REDIS_PORT` | Redis connection | `127.0.0.1` / `6380` |
| `REDIS_PASSWORD` | Redis password | generated secret |
| `DATABASE_URL` | PostgreSQL connection string | `postgres://user:pass@host:port/db` |
| `REDIS_URL` | Redis connection string | `redis://:pass@host:port` |
| `SESSION_SECRET` | Session signing secret, at least 32 bytes | generated secret |
| `MFA_ENCRYPTION_KEY` | MFA/PIN encryption key; falls back to `SESSION_SECRET` | generated secret |
| `TRUST_PROXY` | Trust one proxy hop; production compose sets `true` | unset locally |
| `PUBLIC_APP_URL` | Browser-facing origin used in email links | `http://127.0.0.1:5173` |
| `MAIL_TRANSPORT` | `smtp` or `log` (local only); inferred from SMTP settings when unset | `log` locally |
| `MAIL_FROM` | Sender address, required with SMTP | `SentinelPay <no-reply@example.com>` |
| `SMTP_URL` / `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP connection; `SMTP_URL` wins when both are set | provider values |
| `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials when the URL does not include them | provider values |
| `ENABLE_API_DOCS` | Serve Swagger UI; disabled by default in production | `true` locally |
| `LOG_LEVEL` | JSON log threshold (`info`, `warn`, `error`, `debug`, `verbose`) | `info` |
| `THROTTLE_DEFAULT_LIMIT` / `AUTH_THROTTLE_LIMIT` | Requests per minute per client | `30` / `5` |
| `AUTH_DEBUG_TOKENS` | Return reset/verify tokens in API responses; **development only** | unset |

`apps/web/.env` contains only `VITE_API_BASE_URL`. Never commit `.env`,
`.env.local`, or any production environment file. They are ignored by git.

## Running locally

```bash
pnpm install
pnpm infra:up                                  # PostgreSQL + Redis containers
pnpm --filter @sentinelpay/api migrate         # apply SQL migrations
pnpm dev                                       # API + web in parallel
```

- Web: <http://127.0.0.1:5173>
- API: <http://127.0.0.1:3000/api/v1>
- Swagger UI: <http://127.0.0.1:3000/docs>
- Readiness: <http://127.0.0.1:3000/api/v1/health/ready>

Useful individual commands:

```bash
pnpm dev:api
pnpm dev:web
pnpm infra:status
pnpm infra:down          # stops containers; volumes are preserved
```

> Never run `docker compose down -v`, prune volumes, or reset the database to
> work around an issue. Those commands destroy user and audit data. Stop
> containers with `pnpm infra:down` instead.

Local recovery flows either use `MAIL_TRANSPORT=log` (the API logs the message
subject and masked recipient without the token) or set `AUTH_DEBUG_TOKENS=true`
to receive the verification/reset token in the API response. Debug tokens are
ignored when `NODE_ENV=production`. To exercise real email delivery locally,
configure SMTP and the same variables used in production.

## Database migrations

The runner is `apps/api/scripts/migrate.mjs`:

```bash
pnpm --filter @sentinelpay/api migrate
```

- Applies every `apps/api/src/migrations/NNN_name.sql` in filename order.
- Records a SHA-256 checksum in `schema_migrations`.
- Takes a PostgreSQL advisory lock so only one runner applies migrations.
- Refuses to continue if an already-applied migration was edited; add a new
  migration instead.
- Wraps each migration in its own transaction.

Migrations present:

| File | Purpose |
|---|---|
| `001_create_users.sql` | users table |
| `002_add_user_role.sql` | `USER` / `ADMIN` role |
| `003_create_wallets.sql` | wallets, one currency per wallet |
| `004_create_transfers.sql` | transfer ledger + idempotency key |
| `005_create_notifications.sql` | per-user notifications |
| `006_production_foundation.sql` | statuses/roles, sessions, security events, audit logs, preferences, unified transactions, double-entry ledger, backfill |
| `007_user_role_default.sql` | default role aligned with `CUSTOMER` |
| `008_rbac_roles.sql` | expanded staff role set (`SECURITY_ADMIN`, `SUPPORT`, `FINANCE`, `TREASURY`, `OPERATIONS`, `COMPLIANCE`, `FRAUD_ANALYST`, `AUDITOR`, `SYSTEM_ADMIN`, manager variants) and role index |
| `009_support_tickets.sql` | support tickets, conversation messages, internal notes, assignment, and the `SUPPORT` notification type |
| `010_refund_requests.sql` | refund requests, approval state machine, requester/approver/processor separation constraints, live-refund uniqueness, and the `REFUND` notification type |
| `011_savings_goals.sql` | savings goals, one dedicated wallet per goal, live balance/progress, archive state |
| `012_enterprise_rbac_payment_methods.sql` | additive enterprise role codes (`SUPPORT_AGENT`, `FINANCE_OFFICER`, `RISK_ANALYST` and peers) and the `payment_methods` metadata table |
| `013_extended_platform.sql` | MFA/PIN/devices, KYC and risk assessments, compliance cases, favorites, transfer templates, insights, platform settings |
| `014_engineering_maturity.sql` | transaction outbox, webhooks, governance/privacy requests, BI snapshots, release records |
| `015_outbox_worker_alignment.sql` | outbox attempt tracking and retention-safe cascade rules |
| `016_refund_status_width.sql` | widen refund status for second-level approval |
| `017_governance_controls.sql` | risk register, change management, control evidence, security incidents |
| `018_risk_escalation.sql` | explainable risk assessment versions and compliance case escalation |

See [docs/DATABASE.md](docs/DATABASE.md) for tables, constraints, posting
rules, and read-only reconciliation queries.

## Docker

### Development infrastructure

```bash
docker compose up -d          # or: pnpm infra:up
docker compose ps             # or: pnpm infra:status
```

Only PostgreSQL (`127.0.0.1:5434`) and Redis (`127.0.0.1:6380`) are containerized
in development; the app itself runs through Vite and Nest watch mode.

### Production-style stack

```bash
docker compose -f docker-compose.production.yml --env-file .env up -d --build
```

This builds and runs:

- `postgres` and `redis` (internal network, named volumes)
- `migrate` (runs once to completion before the API starts)
- `api1` and `api2` (two API replicas, internal network)
- `nginx` (serves the built SPA and proxies `/api/` to both replicas on `:8080`)

Production-only values required by `docker-compose.production.yml`:
`DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`, `WEB_ORIGIN`, `POSTGRES_DB`,
`POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`.

Expected connection targets inside the compose network are the service names
`postgres:5432` and `redis:6379`. Do not reuse development host/port values
inside the container network.

Never use `docker compose down -v` or delete the named volumes
(`sentinelpay-postgres`, `sentinelpay-redis`,
`sentinelpay-production-postgres`, `sentinelpay-production-redis`).

Full procedures: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## RedisInsight

RedisInsight is optional; it is not part of the compose files.

1. Add a standalone Redis database.
2. Host: `127.0.0.1`, port: `6380`.
3. Enable authentication and enter `REDIS_PASSWORD` from `.env`.
4. Leave TLS disabled locally.

Relevant key prefixes:

- `sentinel:sess:` — server-side sessions
- throttler bucket keys — Redis-backed rate limiting
- `sentinelpay-theme` — browser `localStorage` only; not a Redis key

Sessions are operational state. Inspect them, but do not delete or flush Redis
in a shared or production environment.

## Testing and quality checks

```bash
pnpm --filter @sentinelpay/api typecheck
pnpm --filter @sentinelpay/api lint
pnpm --filter @sentinelpay/api test
pnpm --filter @sentinelpay/api test:e2e

pnpm --filter @sentinelpay/web typecheck
pnpm --filter @sentinelpay/web lint
pnpm --filter @sentinelpay/web test

pnpm --recursive --if-present typecheck
pnpm --recursive --if-present build
```

E2E tests need the development PostgreSQL and Redis containers plus a valid
root `.env`. They create isolated throwaway users and clean them up.

Current verified baseline (2026-11-05):

- API: typecheck clean, oxlint 0 warnings/errors, 52/52 unit tests, 46/46 e2e
  tests across 12 files (including concurrency/idempotency, funding, reversals,
  admin RBAC, enterprise role least-privilege checks, MFA + transaction PIN +
  step-up, device/session controls, payment methods and favorites, transfer
  templates, spending insights, customer KYC, compliance cases and account
  freeze/unfreeze, platform settings, operations monitoring, staff permission
  enforcement, report permissions, CSV report/statement export, the support
  ticket workflow, the refund approval workflow and wallet-backed savings
  goals).
- Web: typecheck clean, ESLint clean, 53/53 unit tests (including the
  navigation/breadcrumb permission matrix), production build succeeds.
- `pnpm audit --prod`: no known vulnerabilities.
- API and web production images build successfully.
- Production compose configuration validates.

The web main bundle is 921.44 kB minified (239.55 kB gzipped), above Vite's
500 kB advisory; route-level code splitting is a future improvement.

CI runs quality checks, API E2E with PostgreSQL/Redis services, container image
builds, compose validation, a production dependency audit, and a gitleaks
secret scan. Dependabot tracks npm, GitHub Actions, and Docker updates.

## API documentation

Swagger UI is served at <http://127.0.0.1:3000/docs> (outside the `/api/v1`
prefix). Authenticated requests use the HttpOnly session cookie plus an
`X-CSRF-Token` header.

| Area | Endpoints |
|---|---|
| Auth | `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/mfa/verify`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/verify-email`, `POST /auth/email-verification`, `GET /auth/me`, `GET /auth/security`, `POST /auth/mfa/setup`, `POST /auth/mfa/setup/confirm`, `POST /auth/mfa/disable`, `POST /auth/mfa/recovery-codes`, `POST /auth/step-up`, `POST /auth/transaction-pin`, `DELETE /auth/transaction-pin`, `GET /auth/devices`, `DELETE /auth/devices/:id`, `GET /auth/security-events`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `POST /auth/sessions/revoke-others`, `POST /auth/logout` |
| Users | `GET /users/me`, `PATCH /users/me`, `GET /users/:id` |
| Wallets | `GET /wallets`, `POST /wallets`, `GET /wallets/:id`, `PATCH /wallets/:id` |
| Transfers | `GET /transfers`, `POST /transfers`, `GET /transfers/:id` |
| Transactions / funding | `GET /transactions`, `GET /transactions/:id`, `GET /transactions/statement` (CSV), `POST /transactions/deposits`, `POST /transactions/withdrawals` |
| Identity verification | `GET /kyc`, `POST /kyc` (manual review, no external KYC provider) |
| Insights | `GET /insights/spending?days=7..365` (real ledger aggregates) |
| Transfer templates | `GET /transfer-templates`, `POST /transfer-templates`, `PATCH /transfer-templates/:id`, `DELETE /transfer-templates/:id` |
| Notifications | `GET /notifications`, `GET /notifications/history`, `GET /notifications/unread-count`, `GET /notifications/preferences`, `PATCH /notifications/preferences`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` |
| Support | `GET /support/tickets`, `POST /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets/:id/messages`, `POST /support/tickets/:id/close` |
| Savings goals | `GET /savings-goals`, `POST /savings-goals`, `GET /savings-goals/:id`, `PATCH /savings-goals/:id`, `DELETE /savings-goals/:id`, `POST /savings-goals/:id/contributions`, `POST /savings-goals/:id/withdrawals` |
| Payment methods | `GET /payment-methods`, `POST /payment-methods`, `PATCH /payment-methods/:id/favorite`, `DELETE /payment-methods/:id` (last-four metadata only) |
| Refunds | `GET /refunds`, `GET /refunds/:id` (customer-scoped) |
| Admin refunds | `GET /admin/refunds/summary`, `GET /admin/refunds`, `GET /admin/refunds/:id`, `POST /admin/refunds` (`refunds:request`), `PATCH /admin/refunds/:id/decision` (`refunds:approve`), `PATCH /admin/refunds/:id/process` (`refunds:process`) |
| Admin | `GET /admin/dashboard`, `GET /admin/stats`, `GET /admin/users`, `GET /admin/users/page`, `GET /admin/users/:id`, `PATCH /admin/users/:id/status`, `PATCH /admin/users/:id/role`, `GET /admin/wallets`, `PATCH /admin/wallets/:id/status`, `GET /admin/transactions`, `GET /admin/transactions/:id`, `PATCH /admin/transactions/:id/review`, `POST /admin/transactions/:id/reverse`, `GET /admin/support/summary`, `GET /admin/support/agents`, `GET /admin/support/tickets`, `GET /admin/support/tickets/:id`, `PATCH /admin/support/tickets/:id` (`support:manage`), `POST /admin/support/tickets/:id/messages` (`support:manage`), `GET /admin/audit-logs`, `GET /admin/security-events`, `GET /admin/roles` (read-only catalog, `roles:read`), `GET /admin/fraud/summary` (`fraud:read`), `GET /admin/reconciliation`, `GET /admin/reports/financial`, `GET /admin/reports/transactions`, `GET /admin/reports/customers`, `GET /admin/reports/wallets`, `GET /admin/reports/export` (CSV, `reports:export`), `GET /admin/system/health` (read-only) |
| Admin compliance | `GET /admin/compliance/summary`, `GET /admin/compliance/kyc`, `PATCH /admin/compliance/kyc/:userId/review` (`kyc:review`), `GET /admin/compliance/alerts`, `PATCH /admin/compliance/alerts/:id`, `GET /admin/compliance/cases`, `POST /admin/compliance/cases`, `GET /admin/compliance/cases/:id`, `PATCH /admin/compliance/cases/:id`, `POST /admin/compliance/cases/:id/notes`, `POST /admin/compliance/users/:userId/freeze`, `POST /admin/compliance/users/:userId/unfreeze`, `GET /admin/compliance/export?type=KYC\|ALERTS` (CSV, audited) |
| Admin operations | `GET /admin/settings`, `PATCH /admin/settings/:key` (allow-listed keys), `GET /admin/operations/failed-attempts`, `GET /admin/operations/metrics`, `GET /admin/operations/jobs` |
| Health | `GET /health/live`, `GET /health/ready` |

All routes are under `/api/v1`. Authentication endpoints are throttled
strictly; mutations have per-handler buckets. The E2E suite raises the auth
limit through `AUTH_THROTTLE_LIMIT`, which must never be raised in production.
`POST /transactions/deposits` and `/withdrawals` are simulated cash movements
that post real ledger journals; they do not integrate a payment provider.

## Security architecture

- **Sessions** — Redis-backed `express-session`, HttpOnly `sentinel.sid`
  (`__Host-sentinel.sid` and `Secure` in production), `SameSite=Lax`, rolling
  30-minute lifetime with a 12-hour absolute cap, regenerated on login. The
  Security Center (`/security`) lists sessions and sign-in history; the history
  endpoint is scoped to the authenticated user.
- **MFA, PIN and step-up** — TOTP (RFC 6238, ±1 window, 6 digits) with
  AES-256-GCM-encrypted secrets derived through HKDF, one-time recovery codes,
  password confirmation for setup/disable, and a six-digit transaction PIN.
  When MFA or a PIN is configured, money movement requires step-up
  verification valid for five minutes; the API returns
  `403 { code: "STEP_UP_REQUIRED" }` otherwise. Failed logins lock the account
  for 15 minutes after five attempts.
- **Devices and sessions** — trust is tracked through a hashed device
  fingerprint (`X-Device-Id`, falling back to the user agent). Customers can
  list and revoke devices and sessions; revocation destroys the Redis session.
  New devices and recent failures feed transaction risk scoring.
- **Support tickets** — customer tickets are scoped to their owner; staff
  queues require `support:read`, while assignment, status changes and replies
  require `support:manage`. Internal notes are never returned to customers,
  staff writes are audited, and status changes notify the customer.
- **Savings goals** — every goal owns a dedicated wallet, so progress equals
  the wallet's real ledger balance. Contributions and withdrawals reuse the
  transfer engine (ownership, currency, limits, row locks and idempotency);
  goals are ownership-scoped, and a goal cannot be closed while it still holds
  money.
- **Refunds** — a request, a decision and a processing step are separate
  permissions (`refunds:request`, `refunds:approve`, `refunds:process`). The
  service rejects self-approval and self-processing for every role, including
  `SUPER_ADMIN`, and database `CHECK` constraints repeat the rule. Processing
  reclaims the request atomically, reverses the original ledger entry for the
  full amount, and reverts to `APPROVED` if the reversal fails. Requests,
  decisions and processing are audited and notify the customer.
- **CSRF** — a session-bound random token is required in `X-CSRF-Token` on
  every unsafe request; the `Origin` header must exactly match `WEB_ORIGIN`.
- **Passwords** — Argon2id hashes; profile changes verify the current password,
  revoke other sessions, and map unique violations to a generic conflict
  response.
- **Recovery** — hashed, expiring, single-use password-reset and
  email-verification tokens delivered over SMTP. Production requires
  `SMTP_URL` (or `SMTP_HOST`) and `MAIL_FROM`; the API refuses to start
  without them. Changing the account email requires the current password,
  clears verification, reissues a verification link, notifies the previous
  address, and signs out other sessions.
- **Authorization** — deny-by-default guards with a 32-entry permission catalog
  (`apps/api/src/auth/permissions.ts`) enforced by `PermissionsGuard`; 20 staff
  roles (21 role definitions including `CUSTOMER`) cover security, support,
  finance, treasury, operations, compliance, fraud, audit, system
  administration, developer/API, and manager variants.
  Customers hold only `self:portal`, while staff roles never do, which keeps the
  customer portal and the admin portal disjoint. Navigation groups, breadcrumbs,
  route guards and action buttons are generated from the server-provided
  permission list rather than hardcoded role checks, and the backend enforces
  every permission independently of the UI. Per-resource ownership plus
  protection against self/equal-or-higher account management remain in force.
- **Risk and compliance** — transaction risk scoring uses high-value, velocity,
  new-beneficiary, new-device, recent-failure and flagged-history signals;
  `HIGH` results flag the transaction and open an AML alert and case. KYC,
  alerts, cases and account freeze/unfreeze are manual workflows with audit
  records, notifications and session revocation. No external KYC, AML,
  sanctions-screening or payment-provider integration is connected, and the UI
  states this explicitly instead of pretending verification is automated.
- **Observability** — request-scoped correlation IDs via `AsyncLocalStorage`,
  JSON line logs, an in-process metrics snapshot (requests, status classes,
  latency, memory), liveness/readiness probes and an operations endpoint exposing
  database-pool and job-runner status. Logs never include credentials or
  session secrets.
- **Input handling** — global `ValidationPipe` with whitelist and
  non-whitelisted rejection; parameterized SQL only.
- **Transport/runtime hardening** — Helmet headers, CORS allowlist, nginx
  security headers and dotfile denial.
- **Abuse resistance** — Redis-backed throttling, with stricter buckets for
  auth and mutations; security events capture login failures and blocks.
- **Caching** — authenticated responses use a no-store interceptor.
- **Money integrity** — transfers execute in one PostgreSQL transaction with
  row locks and idempotency keys; deposits/withdrawals/reversals post balanced
  journals; the web app sums balances with `BigInt` minor units, never floating
  point.
- **Audit** — administrative action audit logs, append-only security events, and
  an audit record for every CSV report export.
- **Statements** — customer CSV statements are ownership-scoped, limited to a
  366-day range and 10,000 rows, and escaped against spreadsheet formula
  injection. Only the `Content-Disposition` header is exposed through CORS so
  the browser can reuse the server-provided filename.
- **Payment methods** — customers store destination labels and the last four
  digits only; full account numbers are never accepted or stored. Records are
  ownership-scoped, capped per customer, soft-deleted, CSRF-protected,
  throttled, and addition/removal is audited.
- **Secret hygiene** — `.env*` files are git-ignored and excluded from Docker
  build contexts; logs avoid connection strings and credentials.

See [docs/SECURITY.md](docs/SECURITY.md),
[docs/threat-model.md](docs/threat-model.md), and
[docs/owasp-top-10-2025.md](docs/owasp-top-10-2025.md) for the control mapping.

## Project structure

```
.github/                CI workflow, Dependabot
apps/
  api/                  NestJS API, migrations, Docker image
    src/auth/           sessions, CSRF, guards, Argon2, recovery
    src/users/          profile, user lookup
    src/wallets/        wallet CRUD
    src/transfers/      legacy transfer routes
    src/transactions/   transfer deposit/withdrawal/reversal engine
    src/ledger/         double-entry posting and reconciliation
    src/notifications/  notifications and preferences
    src/audit/          administrative audit logs
    src/security/       sessions registry, security events
    src/support/        tickets, messages, staff queue
    src/refunds/        refund requests, approval and processing workflow
    src/savings-goals/  goals, dedicated wallets, contributions
    src/risk/           KYC, AML alerts, cases, account freeze, risk scoring
    src/insights/       ledger-backed spending analytics
    src/transfer-templates/ saved transfer templates
    src/operations/     platform settings, failed attempts, runtime metrics
    src/common/         database, money, observability, interceptors
    src/admin/          admin APIs
    src/health/         liveness/readiness
  web/                  React SPA, Vite, Docker image
    src/app/            router, query client
    src/components/     shell (sidebar, topbar, layout)
    src/features/       auth, dashboard, wallets, savings-goals,
                        transactions, transfer-templates, insights, kyc,
                        notifications, profile, security, support, refunds,
                        help, theme, admin (KYC, compliance, settings,
                        operations), 404
    src/lib/            axios, CSRF, errors, BigInt money helpers
    src/routes/         route guards
packages/contracts/     shared TypeScript contracts
deploy/nginx/           production reverse proxy and SPA config
docs/                   progress, deployment, security, database, OWASP
docker-compose.yml      development PostgreSQL + Redis
docker-compose.production.yml
```

## Documentation

- [docs/PROGRESS.md](docs/PROGRESS.md) — checklist, verification log, blockers
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — topology, rollout, rollback, TLS
- [docs/SECURITY.md](docs/SECURITY.md) — controls, secret hygiene, reporting
- [docs/DATABASE.md](docs/DATABASE.md) — schema, ledger rules, reconciliation
- [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md) — backup and restore drills
- [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md) — go-live checklist
- [docs/threat-model.md](docs/threat-model.md) — assets, boundaries, threats
- [docs/owasp-top-10-2025.md](docs/owasp-top-10-2025.md) — OWASP mapping

## Known limitations

- New wallets start at `0.00`. Funding uses simulated deposit/withdrawal
  endpoints that post real ledger entries; there is no bank or payment-provider
  integration, and balances are never fabricated.
- Production cookies require HTTPS; terminate TLS in front of nginx.
- MFA (TOTP), recovery codes, a transaction PIN, device management and
  step-up authentication are implemented in-app. Email/SMS delivery of
  recovery codes and alerts still requires an operator provider.
- KYC, AML monitoring, sanctions screening and case management are manual,
  audit-backed workflows over locally stored data. No external KYC/AML/
  sanctions provider is connected, so automated identity verification and
  real-world screening are not operational.
- The transactional outbox relay runs as the compose `worker` service. There
  is no general-purpose job queue: reconciliation and reminder jobs are not
  scheduled, and the operations endpoint reports
  `backgroundJobs.runnerConfigured = false` instead of implying they run.
- Email delivery uses SMTP (verification, password reset, and email-change
  notices). SMS delivery is not implemented, and MFA recovery codes are shown
  only in-app at generation time.
- Support tickets support categories, priorities, assignment, internal notes
  and status changes. Escalation rules, SLA timers, ticket attachments and
  support-performance reporting are not implemented; the UI does not claim
  them.
- Refunds cover completed outgoing transfers and withdrawals and reverse the
  original ledger entry in full. Partial refunds, provider refunds and
  card-network refunds are not implemented; the UI does not offer them.
- Savings goals are wallet-backed earmarks, not interest-bearing products.
  Goal wallets appear in the wallet list; closing a goal keeps its ledger
  history and only removes it from the active goals view.
- Customer statements are downloadable as CSV only; PDF statements and
  emailed statements are not implemented.
- Admin bootstrap requires a reviewed SQL promotion of a registered account;
  see [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md).
- TLS termination, WAF/DDoS protection, and external monitoring are operator
  responsibilities.
- The web bundle exceeds Vite's 500 kB advisory; route-level code splitting is
  a future improvement.
- Development tooling has known advisories (currently `minimatch` via
  `@nestjs/cli`/`eslint`); production dependencies audit clean. Dependabot
  tracks updates.
- Admin-overview browser verification passes with a local demo staff account;
  the remaining admin sub-pages are covered by backend contracts and web
  typecheck/lint/tests/build rather than a browser walkthrough.

See [docs/PROGRESS.md](docs/PROGRESS.md) for the full checklist, verification
log, and blocker status.

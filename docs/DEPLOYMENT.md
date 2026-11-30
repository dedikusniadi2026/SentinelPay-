# SentinelPay — Deployment Guide

This guide describes the production-style Docker Compose stack in
[`docker-compose.production.yml`](../docker-compose.production.yml). It does not
assume a cloud provider, domain, or TLS certificate: those are supplied by the
operator.

> Never run `docker compose down -v`, prune Docker volumes, reset the database,
> or run `FLUSHALL` against Redis. The PostgreSQL and Redis volumes hold
> financial and audit data.

## Topology

```
Client ──HTTPS──▶ TLS terminator (operator-managed)
                        │  HTTP
                        ▼
                  nginx :8080 (SPA + /api/ proxy)
                        │
                 ┌──────┴──────┐
                 ▼             ▼
              api1:3000     api2:3000        (least_conn upstream)
                 │             │
                 └──────┬──────┘
                        ▼
        postgres:5432          redis:6379
      (named volume)         (named volume, AOF)
```

- `nginx` serves the built SPA and proxies `/api/` to both API replicas. It is
  the only published port (`8080`).
- `postgres` and `redis` are attached only to the internal `backend` network.
- `migrate` is a one-shot job that must complete before either API replica
  starts.
- `worker` runs the transactional-outbox relay and webhook deliverer
  (`apps/api/scripts/outbox-worker.mjs`) as a single instance. It recovers stale
  claims, expires stale refund requests, publishes outbox events, signs webhook
  requests with HMAC-SHA256 and retries with backoff before dead-lettering.
  Run exactly one worker per database; the claim query uses
  `FOR UPDATE SKIP LOCKED`, so a second instance is safe but unnecessary.
- The API runs as the unprivileged `node` user and is built from
  `--frozen-lockfile` installs.

## Prerequisites

- Docker Engine with Compose v2 on the target host.
- A root `.env` file (see [`.env.example`](../.env.example)) with production
  values. `.env` is git-ignored and excluded from Docker build contexts.
- A TLS terminator in front of nginx. Session cookies are `Secure` in
  production, so plain HTTP will not persist a login.
- An operator-owned domain and certificate. None are provided or invented by
  this repository.

## Required environment variables

Compose fails closed when a required value is missing (`:?` syntax).

| Variable | Required in production | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Inside the compose network use host `postgres` and port `5432`. |
| `REDIS_URL` | Yes | Use host `redis` and port `6379`. |
| `SESSION_SECRET` | Yes | At least 32 bytes. The API refuses to start otherwise. |
| `WEB_ORIGIN` | Yes | Exactly one origin, e.g. `https://pay.example.com`, with no trailing slash. Used for CORS, CSRF origin checks, and the nginx front door. |
| `PUBLIC_APP_URL` | Yes | Browser-facing origin used in verification and password-reset links, normally equal to `WEB_ORIGIN`. |
| `SMTP_URL` | Yes | SMTP connection URL, e.g. `smtps://user:password@smtp.example.com:465`. The API refuses to start in production without SMTP settings. |
| `MAIL_FROM` | Yes | Sender identity, e.g. `SentinelPay <no-reply@pay.example.com>`. |
| `ENABLE_API_DOCS` | Optional | Defaults to `false` in production. Set to `true` only on a private staging host; Swagger is not exposed publicly. |
| `POSTGRES_DB` | Yes | Database name. |
| `POSTGRES_USER` | Yes | Database role. |
| `POSTGRES_PASSWORD` | Yes | Generated secret. |
| `REDIS_PASSWORD` | Yes | Generated secret; Redis requires AUTH. |
| `NODE_ENV` | Fixed | Compose sets `production`. |
| `API_PORT` | Fixed | Compose sets `3000`. |
| `TRUST_PROXY` | Set by compose | Compose sets `true` because nginx is the only inbound hop. Leave it unset for local development. |
| `AUTH_THROTTLE_LIMIT` | Optional | Defaults to `5`. Never raise it in production; the E2E suite raises it only in CI. |
| `AUTH_DEBUG_TOKENS` | Do not set | Debug tokens are only exposed when `NODE_ENV !== production` and this flag is `true`. Leave unset in production. |
| `MFA_ENCRYPTION_KEY` | Recommended | At least 32 bytes, separate from `SESSION_SECRET`. Falls back to `SESSION_SECRET` when unset. |

Generate secrets with a CSPRNG, for example:

```bash
openssl rand -base64 32   # SESSION_SECRET
openssl rand -base64 24   # POSTGRES_PASSWORD
openssl rand -base64 24   # REDIS_PASSWORD
```

Percent-encode any URL-reserved characters in passwords before placing them in
`DATABASE_URL` / `REDIS_URL`.

## Build and start

```bash
# From the repository root, with .env populated for production.
docker compose -f docker-compose.production.yml --env-file .env config --quiet
docker compose -f docker-compose.production.yml --env-file .env up -d --build
docker compose -f docker-compose.production.yml --env-file .env ps
```

Expected services: `postgres` and `redis` healthy, `migrate` exited `0`,
`api1` and `api2` healthy, `worker` running, `nginx` running.

The `migrate` service runs `node apps/api/scripts/migrate.mjs` against
`DATABASE_URL`. It is checksum-verified, serialized with a PostgreSQL advisory
lock, and refuses edited, already-applied migrations. Add a new migration
instead of editing an applied one.

The `worker` service runs the outbox relay continuously and writes a heartbeat
to `system_settings` (`worker.outbox_heartbeat`) after every cycle. Confirm it
with:

```bash
docker compose -f docker-compose.production.yml --env-file .env logs --tail=20 worker
docker compose -f docker-compose.production.yml --env-file .env exec postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
  "SELECT value FROM system_settings WHERE key = 'worker.outbox_heartbeat'"
```

## Verification after start

```bash
curl -fsS http://127.0.0.1:8080/api/v1/health/ready
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/
```

`/api/v1/health/ready` must return `status: ok` with `postgres: ok` and
`redis: ok`. The SPA root must return `200` and must be requested through the
TLS terminator for a real login test.

Then verify over HTTPS:

- `Set-Cookie` for `__Host-sentinel.sid` includes `HttpOnly`, `Secure`,
  `SameSite=Lax`, `Path=/`.
- `GET /api/v1/auth/csrf` returns a token and `POST /api/v1/auth/login` succeeds
  with the `Origin` header set to `WEB_ORIGIN`.
- Security headers (`Content-Security-Policy`, `Permissions-Policy`,
  `Cross-Origin-Opener-Policy`, `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`) are present on SPA responses, and the API security
  headers are present on proxied responses.
- Verification and password-reset emails arrive from `MAIL_FROM` and their
  links point at `PUBLIC_APP_URL`.
- `/docs` is not served in production unless `ENABLE_API_DOCS=true`.
- `docker compose ... logs migrate` shows every migration applied or already
  present, with no errors.

## TLS termination

The stack serves plain HTTP on `:8080`. Put a terminator in front of it:

1. Point the terminator at `http://<host>:8080`.
2. Preserve the original `Host` and set `X-Forwarded-Proto: https`.
3. Restrict the port to the terminator where possible.
4. Keep the compose-provided `TRUST_PROXY=true`.

nginx overwrites `X-Forwarded-For` with its direct peer address, so the API
records the address of the process connecting to nginx. If a separate TLS
terminator sits in front, configure nginx `real_ip` for that proxy if you need
true end-client IPs in audit logs.

The `WEB_ORIGIN` value must match the browser-facing HTTPS origin exactly;
otherwise CSRF and CORS checks reject state-changing requests.

## Rollout and rollback

Rollout:

1. Back up PostgreSQL (see [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md)).
2. Pull/build the new images and run `migrate` before restarting the APIs.
3. Recreate `api1`, then `api2` (nginx retries the other replica).
4. Verify readiness and a login/transfer smoke test.

Rollback:

- Application code: redeploy the previous image tag/digest. Migrations are
  forward-only; do not reverse a migration unless a separate, reviewed script
  exists and a backup has been restored to a test database first.
- Never "fix" a bad rollout by deleting volumes or resetting the database.

## Operating notes

- **Logs:** `docker compose -f docker-compose.production.yml --env-file .env logs -f api1 api2 nginx`.
- **Scaling:** the API is stateless; sessions live in Redis. Add replicas and
  update the nginx upstream.
- **Redis:** sessions and throttler buckets are operational state. Losing Redis
  logs every user out; it does not corrupt balances.
- **PostgreSQL:** the only source of truth for balances and the ledger. Back it
  up and monitor it.
- **Secret rotation:** rotate `POSTGRES_PASSWORD`/`REDIS_PASSWORD` together with
  their URLs, and rotate `SESSION_SECRET` deliberately (it invalidates all
  sessions).

See also: [DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md),
[BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md),
[PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).

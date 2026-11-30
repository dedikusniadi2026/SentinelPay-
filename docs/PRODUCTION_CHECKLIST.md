# SentinelPay — Production Readiness Checklist

Use this before the first production deployment and before any significant
release. Each item should be evidenced by a command output, a screenshot, or a
signed-off record — not assumed.

## Secrets and configuration

- [ ] `.env` exists only on the host/secret store, is not committed, and is
      excluded from Docker build contexts.
- [ ] `SESSION_SECRET` is at least 32 random bytes and unique to this
      environment.
- [ ] `MFA_ENCRYPTION_KEY` is at least 32 random bytes and distinct from
      `SESSION_SECRET` (recommended; falls back to `SESSION_SECRET` if unset).
- [ ] `SMTP_URL` or `SMTP_HOST` is configured with working credentials, and
      `MAIL_FROM` is a verified sender domain. The API refuses to start in
      production without SMTP.
- [ ] `PUBLIC_APP_URL` matches the browser-facing HTTPS origin used in email
      links.
- [ ] `ENABLE_API_DOCS` is `false` (default) unless Swagger is intentionally
      exposed on a private staging host.
- [ ] `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are strong, unique, and stored in
      the secret manager.
- [ ] `DATABASE_URL` and `REDIS_URL` use the compose service names
      (`postgres`, `redis`) and correctly encoded passwords.
- [ ] `WEB_ORIGIN` is the exact HTTPS origin (no trailing slash, no wildcard).
- [ ] `AUTH_DEBUG_TOKENS` is unset.
- [ ] `AUTH_THROTTLE_LIMIT` is left at its default (`5`) or a reviewed value.
- [ ] `TRUST_PROXY=true` is present in the API container environment (compose
      sets it; nginx is the only inbound hop).
- [ ] No production credential appears in git, images, logs, or tickets.

## TLS and network

- [ ] TLS terminator is in front of nginx `:8080`, with a valid certificate.
- [ ] Plain HTTP redirects to HTTPS (or is closed).
- [ ] Only the terminator/nginx is reachable from outside; PostgreSQL and Redis
      are not published.
- [ ] `Set-Cookie` shows `__Host-sentinel.sid`, `Secure`, `HttpOnly`,
      `SameSite=Lax`, `Path=/`.
- [ ] Security headers are present on the SPA and API responses.
- [ ] CORS/CSRF accepts the production origin and rejects others.

## Build and images

- [ ] `pnpm install --frozen-lockfile` succeeds in CI.
- [ ] API and web images build from the lockfile (`containers` CI job or local
      `docker compose ... build`).
- [ ] Images are tagged and recorded by digest for rollback.
- [ ] `docker compose -f docker-compose.production.yml --env-file .env config --quiet`
      succeeds.
- [ ] Dependencies: `pnpm audit --prod --audit-level high` is clean.
- [ ] gitleaks secret scan is clean.
- [ ] Typecheck, lint, unit, E2E, and production build jobs are green.

## Database

- [ ] A fresh backup was taken before deployment.
- [ ] `migrate` completed with exit code `0`; `schema_migrations` contains all
      18 migrations with checksums.
- [ ] No applied migration was edited; new changes are new migration files.
- [ ] A restore rehearsal into an isolated database has been completed (see
      [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md)).
- [ ] Reconciliation reports zero unbalanced journals and zero negative wallet
      balances.
- [ ] Backup schedule, retention, encryption, and off-host storage are active.

## Admin bootstrap

There is no public admin signup. Create the first privileged account in a
controlled way:

1. Register a normal account through the UI or `POST /api/v1/auth/register`
   using an operator-controlled email and a strong password.
2. Verify the email if your process requires it.
3. As a database operator, promote exactly that account with a reviewed SQL
   statement, checking the affected row count:

   ```sql
   UPDATE users
   SET role = 'SUPER_ADMIN'
   WHERE email = 'operator@example.com'
     AND role = 'CUSTOMER'
   RETURNING id, email, role, status;
   ```

4. Confirm exactly one row was returned, then sign in and check
   `/admin/audit`.
5. Record the promotion in the operations log. This direct SQL bootstrap is
   outside `audit_logs`; subsequent role changes made through the admin UI are
   audited.

Never share the bootstrap account. Create named ADMIN/SUPER_ADMIN accounts
afterward and keep the bootstrap account disabled or minimally used.

## Verification after deployment

- [ ] `GET /api/v1/health/ready` returns `postgres: ok` and `redis: ok`.
- [ ] `GET /api/v1/health/live` returns OK.
- [ ] HTTPS login, CSRF-protected mutation, and logout succeed.
- [ ] Registration, email verification, and password reset emails arrive with
      links pointing at `PUBLIC_APP_URL`.
- [ ] Customer smoke test: view wallets, submit a deposit simulation, view the
      transaction and ledger-backed balance.
- [ ] Admin smoke test: dashboard, user directory, transaction review,
      reconciliation, audit and security pages.
- [ ] Unauthorized and cross-account requests return `401`/`403`, not data.
- [ ] Rate limiting rejects repeated failed logins.
- [ ] No secrets or stack traces appear in responses or logs.

## Operations

- [ ] Log aggregation and retention are configured for API, nginx, and
      database logs.
- [ ] Monitoring alerts on readiness failures, 5xx rate, disk usage, and
      failed migrations.
- [ ] Alerting exists for `LOGIN_FAILED`/`LOGIN_BLOCKED` spikes and for
      `USER_ROLE_CHANGED`/`TRANSACTION_REVERSED` events.
- [ ] Incident contacts and an on-call rota are documented.
- [ ] A rollback plan with previous image digests is recorded.
- [ ] A recovery-time/recovery-point objective has been agreed.
- [ ] Dependency and image update cadence (Dependabot) is reviewed.

## Explicit non-goals / known gaps

- [ ] Stakeholders accept that MFA (TOTP), recovery codes, transaction PIN and
      step-up are available, and that recovery codes are shown in-app rather
      than delivered by SMS.
- [ ] Stakeholders accept that KYC/AML/sanctions screening is a manual,
      audit-backed workflow with no external provider connected.
- [ ] Stakeholders accept that the outbox relay is deployed but scheduled
      reconciliation and reminder jobs are not.
- [ ] Stakeholders accept that email delivery depends on the configured SMTP
      provider and sender reputation, and that SMS is not supported.
- [ ] Stakeholders accept that TLS, WAF/DDoS protection, and external
      monitoring are operator responsibilities.
- [ ] No public deployment is performed without explicit owner authorization.

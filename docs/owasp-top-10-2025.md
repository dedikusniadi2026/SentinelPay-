# SentinelPay — OWASP Top 10:2025 Mapping

Last reviewed: 2026-11-05

Status reflects controls implemented and exercised by the API unit/E2E suites.
This mapping is evidence of specific controls, not a certification or a claim
that every risk in a category is eliminated.

| Category | Implemented control | Evidence |
|---|---|---|
| A01 Broken Access Control | Deny-by-default `AuthGuard`/`PermissionsGuard` with a 32-entry permission catalog and 21 role definitions, `self:portal` isolation for the customer portal, per-resource ownership checks, permission-derived navigation and route guards, backend authorization independent of the UI, protection against self/equal-or-higher account management | `permissions.spec.ts`, `auth.guard.spec.ts`, `resource-ownership.service.spec.ts`, `admin-rbac.e2e-spec.ts`, `navigation.test.ts`, `platform-features.e2e-spec.ts` |
| A02 Security Misconfiguration | Helmet, exact CORS origin allowlist, nginx security headers and dotfile denial, production `Secure`/`__Host-` cookie, internal-only database/Redis network, fail-closed compose variables | `configure-http-app.ts`, `deploy/nginx/default.conf`, `docker-compose.production.yml` |
| A03 Software Supply Chain Failures | Frozen lockfile installs, pinned package versions, images built from the lockfile, Dependabot, gitleaks scan, production dependency audit | `pnpm-lock.yaml`, Dockerfiles, `.github/workflows/ci.yml`, `.github/dependabot.yml` |
| A04 Cryptographic Failures | Argon2id password hashing (19456 KiB, 2 iterations, 1 lane), SHA-256 hashed reset/verification tokens, signed server-side session cookie, secrets kept out of git/Docker context | `auth.service.ts`, `security.service.ts`, `.gitignore`, `.dockerignore` |
| A05 Injection | Global `ValidationPipe` with whitelist + non-whitelisted rejection, DTO constraints, parameterized SQL only | `configure-http-app.ts`, DTOs, services |
| A06 Insecure Design | Single-transaction transfers with row locks, idempotency keys, currency/status/balance/limit checks, fees in integer minor units, ownership boundaries, balanced double-entry journals | `transactions.service.ts`, `transfers.service.ts`, `ledger.service.ts`, `transfers.service.spec.ts`, `transactions.e2e-spec.ts` |
| A07 Authentication Failures | Redis sessions, regeneration on login, rolling expiry with absolute cap, session/device listing and revocation, strict auth throttling, current-password check, hashed single-use recovery tokens, TOTP MFA with encrypted secrets and one-time recovery codes, account lockout after five failures, optional transaction PIN and five-minute step-up for money movement | `auth.controller.ts`, `auth.service.ts`, `auth.guard.ts`, `totp.ts`, `auth-session.e2e-spec.ts`, `auth-recovery.e2e-spec.ts`, `platform-features.e2e-spec.ts` |
| A08 Software or Data Integrity Failures | Checksum-verified migrations with advisory lock; migration edits rejected; append-only balanced ledger; transaction review/reversal workflow | `scripts/migrate.mjs`, `ledger.service.ts`, `transactions.service.ts`, `transactions.e2e-spec.ts` |
| A09 Logging and Alerting Failures | Administrative `audit_logs` and append-only `security_events` for logins, MFA changes, password/status/role changes, compliance actions, reviews and reversals; correlation IDs and structured JSON logs; in-process metrics and readiness checks for PostgreSQL/Redis; safe error responses that avoid connection strings and credentials | `audit.service.ts`, `security.service.ts`, `admin.service.ts`, `common/observability`, `health.service.ts` |
| A10 Mishandling of Exceptional Conditions | Explicit `ROLLBACK` on every failure path, fail-closed guards, 401/403/409 responses instead of silent fallbacks, idempotent retry semantics | `transactions.service.ts`, `transfers.service.ts`, guard specs, E2E suite |

## Known gaps

- MFA (TOTP), recovery codes, transaction PIN, device management and step-up
  are implemented in-app. Recovery codes are shown in-app when generated; SMS
  delivery is not supported.
- No external KYC, AML or sanctions-screening provider is integrated. Those
  workflows are manual and audit-backed.
- The outbox relay runs as a dedicated worker; scheduled reconciliation and
  reminder jobs do not execute.
- Verification, password-reset, and email-change notices are delivered over
  SMTP. Tokens are hashed, expiring, and single-use; production requires
  `SMTP_URL` and `MAIL_FROM`.
- A production TLS terminator is required because production cookies are
  `Secure`.
- WAF/DDoS protection, external monitoring, and alert routing are operator
  responsibilities.
- Development tooling (`@nestjs/cli`, `eslint`) has a moderate transitive
  `minimatch` advisory; runtime dependencies audit clean.
- No independent penetration test or security certification has been
  performed.

Remaining work is tracked in [PROGRESS.md](PROGRESS.md). Deployment and backup
procedures are in [DEPLOYMENT.md](DEPLOYMENT.md) and
[BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

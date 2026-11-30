# SentinelPay — Security Policy

SentinelPay is a wallet and internal transfer platform. The controls below are
implemented in the codebase and exercised by unit or E2E tests. This document
is a control inventory, not a certification or a penetration-test report.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Report it privately
to the project owner with reproduction steps, affected endpoint, and impact.
Do not include real credentials, session cookies, or production data in the
report. Allow time for triage and a fix before disclosure.

## Assets

- User credentials, password hashes, and session identifiers.
- Wallet balances, transactions, and double-entry ledger records.
- Audit logs and security events.
- Database, Redis, and session-signing secrets.
- Deployment images and CI credentials.

## Trust boundaries

- Browser → nginx/TLS terminator → API.
- API → PostgreSQL.
- API → Redis.
- CI → image registry / deployment host.

## Authentication and sessions

- Passwords are hashed with **Argon2id** (19456 KiB, 2 iterations,
  parallelism 1) in [`auth.service.ts`](../apps/api/src/auth/auth.service.ts).
  Plaintext passwords are never stored or logged.
- Sessions are server-side in Redis (`sentinel:sess:`) with a 30-minute rolling
  lifetime and an absolute cap. The cookie is `HttpOnly`, `SameSite=Lax`, and
  `Path=/`; production uses `Secure` and the `__Host-` prefix.
- The session ID is regenerated on login, which prevents session fixation.
  Logout destroys the server-side session and clears the cookie.
- Changing a password requires the current password, revokes the user's other
  sessions, records a `PASSWORD_CHANGED` security event, and creates a
  notification.
- Sessions can be inspected and revoked from the Security Center
  (`/security`). Customers read only their own login and security history via
  `GET /auth/security-events`, which scopes every query to the authenticated
  user. Two-factor authentication and trusted-device enrollment are not
  implemented; the API and UI state this explicitly rather than simulating it.
- Password-reset and email-verification tokens are random 32-byte values; only
  their SHA-256 hashes are stored, with expiry (`30` minutes and `24` hours
  respectively) and single-use enforcement.
- `AUTH_DEBUG_TOKENS=true` exposes reset/verification tokens in API responses
  **only when `NODE_ENV !== production`**. Never enable it in production.
- Authentication endpoints are throttled (default 5 attempts per minute per
  client, `AUTH_THROTTLE_LIMIT`). Failed, blocked, and successful logins are
  recorded as security events.

## Authorization

Deny-by-default guards protect every route that is not explicitly public.
Authorization is permission-based rather than frontend role-name checks:

- `AuthGuard` loads the user and attaches the permissions resolved from the
  server-side matrix in `apps/api/src/auth/permissions.ts`.
- `RolesGuard` only limits a route to staff or customer audiences.
- `PermissionsGuard` requires every permission declared with
  `@RequirePermissions(...)` on a handler; a staff role without that permission
  receives `403` even if it is otherwise a valid admin role.
- The web app mirrors the same catalog (`apps/web/src/lib/permissions.ts`) to
  hide navigation and block routes, but the server remains the authority.

Permission catalog: `customers:read/manage`, `wallets:read/manage`,
`transactions:read/manage`, `refunds:read/request/approve/process`,
`kyc:read/review`, `fraud:read/manage`, `support:read/manage`,
`reports:read/export`, `audit:read`, `security:read/manage`,
`sessions:manage`, `system:read/manage`, `settings:read/manage`,
`roles:read/manage`, `api:manage`.

| Role | Permissions |
|---|---|
| `CUSTOMER` | none (customer API is ownership-scoped) |
| `SUPPORT` | customers, transactions, refunds read/request, support read/manage, reports read |
| `SUPPORT_MANAGER` | support plus reports export and audit read |
| `OPERATIONS` | customers/wallets/transactions read, transactions manage, refunds read/process, reports, audit |
| `OPERATIONS_MANAGER` | operations plus support management |
| `FINANCE` | customers read, wallets read/manage, transactions read/manage, refunds read/approve, reports, audit |
| `FINANCE_MANAGER` | finance plus settings read |
| `TREASURY` | wallets/transactions read, reports export, audit read |
| `COMPLIANCE` | customers/wallets/transactions/refunds read, KYC read/review, fraud read, reports, audit |
| `COMPLIANCE_MANAGER` | compliance plus settings and roles read |
| `FRAUD_ANALYST` | customers/wallets/transactions/refunds read, fraud read/manage, reports, audit |
| `RISK_MANAGER` | customers/wallets/transactions read, fraud read/manage, reports, audit |
| `AUDITOR` | read-only: customers, wallets, transactions, refunds, KYC, fraud, support, reports, audit, security, system, settings, roles |
| `SECURITY_ADMIN` | customers/transactions/reports/audit read, security read/manage, sessions manage |
| `SYSTEM_ADMIN` | reports/audit/security read, system read/manage, settings read, API manage |
| `DEVELOPER` | reports read, system read, settings read, API manage |
| `ADMIN` | all permissions except `roles:manage` and `refunds:approve` |
| `SUPER_ADMIN` | all permissions (break-glass role management) |

Separation of duties is encoded in the matrix and enforced again in the
service: support may request a refund, finance may approve it, and operations
may process it. No standard role holds request and approve together, and `ADMIN`
cannot approve refunds. `SUPER_ADMIN` may hold every permission as a
break-glass exception, but the refund service still rejects self-approval and
self-processing for that role, and database `CHECK` constraints
(`refund_requests_requester_not_approver`,
`refund_requests_requester_not_processor`) reject the same combinations.
Rejection requires a written note. Processing claims the request atomically,
posts a full ledger reversal, and reverts to `APPROVED` if the reversal fails.

Other authorization controls:

- Only `SUPER_ADMIN` can change roles.
- Ownership is enforced per resource: a user cannot read or mutate another
  user's wallet, transaction, session, notification, support ticket, refund or
  savings goal. Goal contributions and withdrawals reuse the transfer engine,
  so source/destination ownership and currency checks are enforced there.
- Support queues require `support:read`; assignment, status/priority changes
  and replies require `support:manage`. Internal notes are filtered out of
  every customer-facing ticket query, and staff writes are audited.
- Refunds require `refunds:read` to view; request, decision and processing use
  `refunds:request`, `refunds:approve` and `refunds:process` respectively. The
  server rejects acting on your own request at every stage, and customers can
  only read their own refunds.
- Administrators cannot change their own role/status or manage an account at an
  equal or higher privilege level; roles are ranked and both the UI and server
  enforce the rule.
- Suspended or closed accounts are refused at login and on authenticated
  requests.
- Customer tiers (verified/premium/restricted) are not separate roles yet; the
  current customer model uses one `CUSTOMER` role with account status and
  email verification.

## CSRF and browser isolation

- Every unsafe request requires the session-bound `X-CSRF-Token`; the value is
  compared with `timingSafeEqual`.
- The `Origin` header must exactly equal `WEB_ORIGIN`. CORS uses the same exact
  allowlist with `credentials: true`; only `Content-Disposition` is exposed so
  the browser can reuse the server-provided statement filename.
- Helmet sets baseline security headers; nginx adds `X-Content-Type-Options`,
  `X-Frame-Options: DENY`, and `Referrer-Policy`.
- The SPA stores only a theme preference in `localStorage`. No authentication
  token or session identifier is written to browser storage.

## Input and data handling

- Global `ValidationPipe` with `whitelist: true` and
  `forbidNonWhitelisted: true`; DTOs constrain every field.
- All SQL is parameterized; no string interpolation of user input.
- Authenticated responses pass through a no-store interceptor.
- Customer statements are read-only, scoped to `t.user_id = session user`,
  capped at 366 days and 10,000 rows, and escaped against spreadsheet formula
  injection before CSV serialization.
- Error responses do not include connection strings, credentials, or stack
  traces to clients.

## Money and ledger integrity

- Amounts are `NUMERIC(20, 2)` in PostgreSQL and `BigInt` minor units in
  application code. JavaScript floating point is never used for financial
  calculations.
- A journal is rejected unless total debits equal total credits
  ([`ledger.service.ts`](../apps/api/src/ledger/ledger.service.ts)).
- Transfers run in a single database transaction with row locks, re-check
  balance/status/currency, and use a unique `(user_id, idempotency_key)` to
  prevent double spending and duplicate capture.
- Deposits, withdrawals, and reversals post balanced journals; the ledger is
  append-only via restricted foreign keys.
- Reconciliation is read-only and reports unbalanced journals and negative
  wallet balances ([DATABASE.md](DATABASE.md)).

## Abuse resistance

- Redis-backed throttling with stricter auth and per-mutation buckets.
- Transaction and funding limits are enforced server-side per currency.
- Repeated failures are visible as security events for administrators.

## Auditability

- `audit_logs` records administrative actions (status/role/wallet changes,
  transaction review and reversal, refund requests/decisions/processing, CSV
  report exports) with actor, target, metadata, IP, and user agent.
- `security_events` records authentication and account security activity.
- The admin system-health view requires `system:read`, is read-only, and
  returns dependency status and counters only — never secrets or connection
  strings.
- Both tables keep actor identifiers without hard foreign keys so records
  survive account deletion and cannot be rewritten by it.

## Secret hygiene

- `.env*` files are git-ignored and excluded from Docker build contexts.
- CI uses placeholder values for compose validation and repository secrets for
  real deployments; no production credential is committed.
- Logs avoid connection strings and credentials. Do not print secrets when
  debugging.

## Dependency posture

- Runtime dependencies: `pnpm audit --prod` reports no known vulnerabilities.
- Development tooling currently has advisory noise from `@nestjs/cli` and
  `eslint` (transitive `minimatch`). These are build/dev dependencies and
  are not part of the production API image. Track upgrades via Dependabot.
- CI runs `pnpm audit --prod --audit-level high`, image builds, and a gitleaks
  secret scan.

## Known gaps

- MFA (TOTP), one-time recovery codes, a transaction PIN, device management and
  step-up verification are implemented. Email/SMS delivery of recovery material
  still requires an operator provider.
- No external KYC, AML or sanctions-screening provider is integrated. KYC
  review, alerts, cases and account freeze/unfreeze are manual, audited
  workflows; the UI states that no provider is connected.
- The outbox relay runs as a dedicated worker; scheduled reconciliation and
  reminder jobs are not executed. The operations endpoint reports this
  explicitly.
- Email delivery uses SMTP. Password-reset, verification, and email-change
  notices require a configured provider; SMS is not supported.
- TLS termination is operator-managed; the compose stack serves HTTP on
  `:8080`.
- Rate limiting is per-API-replica client identity. With `TRUST_PROXY=true`
  behind nginx the recorded client IP is accurate; without it, all traffic can
  appear to come from the proxy.
- No WAF, DDoS protection, or runtime anomaly detection is included.
- Refunds reverse the original ledger entry in full. Partial refunds and
  provider/card-network refunds are not implemented.
- Savings goals are wallet-backed earmarks, not deposits or interest-bearing
  products. A goal cannot be closed while its wallet holds a balance.
- Customer statements are CSV only; PDF and emailed statements are not
  implemented.
- This repository has not undergone an independent security assessment.

See [threat-model.md](threat-model.md) and
[owasp-top-10-2025.md](owasp-top-10-2025.md) for the control mapping.

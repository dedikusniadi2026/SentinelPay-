# SentinelPay — Implementation Progress

Last verified: 2026-11-06

This checklist tracks the master-prompt deliverables. Every item marked
complete below was verified against the running project; test counts and
commands are listed in the verification log.

## Page checklist

| # | Page | Route | Status |
|---|---|---|---|
| 1 | Login | `/login` | Complete |
| 2 | Registration | `/register` | Complete |
| 3 | Email verification | `/verify-email` | Complete |
| 4 | Forgot password | `/forgot-password` | Complete |
| 5 | Reset password | `/reset-password` | Complete |
| 6 | Dashboard | `/` | Complete |
| 7 | Wallets | `/wallets` | Complete |
| 8 | Wallet details | `/wallets/:walletId` | Complete |
| 9 | Transfers | `/transfers` | Complete |
| 10 | Transactions (filters, pagination, CSV statement download) | `/transactions` | Complete |
| 11 | Transaction details | `/transactions/:transferId` | Complete |
| 12 | Deposit / withdrawal (funding) | `/transactions` dialogs | Complete |
| 13 | Profile & settings | `/profile` | Complete |
| 14 | Security Center (MFA, PIN, devices, sessions, login history, alerts) | `/security` | Complete |
| 15 | Notification preferences | `/notifications` | Complete |
| 16 | Help & support | `/help` | Complete |
| 17 | Admin overview | `/admin` | Complete |
| 18 | Admin users | `/admin/users` | Complete |
| 19 | Admin user details | `/admin/users/:userId` | Complete |
| 20 | Admin wallets | `/admin/wallets` | Complete |
| 21 | Admin transactions | `/admin/transactions` | Complete |
| 22 | Admin transaction review | `/admin/transactions/:transactionId` | Complete |
| 23 | Admin audit log | `/admin/audit` | Complete |
| 24 | Admin security events | `/admin/security` | Complete |
| 25 | Admin reconciliation | `/admin/reconciliation` | Complete |
| 26 | Admin reports & analytics | `/admin/reports` | Complete |
| 27 | Admin system health | `/admin/system` | Complete |
| 28 | Admin profile | `/admin/profile` | Complete |
| 29 | Support Center (tickets, complaints, history) | `/support` | Complete |
| 30 | Admin support queue and ticket detail | `/admin/support`, `/admin/support/:ticketId` | Complete |
| 31 | Admin refund queue | `/admin/refunds` | Complete |
| 32 | Savings goals | `/savings-goals` | Complete |
| 33 | Payment methods (metadata only) | `/payment-methods` | Complete |
| 34 | Statements & reports (CSV export) | `/statements` | Complete |
| 35 | Role & permissions matrix | `/admin/roles` | Complete |
| 36 | Fraud & risk monitoring | `/admin/fraud` | Complete |
| 37 | Transfer templates | `/transfer-templates` | Complete |
| 38 | Spending insights | `/insights` | Complete |
| 39 | Identity verification (customer KYC submission) | `/kyc` | Complete |
| 40 | Identity review (manual KYC queue) | `/admin/kyc` | Complete |
| 41 | Compliance alerts, cases and account actions | `/admin/compliance` | Complete |
| 42 | Platform settings | `/admin/settings` | Complete |
| 43 | Operations & monitoring | `/admin/operations` | Complete |
| 44 | Privacy & Data (consents, export, erasure, own requests) | `/privacy` | Complete |
| 45 | Business Intelligence (operational vs accounting, exports) | `/admin/bi` | Complete |
| 46 | Privacy & Retention (DSR decisions, retention runs, access logs) | `/admin/privacy` | Complete |
| 47 | 404 | `*` | Complete |

All authenticated pages share the responsive shell (sidebar, topbar, theme
toggle, unread notification badge). Navigation is generated from the signed-in
user's server-provided permissions: OVERVIEW, FINANCIAL, ACCOUNT, ASSISTANCE
and ADMINISTRATION groups collapse independently, hide unauthorized items, and
mark the active route. Breadcrumbs resolve from the same navigation catalog.
Light and dark themes were screenshot verified for the customer pages through
the original verification run; the enterprise sidebar, breadcrumbs, payment
methods, statements and mobile drawer were re-verified in headless Chrome on
2026-11-05. On 2026-11-06 the customer Privacy & Data page, the admin Business
Intelligence page and the admin Privacy & Retention page were walked in headless
Chrome with real API sessions at 1440×1000 and 390×844, including the Indonesian
locale and the mobile layout. Admin governance, release and event-outbox
surfaces are API-only and covered by e2e tests rather than a browser walkthrough.

## Backend checklist

| Module | Endpoints | Status |
|---|---|---|
| auth | `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/mfa/verify`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/verify-email`, `POST /auth/email-verification`, `GET /auth/me`, `GET /auth/security`, `POST /auth/mfa/setup`, `POST /auth/mfa/setup/confirm`, `POST /auth/mfa/disable`, `POST /auth/mfa/recovery-codes`, `POST /auth/step-up`, `POST /auth/transaction-pin`, `DELETE /auth/transaction-pin`, `GET /auth/devices`, `DELETE /auth/devices/:id`, `GET /auth/security-events`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `POST /auth/sessions/revoke-others`, `POST /auth/logout` | Complete |
| identity verification | `GET /kyc`, `POST /kyc` (manual review workflow) | Complete |
| insights | `GET /insights/spending` | Complete |
| transfer templates | `GET /transfer-templates`, `POST /transfer-templates`, `PATCH /transfer-templates/:id`, `DELETE /transfer-templates/:id` | Complete |
| users | `GET /users/me`, `PATCH /users/me`, `GET /users/:id` | Complete |
| wallets | `POST /wallets`, `GET /wallets`, `GET /wallets/:id`, `PATCH /wallets/:id` | Complete |
| transfers / ledger | `POST /transfers`, `GET /transfers`, `GET /transfers/:id` | Complete |
| transactions | `GET /transactions`, `GET /transactions/:id`, `GET /transactions/statement` (CSV), `POST /transactions/deposits`, `POST /transactions/withdrawals` | Complete |
| admin | `GET /admin/dashboard`, `GET /admin/stats`, `GET /admin/roles`, `GET /admin/fraud/summary`, `GET /admin/users`, `GET /admin/users/page`, `GET /admin/users/:id`, `PATCH /admin/users/:id/status`, `PATCH /admin/users/:id/role`, `GET /admin/wallets`, `PATCH /admin/wallets/:id/status`, `GET /admin/transactions`, `GET /admin/transactions/:id`, `PATCH /admin/transactions/:id/review`, `POST /admin/transactions/:id/reverse`, `GET /admin/audit-logs`, `GET /admin/security-events`, `GET /admin/reconciliation`, `GET /admin/reports/financial`, `GET /admin/reports/transactions`, `GET /admin/reports/customers`, `GET /admin/reports/wallets`, `GET /admin/reports/export`, `GET /admin/system/health` | Complete |
| payment methods | `GET /payment-methods`, `POST /payment-methods`, `DELETE /payment-methods/:id` | Complete |
| notifications | `GET /notifications`, `GET /notifications/history`, `GET /notifications/unread-count`, `GET /notifications/preferences`, `PATCH /notifications/preferences`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` | Complete |
| support | `GET /support/tickets`, `POST /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets/:id/messages`, `POST /support/tickets/:id/close` | Complete |
| admin support | `GET /admin/support/summary`, `GET /admin/support/agents`, `GET /admin/support/tickets`, `GET /admin/support/tickets/:id`, `PATCH /admin/support/tickets/:id`, `POST /admin/support/tickets/:id/messages` | Complete |
| refunds | `GET /refunds`, `GET /refunds/:id` | Complete |
| admin refunds | `GET /admin/refunds/summary`, `GET /admin/refunds`, `GET /admin/refunds/:id`, `POST /admin/refunds` (`refunds:request`), `PATCH /admin/refunds/:id/decision` (`refunds:approve`), `PATCH /admin/refunds/:id/process` (`refunds:process`) | Complete |
| savings goals | `GET /savings-goals`, `POST /savings-goals`, `GET /savings-goals/:id`, `PATCH /savings-goals/:id`, `DELETE /savings-goals/:id`, `POST /savings-goals/:id/contributions`, `POST /savings-goals/:id/withdrawals` | Complete |
| admin compliance | `GET /admin/compliance/summary`, `GET /admin/compliance/kyc`, `PATCH /admin/compliance/kyc/:userId/review`, `GET /admin/compliance/alerts`, `PATCH /admin/compliance/alerts/:id`, `GET/POST /admin/compliance/cases`, `GET/PATCH /admin/compliance/cases/:id`, `POST /admin/compliance/cases/:id/notes`, `POST /admin/compliance/users/:userId/freeze`, `POST /admin/compliance/users/:userId/unfreeze`, `GET /admin/compliance/export` | Complete |
| admin operations | `GET /admin/settings`, `PATCH /admin/settings/:key`, `GET /admin/operations/failed-attempts`, `GET /admin/operations/metrics`, `GET /admin/operations/jobs` | Complete |
| privacy (customer) | `GET /privacy/consents`, `POST /privacy/consents`, `GET /privacy/requests`, `POST /privacy/requests/export`, `POST /privacy/requests/erasure` | Complete |
| admin privacy | `GET /admin/privacy/summary`, `GET /admin/privacy/requests`, `POST /admin/privacy/requests/:id/decision`, `GET /admin/privacy/retention-policies`, `POST /admin/privacy/retention/run`, `GET /admin/privacy/access-logs` | Complete |
| business intelligence | `GET /admin/bi/overview`, `GET /admin/bi/export?dataset=…` | Complete |
| events / outbox / webhooks | `GET /admin/events/summary`, `GET /admin/events/outbox`, `POST /admin/events/outbox/:id/replay`, `GET /admin/events/deliveries`, `POST /admin/events/deliveries/:id/replay`, `POST /admin/events/deliveries/replay-dead-letters`, `GET/POST /admin/webhooks`, `PATCH /admin/webhooks/:id`, `POST /admin/webhooks/:id/rotate-secret` | Complete |
| governance | `GET /admin/governance/summary`, `GET/POST /admin/governance/risk-register`, `GET/PATCH /admin/governance/risk-register/:id`, `GET/POST /admin/governance/access-reviews`, `GET /admin/governance/access-reviews/:id`, `PATCH /admin/governance/access-reviews/:id/items/:itemId`, `POST /admin/governance/access-reviews/:id/complete`, `GET/POST /admin/governance/change-requests`, `GET /admin/governance/change-requests/:id`, `POST /admin/governance/change-requests/:id/decision`, `POST /admin/governance/change-requests/:id/implement`, `GET /admin/governance/controls`, `GET/POST /admin/governance/incidents`, `GET/PATCH /admin/governance/incidents/:id`, `GET /admin/governance/privileged-activity` | Complete (API-only UI) |
| releases | `GET /admin/releases/summary`, `GET/POST /admin/releases`, `PATCH /admin/releases/:id/status`, `GET /admin/releases/feature-flags`, `PATCH /admin/releases/feature-flags/:key`, `GET /admin/releases/config-validation` | Complete (API-only UI) |
| health | `GET /health/live`, `GET /health/ready` | Complete |

The transaction engine lives in `TransactionsModule` and posts journals through
`LedgerService`. `AdminController`/`AdminService` expose the admin surface;
transfers, deposits, withdrawals, and reversals all produce rows in the shared
`transactions` table.

## Data and integrity checklist

- [x] PostgreSQL 17 is the only source of wallet balances and transactions.
- [x] Migrations `001`–`018` are applied through the checksum-verified runner
      with an advisory lock; changed applied migrations are rejected.
- [x] Migration `013` adds TOTP/PIN/recovery state, user devices, KYC profiles,
      risk alerts, compliance cases/notes, transfer templates, platform settings
      and payment-method favorites without destructive changes.
- [x] Migration `014` adds consents, privacy requests, data-access logs,
      retention policies, `event_outbox`, consumer receipts, webhook endpoints
      and deliveries, governance tables and BI indexes without destructive
      changes.
- [x] Migrations `015`–`018` align the outbox worker, widen refund status,
      add governance controls and risk escalation; all are additive.
- [x] Financial writes and their outbox rows commit in the same PostgreSQL
      transaction; consumers de-duplicate with `event_consumer_receipts`.
- [x] Privacy erasure excludes ledger, transaction and refund records; only
      non-financial profile/contact fields are anonymised after review.
- [x] Retention runs are dry-run by default, require explicit confirmation to
      execute, and never target financial or audit tables.
- [x] Transfers run in a single PostgreSQL transaction with row locks.
- [x] Transfers are idempotent: a reused key with a different payload returns
      `409`, an identical retry returns the original result.
- [x] Deposits, withdrawals, and reversals are idempotent and post balanced
      double-entry journals.
- [x] Wallet ownership, status, currency, balance, and limits are validated
      server-side.
- [x] Fees are computed with integer minor units (withdrawal: 0.5% rounded up,
      minimum IDR 2,500 / USD 1.00).
- [x] Money is handled with `BigInt` minor units in the web app; no
      floating-point arithmetic touches balances.
- [x] `LedgerService.postJournal` rejects unbalanced journals.
- [x] Admin metrics, reconciliation, and directories read live PostgreSQL data.
- [x] No fake balances, fabricated transactions, or placeholder production
      features remain.

## Security checklist

- [x] Server-side sessions in Redis (`sentinel:sess:`), HttpOnly cookie,
      `SameSite=Lax`, `Secure` and `__Host-` prefix in production, 30-minute
      rolling lifetime, 12-hour absolute cap.
- [x] Session ID rotated on login; logout destroys the session; sessions can be
      listed and revoked.
- [x] Argon2id password hashing (19456 KiB, 2 iterations, 1 lane); password
      changes require the current password and revoke other sessions.
- [x] Password reset and email verification use hashed, expiring, single-use
      tokens.
- [x] CSRF: session-bound token plus exact `Origin` allowlist on every
      state-changing request.
- [x] Granular RBAC: 32 permissions, 21 role definitions (20 staff plus
      `CUSTOMER`), a server-side `PermissionsGuard`, per-handler
      `@RequirePermissions`, and a mirrored frontend catalog for navigation and
      route gating.
- [x] TOTP MFA (RFC 6238, ±1 window) with AES-256-GCM-encrypted secrets,
      one-time recovery codes, password confirmation for setup/disable, and
      recovery-code regeneration. Login returns an MFA challenge instead of a
      session until a valid code is supplied.
- [x] Optional six-digit transaction PIN and five-minute step-up verification.
      Money movement requires step-up when MFA or a PIN is configured; the API
      returns `403 { code: "STEP_UP_REQUIRED" }` and the code path is covered by
      E2E tests.
- [x] Failed logins lock an account for 15 minutes after five attempts; lockout
      and suspicious sign-ins are recorded as security events.
- [x] Device registry with hashed fingerprints (`X-Device-Id`/user agent),
      per-device session revocation, and device/session lists scoped to the
      customer.
- [x] Transaction risk scoring (high value, velocity, new beneficiary, new
      device, recent failures, flagged history). `HIGH` scores flag the
      transaction and open an AML alert/case; failed attempts are recorded for
      operations review.
- [x] Manual KYC review, alert triage, case notes, account freeze/unfreeze and
      CSV exports are permission-gated, audited and notify the customer.
      Freezing revokes sessions; self-freeze and equal-or-higher targets are
      rejected.
- [x] Platform settings are allow-listed, typed, audited with previous/new
      values, and require `settings:manage` to change.
- [x] Observability exposes correlation IDs, JSON logs, in-process metrics,
      readiness/liveness and honest job-runner status; secrets are never logged.
- [x] Payment-method favorites are ownership-scoped, CSRF-protected and audited
      like the underlying metadata records.
- [x] `self:portal` is a customer-only entitlement absent from every staff
      role. Customer routes are wrapped in a permission guard, so staff cannot
      open the customer portal and customers cannot open administration even by
      typing a URL; the API enforces the same boundary independently.
- [x] `SUPPORT_AGENT`, `FINANCE_OFFICER` and `RISK_ANALYST` reuse reviewed
      least-privilege permission sets; no new role grants role management,
      refund approval, or the security feed by default.
- [x] Role & Permissions is a read-only catalog with live member counts; role
      assignment stays on the audited `PATCH /admin/users/:id/role` endpoint
      restricted to `roles:manage`.
- [x] Payment methods store only a label, institution, currency and the last
      four digits; full account/card numbers are rejected by DTO validation,
      records are ownership-scoped, capped at 10 active entries, soft-deleted,
      CSRF-protected, throttled and audited.
- [x] Refund separation of duties is encoded in the role matrix: support
      requests, finance approves, operations processes; no standard role holds
      request and approve together.
- [x] Ownership checks, deny-by-default guards, ranked roles, and
      self/equal-or-higher management protection.
- [x] Helmet headers, CORS allowlist, request validation with whitelist and
      non-whitelisted rejection.
- [x] Parameterized SQL throughout.
- [x] Redis-backed rate limiting, with stricter buckets on auth and mutations.
- [x] Security events for login success/failure/block, password and account
      changes, and role changes.
- [x] Customers can read only their own login and security history through
      `GET /auth/security-events`; the query is scoped to the authenticated
      user and never includes other accounts.
- [x] Administrative audit logs for status/role/wallet changes, transaction
      review/reversal, support ticket updates/replies, and CSV report exports.
- [x] Support tickets are ownership-scoped for customers; staff queues require
      `support:read`, mutations require `support:manage`, and internal notes are
      never returned by customer endpoints.
- [x] Refund requests enforce separation of duties in the service layer and as
      database checks: the requester can never approve or process their own
      refund, including `SUPER_ADMIN`.
- [x] Refund processing posts a real reversal through the ledger, rejects
      duplicate/live requests per transaction, and marks the original
      transaction `REVERSED`; no balance is fabricated.
- [x] Savings goals own a dedicated wallet; contributions and withdrawals run
      through the transfer engine with idempotency keys, and goals are
      ownership-scoped so another customer receives `404`.
- [x] A savings goal with a remaining balance cannot be closed; closure only
      archives the goal and closes its empty wallet, retaining ledger history.
- [x] Customer CSV statements are ownership-scoped, capped at 366 days and
      10,000 rows, escaped against spreadsheet formula injection, and served
      with `Content-Disposition` as the only CORS-exposed header.
- [x] Report viewing and export are separate permissions; system health is
      read-only and requires `system:read`.
- [x] Authenticated responses marked no-store.
- [x] No authentication token or session ID is stored in `localStorage`
      (only the theme preference is persisted).
- [x] Secrets are excluded from git and Docker build contexts.
- [x] Production dependency audit is clean.

## Verification log

| Check | Command | Result |
|---|---|---|
| API typecheck | `pnpm --filter @sentinelpay/api typecheck` | Pass |
| API lint | `pnpm --filter @sentinelpay/api lint` | 0 warnings, 0 errors (161 files) |
| API unit tests | `pnpm --filter @sentinelpay/api test` | 52/52 pass (9 files) |
| API e2e tests | `pnpm --filter @sentinelpay/api test:e2e` | 63/63 pass (14 files, run sequentially; MFA/PIN/step-up, templates, insights, payment favorites, KYC, compliance cases, freeze/unfreeze, settings, operations RBAC, privacy, BI, governance, releases, outbox and refund workflow included) |
| Outbox relay verification | `pnpm --filter @sentinelpay/api verify:outbox` | 22/22 checks pass (HMAC signature, delivery, retries, dead letter, stale-claim recovery, consumer receipt, heartbeat) |
| Migration state | `schema_migrations` on local PostgreSQL | `001`–`018` applied, checksums match |
| API build | `pnpm --filter @sentinelpay/api build` | Pass |
| Web typecheck | `pnpm --filter @sentinelpay/web typecheck` | Pass |
| Web lint | `pnpm --filter @sentinelpay/web lint` | Pass (0 problems) |
| Web unit tests | `pnpm --filter @sentinelpay/web test` | 61/61 pass (13 files; navigation/breadcrumb permission matrix, privacy, BI and admin privacy pages included) |
| Web build | `pnpm --filter @sentinelpay/web build` | Pass (989.70 kB / 254.14 kB gzip, warning only) |
| Production dependency audit | `pnpm audit --prod` | No known vulnerabilities |
| Full dependency audit | `pnpm audit` | 1 moderate advisory in dev tooling only (`minimatch` via `@nestjs/cli`/`eslint`) |
| Production compose config | `docker compose -f docker-compose.production.yml config --quiet` | Pass (postgres, redis, migrate, api1, api2, worker, nginx) |
| API production image | Docker build (`apps/api/Dockerfile`) | Pass (exit 0) |
| Web/gateway image | Docker build (`apps/web/Dockerfile`) | Pass (exit 0) |
| CI workflow syntax | `.github/workflows/ci.yml` reviewed | Valid; e2e, API build and outbox verification run in CI |
| Readiness | `GET /api/v1/health/ready` | `postgres: ok`, `redis: ok` |
| Demo role accounts (local dev DB) | Argon2 verification + real `POST /auth/login` per role | 18/18 accounts valid, ACTIVE, role matches; 17 staff roles reach `GET /admin/dashboard` (200), customer gets 403 |
| Visual check | Headless Chrome, 1440×1000 and 390×844 | Customer shell re-verified on 2026-11-05. On 2026-11-06 the customer Privacy & Data page, admin Business Intelligence and admin Privacy & Retention pages were walked with real customer and staff sessions: consistent data, Indonesian locale (`htmlLang=id`), mobile width 390 with no horizontal overflow, and no load errors. Governance, release and outbox admin surfaces remain API-only |
| Encrypted restore drill | `node scripts/backup-restore-drill.mjs` | Pass; row counts, migration checksums and ledger invariants match the source database (see `docs/BACKUP_AND_RESTORE.md`) |

Final consolidated re-run performed after documentation updates; see the
session report for exact output.

## Remaining blockers and known limitations

1. **Email delivery requires SMTP.** Password-reset, verification, and
   email-change notices are delivered over SMTP; production requires `SMTP_URL`
   and `MAIL_FROM`, and the API refuses to start without them. SMS is not
   supported. In development, `MAIL_TRANSPORT=log` or
   `AUTH_DEBUG_TOKENS=true` provides a local testing path.
2. **No external KYC/AML/sanctions provider.** Identity verification, alert
   generation, case management and account actions are manual, audit-backed
   workflows over locally stored data. Real regulatory screening requires a
   licensed provider and credentials; the UI states that no provider is
   connected.
3. **Production requires TLS in front of nginx.** Cookies are `Secure` in
   production, so the stack must be served over HTTPS by an operator-managed
   terminator.
4. **Admin bootstrap is SQL-based.** There is no public admin signup and no
   bootstrap CLI; the first `SUPER_ADMIN` is promoted with a reviewed SQL
   statement recorded in the operations log. See
   [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).
5. **Development-only dependency advisories.** `@nestjs/cli` and `eslint` pull
   a moderate transitive `minimatch` advisory in dev tooling; production
   dependencies audit clean. Dependabot tracks updates.
6. **Admin page-level browser walkthroughs are incomplete.** The admin
   overview, Business Intelligence and Privacy & Retention pages were walked in
   headless Chrome with a real staff session; every staff role is covered by API
   login plus `/admin/dashboard` authorization checks. The remaining admin
   sub-pages (KYC review, compliance, settings and operations) are verified by
   typecheck/lint/tests/build and backend E2E coverage, not by a browser
   session. Governance, release management and event-outbox administration are
   API-only and have no dedicated screens.
7. **Web bundle is 989.70 kB minified (254.14 kB gzipped)**, above Vite's
   500 kB advisory. Route-level code splitting is a future improvement.
8. **Support management is limited to the ticket workflow.** Escalation rules,
   SLA timers, attachments and support-performance reporting are not
   implemented; the UI does not claim them.
9. **Customer tiers are not separate roles.** The matrix models staff roles;
   customers remain a single `CUSTOMER` role with account status and email
   verification. Verified/premium/restricted tiers and their limits are not
   implemented.
10. **Refunds are full-amount only.** The refund workflow covers completed
    outgoing transfers and withdrawals and reverses the original ledger entry
    in full. Partial refunds, provider-side refunds and card-network refunds
    are not implemented; the UI does not offer them.
11. **Background processing is a single outbox worker.** The production compose
    stack runs one `worker` service that relays the transactional outbox,
    delivers webhooks with HMAC signatures and retries, and expires stale
    refunds. There is no general-purpose job queue, scheduler UI or distributed
    worker pool; scaling beyond one worker and cron-style scheduling are
    operator concerns. The worker heartbeat is written to `system_settings`.
12. **Legacy unreferenced files remain** (`apps/web/src/App.tsx`, `App.css`,
    `features/auth/LoginForm.tsx`, `LoginForm.css`). They are not imported by
    `main.tsx` or the router and can be removed in a cleanup change.
13. **Customer statements are CSV only.** PDF statements, scheduled statement
    delivery and emailed statements are not implemented; the UI offers only the
    CSV download.
14. **No seeded demo login uses the new role codes.** The local demo set has 18
    accounts covering the pre-existing staff roles; the additive
    `SUPPORT_AGENT`, `FINANCE_OFFICER` and `RISK_ANALYST` codes are not seeded
    there. They share the exact permission sets of `SUPPORT`, `FINANCE` and
    `RISK_MANAGER`, which are available for manual checks, and the new codes are
    covered by API E2E tests. Promotion in a shared database remains an operator
    action per the bootstrap procedure.

No public deployment has been performed. Doing so requires explicit owner
authorization and completion of [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).

The consolidated maturity assessment and final report is
[LAPORAN_AKHIR.md](LAPORAN_AKHIR.md).

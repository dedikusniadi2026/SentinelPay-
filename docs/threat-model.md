# SentinelPay Threat Model

Last reviewed: 2026-11-05

This is a working threat inventory for the wallet and internal transfer
platform. It is not a completed security assessment.

## Assets

- User credentials and Argon2id password hashes.
- Session identifiers and CSRF tokens.
- Wallet balances, transactions, and double-entry ledger records.
- Password-reset and email-verification tokens (stored hashed).
- Audit logs and security events.
- Database, Redis, and session-signing secrets.
- Production images and CI credentials.

## Actors

- Customer: authenticated wallet owner.
- Admin: support/operations role with user, wallet, and transaction review.
- Super admin: can additionally change roles.
- Unauthenticated visitor: can register, log in, and request recovery.
- Operator: deploys, backs up, and bootstraps the first admin.
- Attacker: external or malicious authenticated user.

## Trust boundaries

- Browser → TLS terminator → nginx → API.
- API → PostgreSQL (financial source of truth).
- API → Redis (sessions, throttler state).
- CI → image registry → deployment host.
- Operator → database/secret store.

## Threats and mitigations

| Threat | Impact | Mitigation |
|---|---|---|
| Credential stuffing / brute force | Account takeover | Auth throttling, Argon2id, generic login errors, `LOGIN_FAILED`/`LOGIN_BLOCKED` events |
| Session theft / fixation | Account takeover | HttpOnly `Secure` `__Host-` cookie, regeneration on login, rolling + absolute expiry, server-side revocation |
| CSRF | Unauthorized mutations | Session-bound `X-CSRF-Token` with `timingSafeEqual`, exact `Origin` check, `SameSite=Lax` |
| IDOR / broken access control | Cross-account data access | Deny-by-default guards, ownership checks, role hierarchy, admin self-management restrictions |
| SQL injection | Data breach / corruption | Parameterized SQL, strict DTO validation with whitelist rejection |
| Double spend / replay | Financial loss | Single DB transaction, row locks, unique idempotency key, balance re-check |
| Unbalanced or tampered ledger | Incorrect books | Balanced-journal assertion, append-only entries, review/reversal workflow, read-only reconciliation |
| Floating-point rounding | Financial discrepancy | `BigInt` minor units and SQL `NUMERIC(20,2)` |
| Secret leakage | Full compromise | Git/Docker-context exclusion, no secrets in logs or docs, gitleaks in CI |
| Dependency compromise | Supply-chain compromise | Frozen lockfile, pinned versions, Dependabot, production audit, image builds |
| Destructive operations / data loss | Loss of financial records | Operator docs forbid volume deletion, DB resets, `FLUSHALL`; backup/restore runbook |
| Token interception in recovery | Account takeover | 32-byte random tokens, SHA-256 at rest, expiry, single use, no token logging |
| Malicious admin action | Abuse of privilege | Audit logs for status/role/wallet/review/reversal actions, role hierarchy, no self-promotion |
| Denial of service | Unavailability | Request size limits, throttling, proxy timeouts, least-connection upstream |

## Residual risks

- MFA is available but opt-in; accounts without it rely on password strength,
  lockout, and session revocation.
- Email delivery depends on SMTP and sender reputation; SMS is not supported.
  Recovery codes are shown in-app at generation time.
- TLS, WAF/DDoS protection, monitoring, and alert routing are external.
- Redis loss signs users out and resets throttling but does not corrupt the
  ledger.
- A compromised operator account or database credentials remain high-impact;
  least privilege and secret rotation are required.

## Required operator safeguards

- Terminate TLS with a valid certificate and set `TRUST_PROXY=true` when nginx
  is the only hop.
- Keep PostgreSQL and Redis off the public network.
- Rotate secrets, restrict secret-store access, and review audit logs.
- Test backups and restores; never delete data volumes to resolve incidents.
- Monitor readiness, 5xx rates, login failures, role changes, and reversals.

See [SECURITY.md](SECURITY.md) and [owasp-top-10-2025.md](owasp-top-10-2025.md).

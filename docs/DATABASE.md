# SentinelPay — Database Guide

PostgreSQL 17 is the system of record for identity, wallets, transactions,
ledger entries, notifications, audit records and security events. Redis only
stores sessions and rate-limit state.

## Migration workflow

```bash
pnpm --filter @sentinelpay/api migrate
```

`apps/api/scripts/migrate.mjs`:

- applies `apps/api/src/migrations/NNN_name.sql` in filename order;
- records a SHA-256 checksum in `schema_migrations`;
- takes a PostgreSQL advisory lock so concurrent runners serialise;
- refuses to run if an already-applied migration changed;
- wraps each migration in its own transaction.

Migrations are forward-only. Never edit an applied migration and never reset a
database to make a migration pass — add a new numbered migration instead.

| Migration | Purpose |
|---|---|
| `001_create_users.sql` | users, unique email, password hash |
| `002_add_user_role.sql` | initial role column |
| `003_create_wallets.sql` | wallets with per-currency balances |
| `004_create_transfers.sql` | transfer table and idempotency key |
| `005_create_notifications.sql` | notification rows |
| `006_production_foundation.sql` | roles/status, sessions, security events, audit logs, preferences, unified transactions, double-entry ledger, legacy backfill |
| `007_user_role_default.sql` | default role aligned with `CUSTOMER` |
| `008_rbac_roles.sql` | expanded staff roles and role index |
| `009_support_tickets.sql` | support tickets, conversation messages, internal notes, assignment |
| `010_refund_requests.sql` | refund requests, decision state machine, requester/approver/processor constraints, `REFUND` notification type |
| `011_savings_goals.sql` | savings goals with one dedicated wallet each, target amount/date, archive state |
| `012_enterprise_rbac_payment_methods.sql` | additive enterprise role codes and the `payment_methods` metadata table |
| `013_extended_platform.sql` | MFA/TOTP, PIN, lockout and device registry; KYC profiles; risk assessments; AML alerts; compliance cases/notes; transfer templates; platform settings; failed transaction attempts; payment-method favorites |

## Tables

### Identity and access

| Table | Purpose | Key constraints |
|---|---|---|
| `users` | accounts | unique `email`; `role` in `CUSTOMER`, `ADMIN`, `SUPER_ADMIN`, `SECURITY_ADMIN`, `SUPPORT`, `SUPPORT_AGENT`, `SUPPORT_MANAGER`, `FINANCE`, `FINANCE_OFFICER`, `FINANCE_MANAGER`, `TREASURY`, `OPERATIONS`, `OPERATIONS_MANAGER`, `COMPLIANCE`, `COMPLIANCE_MANAGER`, `FRAUD_ANALYST`, `RISK_ANALYST`, `RISK_MANAGER`, `AUDITOR`, `SYSTEM_ADMIN`, `DEVELOPER`; `status` in `ACTIVE`, `SUSPENDED`, `CLOSED` |
| `user_sessions` | server-side session registry | unique `session_id_hash`; only SHA-256 hashes of session IDs are stored; optional `device_id` FK |
| `password_reset_tokens` | single-use reset tokens | unique `token_hash`; `expires_at`, `used_at` |
| `email_verification_tokens` | single-use verification tokens | unique `token_hash`; `expires_at`, `used_at` |
| `mfa_recovery_codes` | one-time MFA recovery codes | unique `code_hash`; `user_id` FK `ON DELETE CASCADE`; `used_at` marks consumption |
| `user_devices` | trusted device registry | unique `(user_id, device_hash)`; hashed fingerprint; `revoked_at`; `user_id` FK `ON DELETE CASCADE` |

`users` also stores `mfa_secret_encrypted`, `mfa_enabled_at`,
`transaction_pin_hash`, `transaction_pin_set_at`, `failed_login_count`,
`last_failed_login_at` and `locked_until`. TOTP secrets are encrypted with
AES-256-GCM; the transaction PIN and recovery codes are hashed, never stored in
plaintext.

### Risk and compliance

| Table | Purpose | Key constraints |
|---|---|---|
| `kyc_profiles` | customer identity submission and manual review | `status` in `NOT_STARTED`, `PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`; only last four document digits are stored; reviewer FK `ON DELETE SET NULL` |
| `transaction_risk_assessments` | one scored assessment per transaction | unique `transaction_id`; `score` 0–100; `level` in `LOW`, `MEDIUM`, `HIGH`; JSONB signal list |
| `aml_alerts` | AML/fraud alerts from risk rules | unique `reference`; `severity`, `status`, `risk_score`, JSONB details, assignment and resolution note |
| `compliance_cases` | investigations | unique `reference`; `case_type` in `AML`, `FRAUD`, `KYC`, `OTHER`; priority/status state machine |
| `compliance_case_notes` | case investigation notes | `case_id` FK `ON DELETE CASCADE`; author FK `ON DELETE SET NULL` |

Account freeze is a status change (`users.status = 'SUSPENDED'`,
`wallets.status = 'FROZEN'`) with session revocation, not a delete. Alerts,
cases, notes, KYC decisions and freeze/unfreeze actions are recorded in
`audit_logs`; customer notifications use the `COMPLIANCE`/`KYC` types.

### Money movement

| Table | Purpose | Key constraints |
|---|---|---|
| `wallets` | balances and ownership | `balance NUMERIC(20,2)`; one currency per wallet; `status` in `ACTIVE`, `FROZEN`, `CLOSED`; `frozen_by` FK to users |
| `transactions` | unified transaction record (transfer, deposit, withdrawal, reversal) | `amount NUMERIC(20,2) > 0`; `fee_amount >= 0`; unique `reference`; unique `(user_id, idempotency_key)`; `review_status` in `UNREVIEWED`, `CLEARED`, `FLAGGED` |
| `transfers` | legacy transfer table retained and backfilled into `transactions` | `status` supports `PENDING`, `COMPLETED`, `FAILED`, `REVERSED` |

### Double-entry ledger

| Table | Purpose | Key constraints |
|---|---|---|
| `ledger_accounts` | wallet accounts plus system accounts | unique `code`; unique `wallet_id`; `account_type` in `WALLET`, `SYSTEM` |
| `ledger_journals` | one balanced journal per posting | `reference_type` in `TRANSFER`, `DEPOSIT`, `WITHDRAWAL`, `REVERSAL`, `OPENING`; optional FK to `transactions` |
| `ledger_entries` | debit/credit lines | `amount NUMERIC(20,2) > 0`; `direction` in `DEBIT`, `CREDIT`; FKs use `ON DELETE RESTRICT` |

System account codes are seeded per currency:

- `SYSTEM:CASH:IDR`, `SYSTEM:CASH:USD`
- `SYSTEM:FEE:IDR`, `SYSTEM:FEE:USD`
- `SYSTEM:EQUITY:IDR`, `SYSTEM:EQUITY:USD`

Posting rules:

| Operation | Journal |
|---|---|
| Wallet transfer | debit sender wallet, credit recipient wallet |
| Deposit | debit wallet, credit system cash |
| Withdrawal | credit wallet with amount + fee, debit system cash and system fee |
| Reversal | mirror of the original journal |

The application refuses to insert an unbalanced journal: debit and credit
totals are summed as integer minor units and compared before writing.

### Notifications, audit and observability

| Table | Purpose | Notes |
|---|---|---|
| `notifications` | per-user notification rows | type in `WELCOME`, `TRANSFER`, `DEPOSIT`, `WITHDRAWAL`, `SECURITY`, `LOGIN`, `SYSTEM`, `SUPPORT`, `REFUND` |
| `notification_preferences` | in-app notification switches | one row per user |
| `security_events` | authentication and account events | append-only; `user_id` intentionally has no FK |
| `audit_logs` | administrative actions | append-only; `actor_user_id` intentionally has no FK |
| `schema_migrations` | migration checksums | maintained by the migration runner only |

`security_events` and `audit_logs` keep identifiers without foreign keys so
deleting or renaming an account can never rewrite historical evidence.

### Support

| Table | Purpose | Key constraints |
|---|---|---|
| `support_tickets` | customer tickets and complaints | unique `reference`; `category` in `GENERAL`, `TRANSACTION`, `ACCOUNT`, `PAYMENT`, `SECURITY`, `COMPLAINT`; `priority` in `LOW`, `NORMAL`, `HIGH`, `URGENT`; `status` in `OPEN`, `IN_PROGRESS`, `WAITING_CUSTOMER`, `RESOLVED`, `CLOSED`; `user_id` FK `ON DELETE CASCADE`; optional `assigned_to` FK to users |
| `support_ticket_messages` | conversation thread and internal notes | `author_role` in `CUSTOMER`, `STAFF`, `SYSTEM`; `internal` hides staff-only notes from customer queries; `ticket_id` FK `ON DELETE CASCADE` |

Complaints are stored as `category = 'COMPLAINT'` and forced to `HIGH`
priority. Customer queries filter `internal = FALSE`; the staff detail endpoint
is the only reader of internal messages.

### Refunds

| Table | Purpose | Key constraints |
|---|---|---|
| `refund_requests` | full-amount refunds for completed outgoing transfers and withdrawals | unique `reference` (`SP-RF-XXXXXXXX`); `amount NUMERIC(20,2) > 0`; `status` in `REQUESTED`, `APPROVED`, `REJECTED`, `PROCESSING`, `PROCESSED`, `CANCELLED`; FKs to the original transaction, customer, requester, decider and processor; `resulting_transaction_id` points at the reversal |

Separation of duties is enforced twice:

- `CHECK (decided_by IS NULL OR decided_by <> requested_by)`
- `CHECK (processed_by IS NULL OR processed_by <> requested_by)`

The application additionally requires different users for approval and
processing and rejects self-approval for every role, including `SUPER_ADMIN`.
A partial unique index on `(transaction_id) WHERE status IN ('REQUESTED',
'APPROVED', 'PROCESSING', 'PROCESSED')` prevents two live refunds for the same
transaction. Processing claims the row atomically (`APPROVED → PROCESSING`),
posts a full ledger reversal, then marks it `PROCESSED` with the reversal ID;
on failure it returns the row to `APPROVED`.

### Savings goals

| Table | Purpose | Key constraints |
|---|---|---|
| `savings_goals` | customer savings targets backed by a dedicated wallet | unique `wallet_id`; `target_amount NUMERIC(20,2) > 0`; `currency` in `IDR`, `USD`; `status` in `ACTIVE`, `ARCHIVED`; `target_date` nullable; `user_id` FK `ON DELETE CASCADE`; `wallet_id` FK `ON DELETE RESTRICT` |

### Payment methods

| Table | Purpose | Key constraints |
|---|---|---|
| `payment_methods` | customer destination labels for reference | `kind` in `BANK_ACCOUNT`, `CARD`; `account_last4 CHAR(4)` matching `^[0-9]{4}$`; `currency` in `IDR`, `USD`; `status` in `ACTIVE`, `REMOVED`; `user_id` FK `ON DELETE CASCADE`; index `idx_payment_methods_user(user_id, status, created_at DESC)` |

Only the last four digits are stored; the API never accepts or persists a full
account or card number. Removal is a soft delete (`status = 'REMOVED'`), the
owner is the only reader, and additions/removals are recorded in `audit_logs`.
The enterprise role codes added by migration `012` are additive aliases with
the same permission sets as their existing counterparts, so no historical
`users.role` value was rewritten.

A goal's progress is its wallet balance from the `wallets` table, not a stored
counter. Creation inserts the wallet and its `ledger_accounts` row in the same
transaction as the goal. Contributions and withdrawals call the transfer engine
(`POST /transfers` semantics) so row locks, currency matching, daily limits and
idempotency keys apply. Closing a goal requires a zero balance; it sets the goal
to `ARCHIVED` and the wallet to `CLOSED`, retaining ledger history.

### Templates, settings and operations

| Table | Purpose | Key constraints |
|---|---|---|
| `transfer_templates` | saved transfer shortcuts | unique `(user_id, name)`; wallets must differ; wallets FK `ON DELETE CASCADE`; optional amount > 0 |
| `system_settings` | typed platform configuration | `key` allow-listed by the service; JSONB value; `updated_by` FK `ON DELETE SET NULL`; seed rows for support email, maintenance notice and risk thresholds |
| `transaction_attempts` | failed money-movement audit trail | `type` in `TRANSFER`, `DEPOSIT`, `WITHDRAWAL`, `REVERSAL`; amount/currency required; failure code/message; no balances are written |

`transaction_attempts` exists because a failed money movement rolls back its
`transactions` row; the attempt record is written separately and is only exposed
to staff with `transactions:read`. Settings updates are audited with previous
and new values.

## Monetary invariants

- Storage is `NUMERIC(20,2)`; the API parses to `BigInt` minor units
  (`common/money/money.ts`) and never uses floating point.
- The web client converts amounts to cents with `BigInt` helpers in
  `apps/web/src/lib/money.ts`; received balances are formatted, not recomputed.
- Withdrawal fee: 0.5% rounded up to the next minor unit, with a minimum of
  IDR 2,500.00 or USD 1.00.
- Wallet balances are only changed by `UPDATE ... WHERE id = ...` statements
  inside a PostgreSQL transaction with row locks.
- A transfer consumes an idempotency key unique per user. Reusing the key with
  the same payload returns the original transaction; reusing it with different
  fields returns `409`.
- `GET /admin/reconciliation` is read-only. It reports journals, unbalanced
  journals, wallet/ledger mismatches and raw debit/credit totals.

## Integrity and retention

- Financial rows use `ON DELETE RESTRICT`; a user with financial history cannot
  be hard-deleted while rows reference them.
- Account closure is a status change (`CLOSED`), not a delete.
- Audit and security tables are append-only by application convention; no API
  exposes update or delete operations for them.
- Backups and restore procedures are in
  [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

## Useful read-only queries

```sql
-- wallets whose balance disagrees with the ledger
SELECT w.id, w.balance,
       COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END), 0) AS ledger_balance
FROM wallets w
JOIN ledger_accounts la ON la.wallet_id = w.id
LEFT JOIN ledger_entries e ON e.account_id = la.id
GROUP BY w.id, w.balance
HAVING w.balance <> COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END), 0);

-- journals whose debits and credits differ
SELECT j.id
FROM ledger_journals j
JOIN ledger_entries e ON e.journal_id = j.id
GROUP BY j.id
HAVING SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE 0 END)
    <> SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount ELSE 0 END);
```

Never run ad-hoc `UPDATE`, `DELETE`, `TRUNCATE`, database resets or
`FLUSHALL` against a shared environment to "fix" a discrepancy. Investigate
and use a reviewed, forward-only migration instead.

# SentinelPay — Backup and Restore

PostgreSQL is the only source of truth for users, wallets, transactions, the
ledger, audit logs, and security events. Redis holds sessions and throttler
buckets; it is operational state, not financial data.

> **Do not** delete Docker volumes, run `docker compose down -v`, drop the
> production database, or run `FLUSHALL` to "start clean". Use the procedures
> below and restore into an isolated database first.

## What to back up

| Data | Location | Criticality |
|---|---|---|
| Users, wallets, transactions, ledger, audit/security events, preferences | PostgreSQL volume `sentinelpay-production-postgres` | Critical — back up on a schedule |
| Sessions and rate-limit buckets | Redis volume `sentinelpay-production-redis` (AOF) | Recreatable; losing it signs users out |
| Environment secrets | Operator secret store / `.env` on the host | Critical — never commit or email |
| Application images | Registry or local image tags/digests | Needed for rollback |

## Logical backup (recommended)

Run from the repository root with the production compose file and env file
loaded. `pg_dump` runs inside the `postgres` container, so the password is not
printed or passed on the host command line.

```bash
mkdir -p backups

docker compose -f docker-compose.production.yml --env-file .env \
  exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "backups/sentinelpay-$(date +%Y%m%dT%H%M%S).dump"
```

- `-Fc` produces a compressed custom-format archive restorable with
  `pg_restore`.
- Store backups encrypted at rest, off the application host, with access
  limited to operators.
- Verify the file is non-empty and record its checksum:

```bash
ls -lh backups/*.dump
sha256sum backups/*.dump
```

For a plain-SQL backup (easier to inspect, larger):

```bash
docker compose -f docker-compose.production.yml --env-file .env \
  exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  > "backups/sentinelpay-$(date +%Y%m%dT%H%M%S).sql"
```

## Encrypted backup and restore drill (implemented)

`scripts/backup-restore-drill.mjs` performs a real drill against the running
`postgres` compose service:

1. Creates a custom-format dump inside the container.
2. Encrypts it with AES-256-GCM and verifies the decryption round-trip and
   SHA-256 checksum.
3. Creates an isolated `sentinelpay_restore_drill_*` database.
4. Restores the archive with `--no-owner --exit-on-error`.
5. Compares row counts and migration names/checksums with the source.
6. Verifies ledger invariants (balanced journals, no negative wallet balances,
   wallet balances equal ledger balances, no orphaned entries).
7. Drops only the throwaway database it created.

```bash
# Production keys must come from the operator secret store, never the repo.
export BACKUP_ENCRYPTION_KEY='<managed-secret>'
node scripts/backup-restore-drill.mjs
```

If `BACKUP_ENCRYPTION_KEY` is absent, the drill uses an ephemeral key and the
retained `backups/*.dump.enc` archive cannot be restored again. The archive
format is `SPBK1 | 12-byte IV | 16-byte GCM tag | ciphertext`; key derivation
is SHA-256 over the supplied secret. Rotate the key on a documented schedule
and re-encrypt retained archives after rotation.

## Recovery objectives

| Metric | Current capability | Honest limitation |
|---|---|---|
| RPO | At most the interval since the last logical backup (default policy: 24 hours) | WAL archiving / PITR is **not configured** in this deployment. Reducing RPO requires continuous WAL shipping or managed PostgreSQL PITR. |
| RTO | Target ≤ 60 minutes for a full logical restore and verification | Observed drill: backup 0.51 s, restore 1.59 s for a ~211 KB development dataset. Production RTO depends on database size, restore host throughput and DNS/credential cutover. |
| Drill cadence | Monthly, recorded with the output of this script | Scheduling is an operator responsibility; no scheduler is bundled. |
| Backup storage | `backups/` on the application host | Off-host replication, immutable storage and KMS-managed keys are external dependencies and must be configured by the operator (tracked as RSK-002 in the risk register). |

The drill output is evidence for the restore-validation control, not a claim of
production readiness. Repeat it against a staging-sized dataset before relying
on the RTO target.

## Restoring into an isolated database first

Never test a restore against production. Use a separate PostgreSQL instance or
a throwaway database name on a non-production host.

```bash
# 1. Create an empty target database.
docker compose -f docker-compose.production.yml --env-file .env \
  exec -T postgres sh -c \
  'createdb -U "$POSTGRES_USER" sentinelpay_restore_check'

# 2. Restore the custom-format dump into it.
docker compose -f docker-compose.production.yml --env-file .env \
  exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d sentinelpay_restore_check --no-owner --clean --if-exists' \
  < backups/sentinelpay-YYYYMMDDTHHMMSS.dump

# 3. Verify, then remove only the throwaway database you just created.
```

`--clean --if-exists` only affects the isolated target database. Confirm the
database name before running any restore.

## Verification after restore

Run these read-only checks against the restored database:

```sql
-- Row counts in the core tables
SELECT
  (SELECT count(*) FROM users)          AS users,
  (SELECT count(*) FROM wallets)        AS wallets,
  (SELECT count(*) FROM transactions)   AS transactions,
  (SELECT count(*) FROM ledger_journals) AS journals,
  (SELECT count(*) FROM ledger_entries) AS entries,
  (SELECT count(*) FROM audit_logs)     AS audit_logs;

-- Journals with unequal debits and credits (must return zero rows)
SELECT j.id
FROM ledger_journals j
JOIN ledger_entries e ON e.journal_id = j.id
GROUP BY j.id
HAVING
  COALESCE(SUM(CASE WHEN e.direction = 'DEBIT'  THEN e.amount END), 0) <>
  COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount END), 0);

-- Wallets with a negative ledger balance (should be empty).
-- Wallet accounts follow the debit-positive asset convention used by
-- LedgerService: deposits DEBIT the wallet, withdrawals CREDIT it.
SELECT a.wallet_id, SUM(
  CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END
) AS balance
FROM ledger_accounts a
JOIN ledger_entries e ON e.account_id = a.id
WHERE a.account_type = 'WALLET'
GROUP BY a.wallet_id
HAVING SUM(
  CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END
) < 0;

-- Wallet rows whose cached balance differs from the ledger (should be empty)
SELECT w.id, w.balance, l.ledger_balance
FROM wallets w
JOIN (
  SELECT
    a.wallet_id,
    SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END) AS ledger_balance
  FROM ledger_accounts a
  JOIN ledger_entries e ON e.account_id = a.id
  WHERE a.account_type = 'WALLET'
  GROUP BY a.wallet_id
) l ON l.wallet_id = w.id
WHERE l.ledger_balance <> w.balance;

-- Applied migrations match the expected set
SELECT migration_name, checksum, applied_at
FROM schema_migrations
ORDER BY migration_name;
```

Also verify the restored checksums match the source database, then start an
API instance pointed at the restored database and check
`GET /api/v1/health/ready` before considering the restore valid.

## Restore to production (last resort)

Only after an incident review and explicit owner approval:

1. Put the application in maintenance mode or stop the API replicas.
2. Take a fresh backup of the current production database, even if it is
   believed corrupt.
3. Restore into the production database only with a verified, recent dump.
4. Run the verification queries above and the reconciliation page/endpoint.
5. Restart the APIs and run a login plus read-only transaction smoke test.

Do not drop the database or its volume as a shortcut. If you must recreate the
database, use PostgreSQL tooling with a reviewed command, and keep the old data
directory/volume until verification is complete.

## Redis

- Redis AOF is enabled in production (`--appendonly yes`).
- Losing Redis signs users out and resets throttler buckets. It does **not**
  affect balances or the ledger.
- Do **not** run `FLUSHALL`, `FLUSHDB`, or delete the Redis volume to resolve a
  session or throttling issue. Inspect keys with `SCAN`/`TYPE`/`TTL` and let
  sessions expire, or revoke specific sessions through the API.
- Sessions are disposable; they are not included in financial backups.

## Retention and testing

- Take a full logical backup at least daily, plus before every deploy that
  contains a migration.
- Keep enough history for your recovery objectives (suggested: 7 daily, 4
  weekly, 12 monthly; adjust to policy).
- Perform a restore rehearsal into an isolated database at least monthly and
  record the result, including the verification queries above.
- Store backups encrypted, with access logging and off-host copies.
- Protect backup files as sensitive: they contain password hashes and audit
  records.

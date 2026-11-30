#!/usr/bin/env node
// Backup encryption and isolated restore drill.
//
// Creates a custom-format PostgreSQL dump inside the running postgres
// container, encrypts it with AES-256-GCM, restores the decrypted archive into
// a throwaway database, and verifies row counts, migration checksums and
// ledger invariants. The throwaway database is dropped at the end; the source
// database is never modified. Secret values are never printed.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const BACKUP_DIR = path.join(ROOT, "backups");
const MAGIC = Buffer.from("SPBK1");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`FAILED: ${message}\n`);
  process.exitCode = 1;
  throw new Error(message);
}

function shQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function run(args, { stdinPath, captureStdout = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(args[0], args.slice(1), {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdout = [];
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      if (captureStdout) stdout.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    if (stdinPath) {
      const input = fs.createReadStream(stdinPath);
      input.on("error", reject);
      input.pipe(child.stdin);
    } else {
      child.stdin.end();
    }

    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Command failed (${code}): ${stderr.trim()}`));
        return;
      }
      resolve({
        stdout: Buffer.concat(stdout),
        stderr,
      });
    });
  });
}

function composeExec(script, options) {
  return run(
    ["docker", "compose", "exec", "-T", "postgres", "sh", "-c", script],
    options,
  );
}

async function psql(database, sql) {
  const result = await composeExec(
    `psql -U "$POSTGRES_USER" -d ${shQuote(database)} -tA -F '|' -c ${shQuote(sql)}`,
    { captureStdout: true },
  );

  return result.stdout.toString("utf8").trim();
}

async function encryptFile(inputPath, outputPath, key) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const fd = fs.openSync(outputPath, "w");

  try {
    fs.writeSync(fd, MAGIC);
    fs.writeSync(fd, iv);
    fs.writeSync(fd, Buffer.alloc(TAG_BYTES));

    await new Promise((resolve, reject) => {
      const input = fs.createReadStream(inputPath);
      input.on("data", (chunk) => {
        const encrypted = cipher.update(chunk);
        if (encrypted.length > 0) fs.writeSync(fd, encrypted);
      });
      input.on("error", reject);
      input.on("end", () => {
        try {
          const final = cipher.final();
          if (final.length > 0) fs.writeSync(fd, final);
          fs.writeSync(fd, cipher.getAuthTag(), 0, TAG_BYTES, MAGIC.length + IV_BYTES);
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  } finally {
    fs.closeSync(fd);
  }
}

async function decryptFile(inputPath, outputPath, key) {
  const fd = fs.openSync(inputPath, "r");
  const header = Buffer.alloc(MAGIC.length + IV_BYTES + TAG_BYTES);
  fs.readSync(fd, header, 0, header.length, 0);
  fs.closeSync(fd);

  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    fail("Backup archive header is not SPBK1");
  }

  const iv = header.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = header.subarray(MAGIC.length + IV_BYTES);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  const out = fs.openSync(outputPath, "w");

  try {
    await new Promise((resolve, reject) => {
      const input = fs.createReadStream(inputPath, {
        start: header.length,
      });
      input.on("data", (chunk) => {
        try {
          const decrypted = decipher.update(chunk);
          if (decrypted.length > 0) fs.writeSync(out, decrypted);
        } catch (error) {
          reject(error);
        }
      });
      input.on("error", reject);
      input.on("end", () => {
        try {
          const final = decipher.final();
          if (final.length > 0) fs.writeSync(out, final);
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  } finally {
    fs.closeSync(out);
  }
}

function sha256(filePath) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

const SOURCE_COUNT_SQL = `
  SELECT
    (SELECT COUNT(*) FROM users),
    (SELECT COUNT(*) FROM wallets),
    (SELECT COUNT(*) FROM transactions),
    (SELECT COUNT(*) FROM ledger_journals),
    (SELECT COUNT(*) FROM ledger_entries),
    (SELECT COUNT(*) FROM audit_logs),
    (SELECT COUNT(*) FROM schema_migrations)
`;

const IM_BALANCED_SQL = `
  SELECT COUNT(*) FROM (
    SELECT j.id
    FROM ledger_journals j
    JOIN ledger_entries e ON e.journal_id = j.id
    GROUP BY j.id
    HAVING
      COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount END), 0) <>
      COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount END), 0)
  ) broken
`;

const NEGATIVE_WALLET_SQL = `
  SELECT COUNT(*) FROM (
    SELECT a.wallet_id
    FROM ledger_accounts a
    JOIN ledger_entries e ON e.account_id = a.id
    WHERE a.account_type = 'WALLET'
    GROUP BY a.wallet_id
    HAVING SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END) < 0
  ) negative
`;

const WALLET_MISMATCH_SQL = `
  SELECT COUNT(*) FROM wallets w
  JOIN (
    SELECT
      a.wallet_id,
      SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END) AS ledger_balance
    FROM ledger_accounts a
    JOIN ledger_entries e ON e.account_id = a.id
    WHERE a.account_type = 'WALLET'
    GROUP BY a.wallet_id
  ) l ON l.wallet_id = w.id
  WHERE l.ledger_balance <> w.balance
`;

const CHECKSUM_SQL = `
  SELECT migration_name || ':' || checksum
  FROM schema_migrations
  ORDER BY migration_name
`;

async function main() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const database = (
    await composeExec('printf %s "$POSTGRES_DB"', { captureStdout: true })
  ).stdout
    .toString("utf8")
    .trim();

  if (!database) fail("POSTGRES_DB is not set in the postgres container");

  const stamp = new Date()
    .toISOString()
    .replaceAll(/[-:]/g, "")
    .replace(/\..+$/, "");
  const target = `sentinelpay_restore_drill_${stamp}`.toLowerCase();
  const dumpPath = path.join(os.tmpdir(), `sentinelpay-${stamp}.dump`);
  const encryptedPath = path.join(BACKUP_DIR, `sentinelpay-${stamp}.dump.enc`);
  const decryptedPath = path.join(os.tmpdir(), `sentinelpay-${stamp}.restore.dump`);
  const key = process.env.BACKUP_ENCRYPTION_KEY
    ? crypto.createHash("sha256").update(process.env.BACKUP_ENCRYPTION_KEY).digest()
    : crypto.randomBytes(32);

  const backupStarted = Date.now();
  let targetCreated = false;

  try {
    log(`Source database: ${database}`);
    log("Creating custom-format dump inside the postgres container...");

    const dump = await composeExec(
      `pg_dump -U "$POSTGRES_USER" -d ${shQuote(database)} -Fc`,
      { captureStdout: true },
    );

    fs.writeFileSync(dumpPath, dump.stdout);

    if (dump.stdout.length < 1024) {
      fail(`Dump is unexpectedly small (${dump.stdout.length} bytes)`);
    }

    const dumpChecksum = sha256(dumpPath);
    log(`Dump size: ${dump.stdout.length} bytes`);
    log(`Dump SHA-256: ${dumpChecksum}`);

    await encryptFile(dumpPath, encryptedPath, key);
    const encryptedSize = fs.statSync(encryptedPath).size;
    log(`Encrypted archive: ${encryptedPath} (${encryptedSize} bytes)`);

    await decryptFile(encryptedPath, decryptedPath, key);
    const decryptedChecksum = sha256(decryptedPath);

    if (decryptedChecksum !== dumpChecksum) {
      fail("Decrypted archive does not match the original dump");
    }

    log("Encryption round-trip verified (AES-256-GCM, authenticated)");

    const backupSeconds = (Date.now() - backupStarted) / 1000;
    log(`Backup duration: ${backupSeconds.toFixed(2)}s`);

    log(`Creating isolated restore database: ${target}`);
    await composeExec(
      `createdb -U "$POSTGRES_USER" ${shQuote(target)}`,
    );
    targetCreated = true;

    const restoreStarted = Date.now();
    log("Restoring archive into the isolated database...");
    await composeExec(
      `pg_restore -U "$POSTGRES_USER" -d ${shQuote(target)} --no-owner --exit-on-error`,
      { stdinPath: decryptedPath },
    );
    const restoreSeconds = (Date.now() - restoreStarted) / 1000;
    log(`Restore duration: ${restoreSeconds.toFixed(2)}s`);

    const sourceCounts = (await psql(database, SOURCE_COUNT_SQL)).split("|");
    const targetCounts = (await psql(target, SOURCE_COUNT_SQL)).split("|");

    if (sourceCounts.join("|") !== targetCounts.join("|")) {
      fail(
        `Row counts differ. source=${sourceCounts.join(",")} ` +
          `target=${targetCounts.join(",")}`,
      );
    }

    log(
      `Row counts match (users=${targetCounts[0]}, wallets=${targetCounts[1]}, ` +
        `transactions=${targetCounts[2]}, journals=${targetCounts[3]}, ` +
        `entries=${targetCounts[4]}, audit=${targetCounts[5]}, ` +
        `migrations=${targetCounts[6]})`,
    );

    const sourceChecksums = await psql(database, CHECKSUM_SQL);
    const targetChecksums = await psql(target, CHECKSUM_SQL);

    if (sourceChecksums !== targetChecksums) {
      fail("Migration names or checksums differ after restore");
    }

    log("Migration names and checksums match");

    const imbalanced = await psql(target, IM_BALANCED_SQL);
    if (imbalanced !== "0") {
      fail(`Restored ledger has ${imbalanced} imbalanced journals`);
    }

    log("Ledger invariant verified: every journal has equal debits and credits");

    const negative = await psql(target, NEGATIVE_WALLET_SQL);
    if (negative !== "0") {
      fail(`Restored ledger has ${negative} negative wallet balances`);
    }

    log("Ledger invariant verified: no negative wallet balances");

    const mismatched = await psql(target, WALLET_MISMATCH_SQL);
    if (mismatched !== "0") {
      fail(`Restored wallets and ledger differ in ${mismatched} rows`);
    }

    log("Ledger invariant verified: wallet balances equal ledger balances");

    const missingJournals = await psql(
      target,
      `SELECT COUNT(*) FROM ledger_entries e LEFT JOIN ledger_journals j ON j.id = e.journal_id WHERE j.id IS NULL`,
    );
    if (missingJournals !== "0") {
      fail(`Restored ledger has ${missingJournals} orphaned entries`);
    }

    log("Ledger invariant verified: no orphaned entries");

    log("");
    log("RECOVERY DRILL PASSED");
    log(`Observed backup time: ${backupSeconds.toFixed(2)}s`);
    log(`Observed restore time: ${restoreSeconds.toFixed(2)}s`);
    log(
      "RPO/RTO are policy targets, not guarantees. Observed restore time covers " +
        "archive restore and invariant verification on this host only.",
    );
  } finally {
    if (targetCreated) {
      try {
        await composeExec(`dropdb -U "$POSTGRES_USER" ${shQuote(target)}`);
        log(`Removed isolated restore database: ${target}`);
      } catch (error) {
        process.stderr.write(
          `WARNING: could not drop isolated database ${target}: ${error.message}\n`,
        );
      }
    }

    for (const file of [dumpPath, decryptedPath]) {
      try {
        fs.rmSync(file, { force: true });
      } catch {
        // Temporary files are best-effort cleanup.
      }
    }

    if (!process.env.BACKUP_ENCRYPTION_KEY) {
      log(
        "No BACKUP_ENCRYPTION_KEY was supplied; the drill used an ephemeral key " +
          "and the encrypted archive cannot be restored again. Production keys " +
          "must live in a managed secret store, never beside the backup.",
      );
    }
  }
}

main().catch((error) => {
  if (process.exitCode !== 1) {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  }
});

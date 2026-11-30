import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../../..");
const migrationsDir = path.join(scriptDir, "..", "src", "migrations");

async function loadRootEnv() {
  const envPath = path.join(rootDir, ".env");
  let content;

 try {
    content = await readFile(envPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return;
    }

    throw error;
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) continue;

    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;

    const [, key, rawValue] = match;
    let value = rawValue.trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

async function main() {
  await loadRootEnv();

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    application_name: "sentinelpay-migrator",
  });

  let connected = false;
  let lockAcquired = false;

  try {
    await client.connect();
    connected = true;

    // Session-level lock: only one SentinelPay migration runner at a time.
    await client.query("SELECT pg_advisory_lock($1, $2)", [736291, 1]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration_name TEXT PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const files = (await readdir(migrationsDir))
      .filter((name) => /^\d+_[a-zA-Z0-9_-]+\.sql$/.test(name))
      .sort();

    if (files.length === 0) {
      console.log("No SQL migrations found.");
      return;
    }

    for (const filename of files) {
      const sqlPath = path.join(migrationsDir, filename);
      const sql = await readFile(sqlPath, "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");

      const existing = await client.query(
        "SELECT checksum FROM schema_migrations WHERE migration_name = $1",
        [filename],
      );

      if (existing.rowCount > 0) {
        if (existing.rows[0].checksum.trim() !== checksum) {
          throw new Error(
            `Migration ${filename} was changed after being applied. Create a new migration instead.`,
          );
        }

        console.log(`Already applied: ${filename}`);
        continue;
      }

      await client.query("BEGIN");

      try {
        await client.query(sql);

        await client.query(
          `INSERT INTO schema_migrations (migration_name, checksum)
           VALUES ($1, $2)`,
          [filename, checksum],
        );

        await client.query("COMMIT");
        console.log(`Applied: ${filename}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    console.log("Migration runner completed.");
  } finally {
    if (lockAcquired) {
      try {
        await client.query("SELECT pg_advisory_unlock($1, $2)", [736291, 1]);
      } catch {
        // Closing the connection also releases its session-level lock.
      }
    }

    if (connected) {
      await client.end();
    }
  }
}

main().catch((error) => {
  // Avoid printing connection strings or credentials.
  console.error(`Migration failed: ${error.message}`);
  process.exitCode = 1;
});


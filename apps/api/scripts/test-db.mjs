import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import pg from "pg";

const { Client } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../../..");

const TEST_DATABASE = process.env.TEST_DATABASE_NAME ?? "sentinelpay_test";

async function loadEnv() {
  const envPath = path.join(rootDir, ".env");

  try {
    const content = await readFile(envPath, "utf8");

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
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function buildTestUrl(baseUrl) {
  const url = new URL(baseUrl);
  url.pathname = `/${TEST_DATABASE}`;
  return url.toString();
}

async function ensureDatabase(appUrl) {
  const app = new URL(appUrl);
  const adminUser = process.env.POSTGRES_USER ?? decodeURIComponent(app.username);
  const adminPassword =
    process.env.POSTGRES_PASSWORD ?? decodeURIComponent(app.password);

  const adminUrl = new URL(appUrl);
  adminUrl.username = encodeURIComponent(adminUser);
  adminUrl.password = encodeURIComponent(adminPassword);
  adminUrl.pathname = "/postgres";

  const client = new Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 5000,
  });

  await client.connect();

  try {
    const existing = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [TEST_DATABASE],
    );

    if (existing.rowCount === 0) {
      const owner = decodeURIComponent(app.username);
      await client.query(
        `CREATE DATABASE "${TEST_DATABASE}" OWNER "${owner.replace(/"/g, '""')}"`,
      );
      console.log(`Created test database ${TEST_DATABASE}.`);
    } else {
      console.log(`Test database ${TEST_DATABASE} already exists.`);
    }
  } finally {
    await client.end();
  }
}

async function main() {
  await loadEnv();

  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  await ensureDatabase(baseUrl);

  const testUrl = buildTestUrl(baseUrl);
  const migrate = spawnSync(
    process.execPath,
    [path.join(scriptDir, "migrate.mjs")],
    {
      cwd: path.join(scriptDir, ".."),
      env: { ...process.env, DATABASE_URL: testUrl },
      stdio: "inherit",
    },
  );

  if (migrate.status !== 0) {
    throw new Error("Test database migration failed.");
  }

  console.log("Test database is ready.");
}

main().catch((error) => {
  console.error(`Test database setup failed: ${error.message}`);
  process.exitCode = 1;
});

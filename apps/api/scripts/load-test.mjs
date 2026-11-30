/**
 * API load and concurrency-integrity test for SentinelPay.
 *
 * Starts the built API on a dedicated port against the *test* database and a
 * separate Redis logical database, then:
 *   1. measures latency/throughput for liveness, readiness, wallet listing,
 *      transaction history and cached BI overview,
 *   2. fires 9 concurrent transfers of 12.00 from a 100.00 wallet and verifies
 *      exactly 8 succeed, 1 is rejected, balances are 4.00 / 96.00, journals
 *      stay balanced and the ledger agrees with wallet balances,
 *   3. replays one idempotency key and confirms no duplicate transaction.
 *
 * Read-only with respect to development and production data: every write is a
 * real API call executed against the dedicated E2E database. Redis DB 1 is
 * used so throttler buckets from other environments never interfere; it is
 * never flushed.
 *
 * Usage:
 *   node scripts/load-test.mjs [--json] [--port=3100] [--no-containers]
 * Requires `pnpm build` in apps/api first.
 */

import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(scriptDir, "..");
const rootDir = path.resolve(scriptDir, "../../..");
const TEST_DATABASE = process.env.TEST_DATABASE_NAME ?? "sentinelpay_test";

const argv = process.argv.slice(2);
const AS_JSON = argv.includes("--json");
const SKIP_CONTAINERS = argv.includes("--no-containers");
const PORT = Number(
  argv.find((arg) => arg.startsWith("--port="))?.slice(7) ??
    process.env.LOADTEST_PORT ??
    3100,
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadRootEnv() {
  let content;
  try {
    content = await readFile(path.join(rootDir, ".env"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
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
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function percentiles(samples) {
  if (samples.length === 0) return { p50: null, p95: null, p99: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

function round(value, digits = 2) {
  return value === null ? null : Number(value.toFixed(digits));
}

class HttpSession {
  constructor(baseUrl, origin, forwardedFor) {
    this.baseUrl = baseUrl;
    this.origin = origin;
    this.forwardedFor = forwardedFor;
    this.cookies = new Map();
    this.csrfToken = null;
  }

  cookieHeader() {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  async request(pathname, { method = "GET", body, csrf = false } = {}) {
    const headers = {
      Accept: "application/json",
      Origin: this.origin,
      "X-Forwarded-For": this.forwardedFor,
    };
    if (this.cookies.size > 0) headers.Cookie = this.cookieHeader();
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (csrf) {
      if (!this.csrfToken) throw new Error("CSRF token not loaded");
      headers["X-CSRF-Token"] = this.csrfToken;
    }

    const started = performance.now();
    const response = await fetch(`${this.baseUrl}${pathname}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const durationMs = performance.now() - started;
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const separator = pair.indexOf("=");
      if (separator > 0) {
        this.cookies.set(
          pair.slice(0, separator).trim(),
          pair.slice(separator + 1).trim(),
        );
      }
    }

    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    return { status: response.status, body: parsed, text, durationMs };
  }

  async loadCsrf() {
    const response = await this.request("/auth/csrf");
    if (response.status !== 200 || !response.body?.csrfToken) {
      throw new Error(`CSRF bootstrap failed with ${response.status}`);
    }
    this.csrfToken = response.body.csrfToken;
    return this.csrfToken;
  }
}

async function benchmark(name, total, concurrency, fn, okStatuses = [200]) {
  const latencies = [];
  const statusCounts = {};
  let next = 0;
  const started = performance.now();

  const worker = async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= total) return;

      const begin = performance.now();
      const response = await fn(index);
      latencies.push(performance.now() - begin);
      statusCounts[response.status] = (statusCounts[response.status] ?? 0) + 1;
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  const elapsedMs = performance.now() - started;
  const stats = percentiles(latencies);
  const failures = Object.entries(statusCounts).reduce(
    (sum, [status, count]) => (okStatuses.includes(Number(status)) ? sum : sum + count),
    0,
  );

  return {
    name,
    total,
    concurrency,
    elapsedMs: Math.round(elapsedMs),
    p50Ms: round(stats.p50),
    p95Ms: round(stats.p95),
    p99Ms: round(stats.p99),
    rps: Math.round((total / elapsedMs) * 1000),
    statusCounts,
    failures,
  };
}

function processSnapshot(pid) {
  try {
    const output = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { "{0} {1}" -f $p.WorkingSet64, $p.CPU }`,
      ],
      { encoding: "utf8", timeout: 15_000 },
    ).trim();
    if (!output) return null;
    const [rss, cpu] = output.split(/\s+/);
    return {
      rssMb: round(Number(rss) / (1024 * 1024), 1),
      cpuSeconds: round(Number(cpu), 1),
    };
  } catch {
    return null;
  }
}

function containerStats() {
  try {
    const output = execFileSync(
      "docker",
      [
        "stats",
        "--no-stream",
        "--format",
        "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}",
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /postgres|redis/i.test(line))
      .map((line) => {
        const [name, cpu, memory] = line.split("|");
        return { name, cpu, memory };
      });
  } catch {
    return [];
  }
}

async function waitForHealth(baseUrl, child, getLogs) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`API exited during startup.\n${getLogs()}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health/live`, {
        signal: AbortSignal.timeout(2_000),
      });
      if (response.status === 200) return;
    } catch {
      // Still starting.
    }
    await sleep(250);
  }
  throw new Error(`API did not become healthy in time.\n${getLogs()}`);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  child.kill();
  for (let i = 0; i < 20 && child.exitCode === null; i += 1) {
    await sleep(100);
  }
  if (child.exitCode === null) {
    // Only the process tree we spawned is targeted.
    try {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } catch {
      // Already gone.
    }
  }
}

async function main() {
  await loadRootEnv();

  const builtEntry = path.join(apiDir, "dist", "main.js");
  if (!existsSync(builtEntry)) {
    throw new Error("dist/main.js not found. Run `pnpm build` first.");
  }

  const baseDatabase = process.env.DATABASE_URL;
  const baseRedis = process.env.REDIS_URL;
  if (!baseDatabase || !baseRedis) {
    throw new Error("DATABASE_URL and REDIS_URL are required.");
  }

  const testDatabaseUrl = new URL(baseDatabase);
  testDatabaseUrl.pathname = `/${TEST_DATABASE}`;

  const loadtestRedisUrl = new URL(baseRedis);
  loadtestRedisUrl.pathname = "/1";

  const webOrigin = (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    .split(",")[0]
    .trim();

  const apiBase = `http://127.0.0.1:${PORT}/api/v1`;
  const stamp = `${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;

  let logs = "";
  const child = spawn(process.execPath, [builtEntry], {
    cwd: apiDir,
    env: {
      ...process.env,
      NODE_ENV: "test",
      API_PORT: String(PORT),
      DATABASE_URL: testDatabaseUrl.toString(),
      REDIS_URL: loadtestRedisUrl.toString(),
      THROTTLE_DEFAULT_LIMIT: "100000",
      AUTH_THROTTLE_LIMIT: "100000",
      TRUST_PROXY: "true",
      LOG_LEVEL: "error",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const appendLogs = (chunk) => {
    logs = `${logs}${chunk.toString()}`.slice(-8000);
  };
  child.stdout.on("data", appendLogs);
  child.stderr.on("data", appendLogs);

  const pool = new Pool({ connectionString: testDatabaseUrl.toString(), max: 5 });

  try {
    await waitForHealth(apiBase, child, () => logs);
    const rssBefore = processSnapshot(child.pid);

    const password = `SentinelPay-Load-${randomUUID()}!`;
    const customer = new HttpSession(apiBase, webOrigin, "10.20.0.10");
    await customer.loadCsrf();
    await customer.request("/auth/register", {
      method: "POST",
      csrf: true,
      body: { email: `loadtest-${stamp}@example.com`, password },
    });
    const login = await customer.request("/auth/login", {
      method: "POST",
      csrf: true,
      body: { email: `loadtest-${stamp}@example.com`, password },
    });
    if (login.status !== 200) {
      throw new Error(`Customer login failed with ${login.status}: ${login.text.slice(0, 300)}`);
    }
    customer.csrfToken = login.body.csrfToken;

    const sourceWallet = await customer.request("/wallets", {
      method: "POST",
      csrf: true,
      body: { name: "Load source", currency: "USD" },
    });
    const destinationWallet = await customer.request("/wallets", {
      method: "POST",
      csrf: true,
      body: { name: "Load destination", currency: "USD" },
    });
    if (sourceWallet.status !== 201 || destinationWallet.status !== 201) {
      throw new Error(
        `Wallet creation failed: ${sourceWallet.status}/${destinationWallet.status}`,
      );
    }
    const sourceId = sourceWallet.body.id;
    const destinationId = destinationWallet.body.id;

    const deposit = await customer.request("/transactions/deposits", {
      method: "POST",
      csrf: true,
      body: {
        walletId: sourceId,
        amount: "100.00",
        idempotencyKey: randomUUID(),
      },
    });
    if (deposit.status !== 201) {
      throw new Error(`Deposit failed with ${deposit.status}: ${deposit.text.slice(0, 300)}`);
    }

    const benchmarks = [];
    benchmarks.push(
      await benchmark("GET /health/live", 400, 20, () =>
        customer.request("/health/live"),
      ),
    );
    benchmarks.push(
      await benchmark("GET /health/ready", 200, 10, () =>
        customer.request("/health/ready"),
      ),
    );
    benchmarks.push(
      await benchmark("GET /wallets (authenticated)", 500, 20, () =>
        customer.request("/wallets"),
      ),
    );
    benchmarks.push(
      await benchmark(
        "GET /transactions?pageSize=20 (authenticated)",
        300,
        10,
        () => customer.request("/transactions?pageSize=20"),
      ),
    );

    // Dedicated admin for cached BI overview.
    const adminSession = new HttpSession(apiBase, webOrigin, "10.20.0.11");
    await adminSession.loadCsrf();
    const adminEmail = `loadtest-admin-${stamp}@example.com`;
    await adminSession.request("/auth/register", {
      method: "POST",
      csrf: true,
      body: { email: adminEmail, password },
    });
    await pool.query(`UPDATE users SET role = 'SUPER_ADMIN' WHERE email = $1`, [
      adminEmail,
    ]);
    const adminLogin = await adminSession.request("/auth/login", {
      method: "POST",
      csrf: true,
      body: { email: adminEmail, password },
    });
    if (adminLogin.status !== 200) {
      throw new Error(`Admin login failed with ${adminLogin.status}`);
    }
    adminSession.csrfToken = adminLogin.body.csrfToken;

    const biMiss = await adminSession.request("/admin/bi/overview");
    let biCache = {
      enabled: biMiss.status === 200,
      firstCallMs: round(biMiss.durationMs),
      firstCallCacheHit: biMiss.body?.cache?.hit ?? null,
      sampleHit: null,
      benchmark: null,
    };

    if (biMiss.status === 200) {
      const warm = await adminSession.request("/admin/bi/overview");
      biCache.sampleHit = warm.body?.cache?.hit ?? null;
      biCache.benchmark = await benchmark(
        "GET /admin/bi/overview (cached)",
        60,
        5,
        () => adminSession.request("/admin/bi/overview"),
      );
      benchmarks.push(biCache.benchmark);
    } else if (biMiss.status === 403) {
      biCache.reason =
        "bi.advanced_analytics is disabled, so the cached overview was not benchmarked.";
    } else {
      throw new Error(`BI overview failed with ${biMiss.status}`);
    }

    // ------------------------------------------------------------------
    // Concurrent transfer integrity
    // ------------------------------------------------------------------
    // Authenticated throttling is keyed by user id (see
    // SessionThrottlerGuard), and the transfer route allows 10 requests per
    // minute. Use 9 unique attempts plus one idempotent replay so the test
    // stays inside the configured limit without weakening it.
    const attempts = Array.from({ length: 9 }, () => randomUUID());
    const responses = await Promise.all(
      attempts.map((idempotencyKey) =>
        customer.request("/transfers", {
          method: "POST",
          csrf: true,
          body: {
            fromWalletId: sourceId,
            toWalletId: destinationId,
            amount: "12.00",
            idempotencyKey,
          },
        }),
      ),
    );

    const succeeded = responses.filter((response) => response.status === 201);
    const rejected = responses.filter((response) => response.status === 400);
    const unexpected = responses.filter(
      (response) => response.status !== 201 && response.status !== 400,
    );

    const walletRows = await pool.query(
      `SELECT id, balance::TEXT AS balance FROM wallets WHERE id = ANY($1::uuid[])`,
      [[sourceId, destinationId]],
    );
    const balances = Object.fromEntries(
      walletRows.rows.map((row) => [row.id, row.balance]),
    );

    const transactionIds = succeeded
      .map((response) => response.body?.id)
      .filter(Boolean);

    const transferRows = await pool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM transactions
       WHERE id = ANY($1::uuid[]) AND type = 'TRANSFER' AND user_id = $2`,
      [transactionIds, login.body.user.id],
    );

    const unbalanced = await pool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM (
         SELECT j.id
         FROM ledger_journals j
         JOIN ledger_entries e ON e.journal_id = j.id
         WHERE j.transaction_id = ANY($1::uuid[])
         GROUP BY j.id
         HAVING COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount END), 0)
             <> COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount END), 0)
       ) bad`,
      [transactionIds],
    );

    const walletLedger = await pool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM (
         SELECT w.id, w.balance,
                SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END)
                  AS ledger_balance
         FROM wallets w
         JOIN ledger_accounts a ON a.wallet_id = w.id
         JOIN ledger_entries e ON e.account_id = a.id
         WHERE w.id = ANY($1::uuid[])
         GROUP BY w.id, w.balance
         HAVING w.balance <>
           SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END)
       ) bad`,
      [[sourceId, destinationId]],
    );

    const outboxRows = await pool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM event_outbox
       WHERE aggregate_id = ANY($1::uuid[])`,
      [transactionIds],
    );

    // Idempotency replay is the 10th authenticated transfer call within the
    // per-route minute window; the source wallet is already at 4.00, so the
    // request must return the original transaction instead of moving money.
    const replayBody = {
      fromWalletId: sourceId,
      toWalletId: destinationId,
      amount: "12.00",
      idempotencyKey: attempts[responses.indexOf(succeeded[0])],
    };
    const originalId = succeeded[0]?.body?.id;
    const replay = await customer.request("/transfers", {
      method: "POST",
      csrf: true,
      body: replayBody,
    });
    const replayBodyParsed = replay.body;

    const countAfterReplay = await pool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM transactions
       WHERE user_id = $1 AND type = 'TRANSFER'
         AND idempotency_key = $2`,
      [login.body.user.id, replayBody.idempotencyKey],
    );

    const rssAfter = processSnapshot(child.pid);
    const containers = SKIP_CONTAINERS ? [] : containerStats();

    const integrity = {
      attempts: responses.length,
      apiCalls: responses.length + 1,
      succeeded: succeeded.length,
      rejectedInsufficientFunds: rejected.length,
      unexpectedStatuses: unexpected.map((response) => ({
        status: response.status,
        code: response.body?.code ?? null,
        message: response.body?.message ?? null,
      })),
      sourceBalance: balances[sourceId] ?? null,
      destinationBalance: balances[destinationId] ?? null,
      transferRows: transferRows.rows[0].count,
      outboxEvents: outboxRows.rows[0].count,
      unbalancedJournals: unbalanced.rows[0].count,
      walletLedgerMismatches: walletLedger.rows[0].count,
      replayStatus: replay.status,
      replayMessage: replayBodyParsed?.message ?? replay.text.slice(0, 300),
      replaySameTransaction:
        replayBodyParsed?.id === originalId && Boolean(originalId),
      replayRowCount: countAfterReplay.rows[0].count,
    };
    integrity.pass =
      integrity.succeeded === 8 &&
      integrity.rejectedInsufficientFunds === 1 &&
      integrity.unexpectedStatuses.length === 0 &&
      integrity.sourceBalance === "4.00" &&
      integrity.destinationBalance === "96.00" &&
      integrity.transferRows === 8 &&
      integrity.outboxEvents === 8 &&
      integrity.unbalancedJournals === 0 &&
      integrity.walletLedgerMismatches === 0 &&
      integrity.replayStatus === 201 &&
      integrity.replaySameTransaction &&
      integrity.replayRowCount === 1;

    const report = {
      generatedAt: new Date().toISOString(),
      apiBase,
      database: TEST_DATABASE,
      redisDb: 1,
      benchmarks,
      biCache,
      integrity,
      resources: {
        apiRssBeforeMb: rssBefore?.rssMb ?? null,
        apiRssAfterMb: rssAfter?.rssMb ?? null,
        apiCpuSeconds: rssAfter?.cpuSeconds ?? null,
        containers,
      },
    };

    if (AS_JSON) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`SentinelPay API load test — ${report.generatedAt}`);
      console.log(`API: ${apiBase} | DB: ${report.database} | Redis DB: ${report.redisDb}`);
      console.log("");
      for (const result of benchmarks) {
        console.log(
          `${result.name}: ${result.total} requests, concurrency ${result.concurrency} — ` +
            `p50=${result.p50Ms} ms p95=${result.p95Ms} ms p99=${result.p99Ms} ms ` +
            `rps=${result.rps} statuses=${JSON.stringify(result.statusCounts)}`,
        );
      }
      console.log("");
      console.log(
        `BI cache: enabled=${biCache.enabled} firstCall=${biCache.firstCallMs} ms ` +
          `firstHit=${biCache.firstCallCacheHit} secondHit=${biCache.sampleHit}` +
          (biCache.reason ? ` (${biCache.reason})` : ""),
      );
      console.log("");
      console.log("Concurrent transfer integrity:");
      console.log(
        `  unique attempts=${integrity.attempts} succeeded=${integrity.succeeded} ` +
          `insufficient=${integrity.rejectedInsufficientFunds} unexpected=${integrity.unexpectedStatuses.length} ` +
          `(plus ${integrity.apiCalls - integrity.attempts} idempotent replay)`,
      );
      console.log(
        `  balances source=${integrity.sourceBalance} destination=${integrity.destinationBalance} ` +
          `(expected 4.00 / 96.00)`,
      );
      console.log(
        `  transactions=${integrity.transferRows} outbox=${integrity.outboxEvents} ` +
          `unbalancedJournals=${integrity.unbalancedJournals} walletLedgerMismatches=${integrity.walletLedgerMismatches}`,
      );
      console.log(
        `  idempotent replay: status=${integrity.replayStatus} sameTransaction=${integrity.replaySameTransaction} ` +
          `rowsForKey=${integrity.replayRowCount}` +
          (integrity.replayStatus === 201 ? "" : ` message="${integrity.replayMessage}"`),
      );
      console.log(`  RESULT: ${integrity.pass ? "PASSED" : "FAILED"}`);
      console.log("");
      console.log(
        `API RSS: before=${report.resources.apiRssBeforeMb} MB after=${report.resources.apiRssAfterMb} MB ` +
          `cpu=${report.resources.apiCpuSeconds} s`,
      );
      for (const container of containers) {
        console.log(
          `Container ${container.name}: cpu=${container.cpu} memory=${container.memory}`,
        );
      }
    }

    if (!integrity.pass) process.exitCode = 1;
    if (benchmarks.some((result) => result.failures > 0)) process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
    await stopChild(child);
  }
}

main().catch((error) => {
  console.error(`Load test failed: ${error.message}`);
  process.exitCode = 1;
});

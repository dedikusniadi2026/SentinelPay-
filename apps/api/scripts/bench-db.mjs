/**
 * Database performance benchmark for SentinelPay.
 *
 * Runs EXPLAIN (ANALYZE, BUFFERS) against representative query shapes taken
 * from the application, inspects index/table statistics, and measures
 * connection-pool latency sequentially and under concurrency.
 *
 * It is read-only: no rows are inserted, updated or deleted. By default it
 * targets the test database so development data is never touched.
 *
 * Usage:
 *   node scripts/bench-db.mjs [--json] [--iterations=7]
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client, Pool } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../../..");
const TEST_DATABASE = process.env.TEST_DATABASE_NAME ?? "sentinelpay_test";

const args = new Set(process.argv.slice(2));
const AS_JSON = args.has("--json");
const ITERATIONS = Math.max(
  3,
  Number(
    process.argv.find((arg) => arg.startsWith("--iterations="))?.slice(13),
  ) || 7,
);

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

function databaseUrl() {
  const base = process.env.BENCH_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL is not configured.");

  if (process.env.BENCH_DATABASE_URL) return base;

  const url = new URL(base);
  url.pathname = `/${TEST_DATABASE}`;
  return url.toString();
}

function percentiles(samples) {
  if (samples.length === 0) return { p50: null, p95: null, p99: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

function findSortNode(node) {
  if (node["Node Type"] === "Sort") return node;
  for (const child of node["Plans"] ?? []) {
    const found = findSortNode(child);
    if (found) return found;
  }
  return null;
}

function summarizePlan(plan) {
  const root = plan.Plan;
  const nodes = [];
  const walk = (node) => {
    nodes.push({
      node: node["Node Type"],
      relation: node["Relation Name"] ?? null,
      index: node["Index Name"] ?? null,
      actualRows: node["Actual Rows"] ?? null,
    });
    for (const child of node["Plans"] ?? []) walk(child);
  };
  walk(root);

  const sort = findSortNode(root);
  return {
    planningTimeMs: Number((plan["Planning Time"] ?? 0).toFixed(3)),
    executionTimeMs: Number((plan["Execution Time"] ?? 0).toFixed(3)),
    sharedHitBlocks: root["Shared Hit Blocks"] ?? 0,
    sharedReadBlocks: root["Shared Read Blocks"] ?? 0,
    topNode: root["Node Type"],
    usesSeqScan: nodes.some((entry) => entry.node === "Seq Scan"),
    indexes: nodes.filter((entry) => entry.index).map((entry) => entry.index),
    sortMethod: sort?.["Sort Method"] ?? null,
    sortsInMemory: sort ? sort["Sort Method"] === "quicksort" : true,
    rowsReturned: root["Actual Rows"] ?? null,
  };
}

async function main() {
  await loadRootEnv();
  const url = databaseUrl();
  const client = new Client({ connectionString: url });
  await client.connect();

  const lookup = async (sql, fallback = null) => {
    const result = await client.query(sql);
    return result.rows[0] ?? fallback;
  };

  const sampleUser =
    (await lookup(
      `SELECT user_id AS id
       FROM transactions
       GROUP BY user_id
       ORDER BY COUNT(*) DESC
       LIMIT 1`,
    )) ??
    (await lookup(`SELECT id FROM users ORDER BY created_at ASC LIMIT 1`));
  const sampleTransaction = await lookup(
    `SELECT id, user_id, currency FROM transactions ORDER BY created_at DESC LIMIT 1`,
  );
  const sampleWallet = await lookup(
    `SELECT wallet_id FROM ledger_accounts WHERE wallet_id IS NOT NULL LIMIT 1`,
  );
  const sampleJournal = await lookup(
    `SELECT id FROM ledger_journals ORDER BY created_at DESC LIMIT 1`,
  );

  const userId = sampleUser?.id ?? "00000000-0000-0000-0000-000000000000";
  const transactionId =
    sampleTransaction?.id ?? "00000000-0000-0000-0000-000000000000";
  const currency = sampleTransaction?.currency ?? "USD";
  const walletId =
    sampleWallet?.wallet_id ?? "00000000-0000-0000-0000-000000000000";
  const journalId =
    sampleJournal?.id ?? "00000000-0000-0000-0000-000000000000";

  const uuid = /^[0-9a-f-]{36}$/i;
  const assertUuid = (value) => {
    if (!uuid.test(value)) throw new Error("Unexpected identifier from database");
    return value;
  };

  const queries = [
    {
      name: "customer transaction history (20 rows)",
      sql: `
        SELECT id, type, status, amount, fee_amount, currency, created_at
        FROM transactions
        WHERE user_id = '${assertUuid(userId)}'
        ORDER BY created_at DESC
        LIMIT 20`,
    },
    {
      name: "admin transaction list (status + newest 50)",
      sql: `
        SELECT t.id, t.type, t.status, t.amount, t.currency, t.created_at,
               u.email
        FROM transactions t
        JOIN users u ON u.id = t.user_id
        WHERE t.status = 'COMPLETED'
        ORDER BY t.created_at DESC
        LIMIT 50`,
    },
    {
      name: "ledger entries for one transaction",
      sql: `
        SELECT e.account_id, e.direction, e.amount::TEXT AS amount
        FROM ledger_entries e
        JOIN ledger_journals j ON j.id = e.journal_id
        WHERE j.transaction_id = '${assertUuid(transactionId)}'
        ORDER BY e.created_at`,
    },
    {
      name: "wallet balance derived from ledger",
      sql: `
        SELECT COALESCE(SUM(
          CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END
        ), 0)::TEXT AS balance
        FROM ledger_accounts a
        JOIN ledger_entries e ON e.account_id = a.id
        WHERE a.wallet_id = '${assertUuid(walletId)}'
          AND a.account_type = 'WALLET'`,
    },
    {
      name: "journal balance for one journal",
      sql: `
        SELECT
          COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount END), 0)::TEXT AS debits,
          COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount END), 0)::TEXT AS credits
        FROM ledger_entries
        WHERE journal_id = '${assertUuid(journalId)}'`,
    },
    {
      name: "outbox due events (worker claim scan)",
      sql: `
        SELECT id, event_type, available_at
        FROM event_outbox
        WHERE status IN ('PENDING', 'FAILED')
          AND available_at <= NOW()
        ORDER BY available_at
        LIMIT 25`,
    },
    {
      name: "risk assessments awaiting decision",
      sql: `
        SELECT transaction_id, user_id, score, level, decision, created_at
        FROM transaction_risk_assessments
        WHERE decision = 'PENDING'
        ORDER BY created_at DESC
        LIMIT 50`,
    },
    {
      name: "BI daily transaction volume (30 days)",
      sql: `
        SELECT DATE_TRUNC('day', created_at) AS day, type, currency,
               COUNT(*)::INTEGER AS count,
               COALESCE(SUM(amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT AS volume
        FROM transactions
        WHERE created_at >= NOW() - INTERVAL '30 days'
        GROUP BY 1, 2, 3
        ORDER BY 1 ASC, 2 ASC, 3 ASC`,
    },
    {
      name: "compliance cases past SLA",
      sql: `
        SELECT id, priority, sla_due_at
        FROM compliance_cases
        WHERE status IN ('OPEN', 'INVESTIGATING')
          AND sla_due_at IS NOT NULL
          AND sla_due_at < NOW()
        ORDER BY sla_due_at ASC
        LIMIT 50`,
    },
  ];

  const plans = [];
  for (const query of queries) {
    const samples = [];
    let summary = null;
    for (let i = 0; i < ITERATIONS; i += 1) {
      const result = await client.query(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`,
      );
      const plan = result.rows[0]["QUERY PLAN"][0];
      samples.push(plan["Execution Time"] ?? 0);
      summary = summarizePlan(plan);
    }
    const stats = percentiles(samples);
    plans.push({
      name: query.name,
      medianExecutionMs: Number(stats.p50.toFixed(3)),
      p95ExecutionMs: Number(stats.p95.toFixed(3)),
      planningMs: summary.planningTimeMs,
      rowsReturned: summary.rowsReturned,
      scan: summary.usesSeqScan
        ? summary.topNode === "Seq Scan"
          ? "Seq Scan (top node)"
          : "contains Seq Scan"
        : "index access",
      indexes: summary.indexes,
      sortMethod: summary.sortMethod,
      sortsInMemory: summary.sortsInMemory,
      sharedHitBlocks: summary.sharedHitBlocks,
      sharedReadBlocks: summary.sharedReadBlocks,
    });
  }

  const indexStats = await client.query(`
    SELECT
      c.relname AS table,
      i.relname AS index,
      s.idx_scan,
      s.idx_tup_read,
      s.idx_tup_fetch,
      pg_size_pretty(pg_relation_size(s.indexrelid)) AS size
    FROM pg_stat_user_indexes s
    JOIN pg_class c ON c.oid = s.relid
    JOIN pg_class i ON i.oid = s.indexrelid
    WHERE c.relname IN (
      'users', 'wallets', 'transactions', 'ledger_journals', 'ledger_entries',
      'audit_logs', 'security_events', 'event_outbox', 'webhook_deliveries',
      'transaction_risk_assessments', 'compliance_cases', 'notifications',
      'refund_requests'
    )
    ORDER BY c.relname, i.relname
  `);

  const tableStats = await client.query(`
    SELECT
      relname AS table,
      n_live_tup AS live_rows,
      seq_scan,
      idx_scan,
      pg_size_pretty(pg_total_relation_size(relid)) AS size
    FROM pg_stat_user_tables
    WHERE relname IN (
      'users', 'wallets', 'transactions', 'ledger_journals', 'ledger_entries',
      'audit_logs', 'security_events', 'event_outbox', 'webhook_deliveries',
      'transaction_risk_assessments', 'compliance_cases', 'notifications',
      'refund_requests'
    )
    ORDER BY pg_total_relation_size(relid) DESC
  `);

  const mismatch = await client.query(`
    SELECT COUNT(*)::INTEGER AS mismatched
    FROM (
      SELECT a.wallet_id, w.balance, SUM(
        CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END
      ) AS ledger_balance
      FROM ledger_accounts a
      JOIN wallets w ON w.id = a.wallet_id
      JOIN ledger_entries e ON e.account_id = a.id
      WHERE a.account_type = 'WALLET'
      GROUP BY a.wallet_id, w.balance
      HAVING w.balance <> SUM(
        CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END
      )
    ) mismatches
  `);

  const poolStats = { max: 20, sequential: null, concurrent: [] };
  const pool = new Pool({ connectionString: url, max: 20 });
  try {
    await pool.query("SELECT 1");

    const sequentialSamples = [];
    for (let i = 0; i < 200; i += 1) {
      const started = performance.now();
      await pool.query("SELECT 1 AS ok");
      sequentialSamples.push(performance.now() - started);
    }
    const sequential = percentiles(sequentialSamples);
    poolStats.sequential = {
      queries: sequentialSamples.length,
      p50Ms: Number(sequential.p50.toFixed(2)),
      p95Ms: Number(sequential.p95.toFixed(2)),
      p99Ms: Number(sequential.p99.toFixed(2)),
      qps: Number(
        (sequentialSamples.length /
          (sequentialSamples.reduce((sum, value) => sum + value, 0) / 1000)).toFixed(0),
      ),
    };

    for (const concurrency of [10, 20]) {
      const total = 300;
      const latencies = [];
      let next = 0;
      const started = performance.now();
      const worker = async () => {
        while (next < total) {
          next += 1;
          const begin = performance.now();
          await pool.query("SELECT 1 AS ok");
          latencies.push(performance.now() - begin);
        }
      };
      await Promise.all(
        Array.from({ length: concurrency }, () => worker()),
      );
      const elapsedMs = performance.now() - started;
      const stats = percentiles(latencies);
      poolStats.concurrent.push({
        concurrency,
        queries: total,
        elapsedMs: Number(elapsedMs.toFixed(0)),
        p50Ms: Number(stats.p50.toFixed(2)),
        p95Ms: Number(stats.p95.toFixed(2)),
        p99Ms: Number(stats.p99.toFixed(2)),
        qps: Number(((total / elapsedMs) * 1000).toFixed(0)),
      });
    }
  } finally {
    await pool.end();
  }

  await client.end();

  const report = {
    generatedAt: new Date().toISOString(),
    database: new URL(url).pathname.replace(/^\//, ""),
    iterations: ITERATIONS,
    dataset: {
      users: Number(
        (tableStats.rows.find((row) => row.table === "users") ?? {}).live_rows ?? 0,
      ),
      transactions: Number(
        (tableStats.rows.find((row) => row.table === "transactions") ?? {}).live_rows ??
          0,
      ),
      ledgerEntries: Number(
        (tableStats.rows.find((row) => row.table === "ledger_entries") ?? {})
          .live_rows ?? 0,
      ),
      walletLedgerMismatches: mismatch.rows[0].mismatched,
    },
    plans,
    indexStats: indexStats.rows,
    tableStats: tableStats.rows,
    pool: poolStats,
  };

  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`SentinelPay database benchmark — ${report.generatedAt}`);
  console.log(
    `Database: ${report.database} | iterations per query: ${ITERATIONS} | ` +
      `users=${report.dataset.users} transactions=${report.dataset.transactions} ` +
      `ledger_entries=${report.dataset.ledgerEntries}`,
  );
  console.log("");
  console.log("Query plans (median execution, EXPLAIN ANALYZE + BUFFERS):");
  for (const plan of plans) {
    console.log(
      `  [${plan.medianExecutionMs.toFixed(3)} ms p95=${plan.p95ExecutionMs.toFixed(3)} ms] ` +
        `${plan.name}`,
    );
    console.log(
      `    rows=${plan.rowsReturned} scan=${plan.scan} ` +
        `indexes=${plan.indexes.length ? plan.indexes.join(",") : "(none)"} ` +
        `sort=${plan.sortMethod ?? "none"} buffers=hit:${plan.sharedHitBlocks} read:${plan.sharedReadBlocks}`,
    );
  }
  console.log("");
  console.log("Table statistics:");
  for (const row of tableStats.rows) {
    console.log(
      `  ${row.table.padEnd(30)} rows=${String(row.live_rows).padStart(6)} ` +
        `seq_scan=${String(row.seq_scan).padStart(5)} idx_scan=${String(row.idx_scan).padStart(5)} ` +
        `size=${row.size}`,
    );
  }
  console.log("");
  console.log("Index statistics:");
  for (const row of indexStats.rows) {
    console.log(
      `  ${row.table.padEnd(28)} ${row.index.padEnd(42)} ` +
        `idx_scan=${String(row.idx_scan).padStart(5)} size=${row.size}`,
    );
  }
  console.log("");
  console.log(
    `Pool: max=${poolStats.max} sequential p50=${poolStats.sequential.p50Ms} ms ` +
      `p95=${poolStats.sequential.p95Ms} ms qps=${poolStats.sequential.qps}`,
  );
  for (const run of poolStats.concurrent) {
    console.log(
      `  concurrency=${String(run.concurrency).padStart(2)} p50=${run.p50Ms} ms ` +
        `p95=${run.p95Ms} ms p99=${run.p99Ms} ms qps=${run.qps} elapsed=${run.elapsedMs} ms`,
    );
  }
  console.log("");
  console.log(
    `Wallet balance vs ledger mismatches: ${report.dataset.walletLedgerMismatches} ` +
      (report.dataset.walletLedgerMismatches === 0 ? "(consistent)" : "(INCONSISTENT)"),
  );
}

main().catch((error) => {
  console.error(`Benchmark failed: ${error.message}`);
  process.exitCode = 1;
});

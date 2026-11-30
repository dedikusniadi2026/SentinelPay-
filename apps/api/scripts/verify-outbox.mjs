import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

import { encryptField } from "../dist/common/crypto/secret-crypto.js";

const { Client } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../../..");
const TEST_DATABASE = process.env.TEST_DATABASE_NAME ?? "sentinelpay_test";
const PORT = Number(process.env.OUTBOX_VERIFY_PORT ?? 4417);

const results = [];
let failures = 0;

function check(label, condition, detail = "") {
  if (condition) {
    results.push(`PASS ${label}`);
  } else {
    failures += 1;
    results.push(`FAIL ${label}${detail ? ` -> ${detail}` : ""}`);
  }
}

async function loadRootEnv() {
  const content = await readFile(path.join(rootDir, ".env"), "utf8");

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

function testDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${TEST_DATABASE}`;
  return url.toString();
}

function runWorker(env, batch = 10) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [path.join(scriptDir, "outbox-worker.mjs"), "--once", `--batch=${batch}`],
      {
        cwd: path.resolve(scriptDir, ".."),
        env,
      },
    );

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill(), 60_000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function verifySignature(secret, headers, body) {
  const header = headers["x-sentinelpay-signature"] ?? "";
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header);
  if (!match) return false;

  const expected = createHmac("sha256", secret)
    .update(`${match[1]}.${body}`)
    .digest("hex");

  return expected === match[2];
}

async function main() {
  await loadRootEnv();

  const connectionString = testDatabaseUrl();
  const encryptionSecret =
    process.env.MFA_ENCRYPTION_KEY ?? process.env.SESSION_SECRET;

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }

  if (!encryptionSecret || Buffer.byteLength(encryptionSecret) < 32) {
    throw new Error("MFA_ENCRYPTION_KEY/SESSION_SECRET is not configured.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  const secret = `whsec_verify_${randomUUID().replaceAll("-", "")}`;
  const endpointSuffix = randomUUID().slice(0, 8);
  const eventType = `verify.webhook.${endpointSuffix}`;

  const behaviour = {
    primary: false,
    flaky: true,
    failing: true,
  };
  const received = [];
  let flakyAttempts = 0;

  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      received.push({
        path: request.url,
        headers: request.headers,
        body,
        signatureValid: verifySignature(secret, request.headers, body),
      });

      if (request.url === "/primary" && behaviour.primary) {
        response.writeHead(200).end("ok");
        return;
      }

      if (request.url === "/flaky" && behaviour.flaky) {
        flakyAttempts += 1;
        if (flakyAttempts <= 2) {
          response.writeHead(500).end("retry");
          return;
        }
        response.writeHead(200).end("ok");
        return;
      }

      if (request.url === "/failing") {
        response.writeHead(500).end("fail");
        return;
      }

      response.writeHead(404).end();
    });
  });

  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));

  const workerEnv = {
    ...process.env,
    DATABASE_URL: connectionString,
    MFA_ENCRYPTION_KEY: process.env.MFA_ENCRYPTION_KEY,
  };

  let endpointIds = [];
  let eventIds = [];

  // Drain any events left PENDING by earlier e2e runs so the fixtures seeded
  // below are inside the first claimed batch. There are no endpoints yet, so
  // this only marks residual events PUBLISHED.
  await runWorker(workerEnv, 500);

  try {
    async function seedEndpoint(label, route) {
      const result = await client.query(
        `INSERT INTO webhook_endpoints (label, url, secret_encrypted, event_types)
         VALUES ($1, $2, $3, $4::text[]) RETURNING id`,
        [
          `verify-${label}-${endpointSuffix}`,
          `http://127.0.0.1:${PORT}/${route}`,
          encryptField(secret, encryptionSecret),
          [eventType],
        ],
      );
      endpointIds.push(result.rows[0].id);
      return result.rows[0].id;
    }

    async function seedEvent(aggregateId = randomUUID()) {
      const result = await client.query(
        `INSERT INTO event_outbox (event_type, aggregate_type, aggregate_id, payload)
         VALUES ($1, 'VERIFICATION', $2, $3::jsonb) RETURNING id`,
        [eventType, aggregateId, JSON.stringify({ probe: "outbox-verification" })],
      );
      eventIds.push(result.rows[0].id);
      return result.rows[0].id;
    }

    async function deliveryFor(endpointId, eventId) {
      const result = await client.query(
        `SELECT id, status, attempts, response_status, last_error
         FROM webhook_deliveries
         WHERE endpoint_id = $1 AND outbox_event_id = $2`,
        [endpointId, eventId],
      );
      return result.rows[0];
    }

    // 1. Happy path: signed delivery reaches a real HTTP receiver.
    const primaryId = await seedEndpoint("primary", "primary");
    const primaryEvent = await seedEvent();
    behaviour.primary = true;

    let worker = await runWorker(workerEnv);
    check("worker exits cleanly", worker.status === 0, worker.stderr.slice(0, 300));

    let delivered = await deliveryFor(primaryId, primaryEvent);
    if (!delivered) {
      console.log("worker stdout:", worker.stdout);
      console.log("worker stderr:", worker.stderr);
      throw new Error(
        `No delivery row created for primary endpoint/event. Worker exit=${worker.status}`,
      );
    }
    check(
      "delivery row marked DELIVERED",
      delivered?.status === "DELIVERED",
      `${delivered?.status} response=${delivered?.response_status} error=${delivered?.last_error}`,
    );
    check("delivery captured HTTP 200", delivered?.response_status === 200);
    check(
      "receiver got exactly one signed request",
      received.filter((item) => item.path === "/primary").length === 1,
    );
    check(
      "HMAC signature over timestamp.body is valid",
      received[0]?.signatureValid === true,
    );

    const envelope = JSON.parse(received[0]?.body ?? "{}");
    check("webhook envelope carries event id", envelope.id === primaryEvent);
    check("webhook envelope carries schema version", envelope.version === 1);
    check("webhook envelope carries payload", envelope.data?.probe === "outbox-verification");

    const outbox = await client.query(
      `SELECT status, attempts FROM event_outbox WHERE id = $1`,
      [primaryEvent],
    );
    check("outbox event marked PUBLISHED", outbox.rows[0]?.status === "PUBLISHED");
    check("consumer receipt recorded", (
      await client.query(
        `SELECT message FROM (
           SELECT 'present' AS message FROM event_consumer_receipts
           WHERE event_id = $1 AND consumer = $2
         ) receipt`,
        [primaryEvent, `webhook-fanout:${primaryId}`],
      )
    ).rows.length === 1);

    // 2. Retry path: 500, 500 then success with exponential backoff reset.
    const flakyId = await seedEndpoint("flaky", "flaky");
    const flakyEvent = await seedEvent();

    worker = await runWorker(workerEnv);
    check("retry run exits cleanly", worker.status === 0, worker.stderr.slice(0, 300));

    let flakyDelivery = await deliveryFor(flakyId, flakyEvent);
    check("first failure recorded as FAILED", flakyDelivery?.status === "FAILED", flakyDelivery?.status);
    check("retry counter incremented", flakyDelivery?.attempts === 1, String(flakyDelivery?.attempts));

    for (let round = 0; round < 2; round += 1) {
      await client.query(
        `UPDATE webhook_deliveries SET next_attempt_at = NOW() WHERE id = $1`,
        [flakyDelivery.id],
      );
      worker = await runWorker(workerEnv);
      check(`retry round ${round + 2} exits cleanly`, worker.status === 0);
      flakyDelivery = await deliveryFor(flakyId, flakyEvent);
    }

    check(
      "delivery succeeds after two transient failures",
      flakyDelivery?.status === "DELIVERED",
      flakyDelivery?.status,
    );
    check("delivery attempt count is 3", flakyDelivery?.attempts === 3, String(flakyDelivery?.attempts));

    // 3. Dead-letter path: failures beyond max attempts.
    const failingId = await seedEndpoint("failing", "failing");
    const failingEvent = await seedEvent();

    await client.query(
      `INSERT INTO webhook_deliveries (endpoint_id, outbox_event_id, attempts)
       VALUES ($1, $2, 4)`,
      [failingId, failingEvent],
    );

    worker = await runWorker(workerEnv);
    check("dead-letter run exits cleanly", worker.status === 0);

    const failingDelivery = await deliveryFor(failingId, failingEvent);
    check(
      "delivery moves to DEAD_LETTER after max attempts",
      failingDelivery?.status === "DEAD_LETTER",
      failingDelivery?.status,
    );

    // 4. Stale claim recovery uses last_attempt_at.
    const staleEvent = await seedEvent();
    await client.query(
      `UPDATE event_outbox
       SET status = 'PUBLISHING', attempts = 1,
           last_attempt_at = NOW() - INTERVAL '10 minutes'
       WHERE id = $1`,
      [staleEvent],
    );

    worker = await runWorker(workerEnv);
    check("stale-claim run exits cleanly", worker.status === 0);

    const recovered = await client.query(
      `SELECT status FROM event_outbox WHERE id = $1`,
      [staleEvent],
    );
    check(
      "stale PUBLISHING claim is recovered and re-published",
      recovered.rows[0]?.status === "PUBLISHED",
      recovered.rows[0]?.status,
    );

    // 5. Heartbeat recorded for monitoring.
    const heartbeat = await client.query(
      `SELECT value FROM system_settings
       WHERE key = 'worker.outbox_heartbeat'`,
    );
    check("worker heartbeat recorded", Boolean(heartbeat.rows[0]?.value?.at));
  } finally {
    server.close();

    if (endpointIds.length > 0) {
      await client.query(
        `DELETE FROM webhook_deliveries WHERE endpoint_id = ANY($1::uuid[])`,
        [endpointIds],
      );
      await client.query(
        `DELETE FROM event_consumer_receipts WHERE consumer LIKE 'webhook-fanout:%'
           AND event_id = ANY($1::uuid[])`,
        [eventIds],
      );
      await client.query(
        `DELETE FROM webhook_endpoints WHERE id = ANY($1::uuid[])`,
        [endpointIds],
      );
    }

    if (eventIds.length > 0) {
      await client.query(`DELETE FROM event_outbox WHERE id = ANY($1::uuid[])`, [
        eventIds,
      ]);
    }

    await client.end();
  }

  console.log(results.join("\n"));
  console.log(
    failures === 0
      ? "Outbox verification completed: all checks passed."
      : `Outbox verification failed: ${failures} check(s) failed.`,
  );

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Outbox verification failed: ${error.message}`);
  process.exitCode = 1;
});

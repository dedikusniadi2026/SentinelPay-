import {
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomUUID,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../../..");

const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 25;
const STALE_CLAIM_MINUTES = 5;
const REQUEST_TIMEOUT_MS = 8_000;
const VERSION = "v1";
const IV_BYTES = 12;

function parseArgs(argv) {
  const options = {
    once: false,
    interval: 5_000,
    batch: BATCH_SIZE,
  };

  for (const arg of argv) {
    if (arg === "--once") options.once = true;
    if (arg.startsWith("--interval=")) {
      options.interval = Math.max(1_000, Number(arg.slice(11)) || 5_000);
    }
    if (arg.startsWith("--batch=")) {
      options.batch = Math.min(100, Math.max(1, Number(arg.slice(8)) || BATCH_SIZE));
    }
  }

  return options;
}

async function loadRootEnv() {
  const envPath = path.join(rootDir, ".env");
  let content;

  try {
    content = await readFile(envPath, "utf8");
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

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function deriveKey(secret) {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from("sentinelpay-field-encryption-salt", "utf8"),
      Buffer.from("sentinelpay-field-encryption", "utf8"),
      32,
    ),
  );
}

function decryptField(payload, secret) {
  const [version, ivValue, tagValue, ciphertextValue] = payload.split(".");

  if (version !== VERSION || !ivValue || !tagValue || !ciphertextValue) {
    throw new Error("Unsupported encrypted field payload");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey(secret),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function backoffSeconds(attempts) {
  const base = Math.min(30 * 2 ** Math.max(0, attempts - 1), 3_600);
  return base + Math.floor(Math.random() * 30);
}

function envelope(event) {
  return JSON.stringify({
    id: event.event_id,
    type: event.event_type,
    version: event.event_version,
    createdAt: event.created_at.toISOString(),
    data: event.payload,
  });
}

async function featureEnabled(client, key) {
  const result = await client.query(
    `SELECT enabled FROM feature_flags WHERE key = $1`,
    [key],
  );
  return result.rows[0]?.enabled === true;
}

async function recoverStaleClaims(client) {
  const result = await client.query(
    `
      UPDATE event_outbox
      SET status = 'FAILED',
          available_at = NOW(),
          last_error = 'Delivery worker stopped while publishing'
      WHERE status = 'PUBLISHING'
        AND last_attempt_at < NOW() - ($1::int * INTERVAL '1 minute')
      RETURNING id
    `,
    [STALE_CLAIM_MINUTES],
  );

  const deliveries = await client.query(
    `
      UPDATE webhook_deliveries
      SET status = 'FAILED',
          next_attempt_at = NOW(),
          last_error = 'Delivery worker stopped while sending'
      WHERE status = 'DELIVERING'
        AND updated_at < NOW() - ($1::int * INTERVAL '1 minute')
      RETURNING id
    `,
    [STALE_CLAIM_MINUTES],
  );

  return (result.rowCount ?? 0) + (deliveries.rowCount ?? 0);
}

async function expireRefunds(client) {
  await client.query("BEGIN");

  try {
    const expired = await client.query(
      `
        UPDATE refund_requests
        SET status = 'EXPIRED', updated_at = NOW(),
            decision_note = COALESCE(decision_note, 'Approval window expired')
        WHERE status IN ('REQUESTED', 'AWAITING_SECOND_APPROVAL')
          AND expires_at IS NOT NULL
          AND expires_at < NOW()
        RETURNING id, reference, customer_user_id
      `,
    );

    for (const refund of expired.rows) {
      await client.query(
        `
          INSERT INTO notifications (user_id, type, title, body)
          VALUES ($1, 'REFUND', 'Refund request expired',
                  'Your refund request ' || $2 || ' expired before it was approved.')
        `,
        [refund.customer_user_id, refund.reference],
      );

      await client.query(
        `
          INSERT INTO event_outbox (
            event_type, aggregate_type, aggregate_id, payload
          )
          VALUES ('refund.expired', 'REFUND', $1, $2::jsonb)
        `,
        [
          refund.id,
          JSON.stringify({
            refundId: refund.id,
            reference: refund.reference,
            status: "EXPIRED",
            occurredAt: new Date().toISOString(),
          }),
        ],
      );
    }

    await client.query("COMMIT");
    return expired.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function dispatchEvents(client, batch) {
  const claimed = await client.query(
    `
      WITH claimed AS (
        SELECT id
        FROM event_outbox
        WHERE status IN ('PENDING', 'FAILED')
          AND available_at <= NOW()
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT $1
      )
      UPDATE event_outbox o
      SET status = 'PUBLISHING', attempts = o.attempts + 1,
          last_attempt_at = NOW()
      FROM claimed
      WHERE o.id = claimed.id
      RETURNING o.*
    `,
    [batch],
  );

  let fannedOut = 0;
  let withoutEndpoints = 0;

  for (const event of claimed.rows) {
    try {
      const endpoints = await client.query(
        `
          SELECT id
          FROM webhook_endpoints
          WHERE status = 'ACTIVE'
            AND (cardinality(event_types) = 0 OR $1 = ANY(event_types))
        `,
        [event.event_type],
      );

      for (const endpoint of endpoints.rows) {
        await client.query("BEGIN");

        try {
          const receipt = await client.query(
            `
              INSERT INTO event_consumer_receipts (consumer, event_id)
              VALUES ($1, $2)
              ON CONFLICT DO NOTHING
              RETURNING consumer
            `,
            [`webhook-fanout:${endpoint.id}`, event.id],
          );

          if ((receipt.rowCount ?? 0) > 0) {
            await client.query(
              `
                INSERT INTO webhook_deliveries (endpoint_id, outbox_event_id)
                VALUES ($1, $2)
                ON CONFLICT (endpoint_id, outbox_event_id) DO NOTHING
              `,
              [endpoint.id, event.id],
            );
          }

          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }

      if (endpoints.rowCount === 0) {
        withoutEndpoints += 1;
      } else {
        fannedOut += 1;
      }

      await client.query(
        `
          UPDATE event_outbox
          SET status = 'PUBLISHED', published_at = NOW(), last_error = NULL
          WHERE id = $1
        `,
        [event.id],
      );
    } catch (error) {
      await client.query(
        `
          UPDATE event_outbox
          SET status = 'FAILED',
              available_at = NOW() + ($2::int * INTERVAL '1 second'),
              last_error = $3
          WHERE id = $1
        `,
        [
          event.id,
          backoffSeconds(event.attempts),
          String(error instanceof Error ? error.message : error).slice(0, 500),
        ],
      );
    }
  }

  return {
    claimed: claimed.rowCount ?? 0,
    fannedOut,
    withoutEndpoints,
  };
}

async function deliverDue(client, batch, encryptionSecret) {
  const claimed = await client.query(
    `
      WITH claimed AS (
        SELECT id
        FROM webhook_deliveries
        WHERE status IN ('PENDING', 'FAILED')
          AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT $1
      )
      UPDATE webhook_deliveries d
      SET status = 'DELIVERING', attempts = d.attempts + 1, updated_at = NOW()
      FROM claimed
      WHERE d.id = claimed.id
      RETURNING d.*
    `,
    [batch],
  );

  let delivered = 0;
  let failed = 0;
  let deadLettered = 0;

  for (const delivery of claimed.rows) {
    const context = await client.query(
      `
        SELECT
          d.id AS delivery_id,
          d.attempts,
          e.url,
          e.secret_encrypted,
          e.status AS endpoint_status,
          o.id AS event_id,
          o.event_type,
          o.event_version,
          o.payload,
          o.created_at
        FROM webhook_deliveries d
        JOIN webhook_endpoints e ON e.id = d.endpoint_id
        JOIN event_outbox o ON o.id = d.outbox_event_id
        WHERE d.id = $1
      `,
      [delivery.id],
    );

    const row = context.rows[0];

    if (!row) {
      continue;
    }

    if (row.endpoint_status !== "ACTIVE") {
      await client.query(
        `
          UPDATE webhook_deliveries
          SET status = 'DEAD_LETTER', last_error = 'Endpoint is disabled',
              updated_at = NOW()
          WHERE id = $1
        `,
        [delivery.id],
      );
      deadLettered += 1;
      continue;
    }

    const body = envelope(row);
    const timestamp = Math.floor(Date.now() / 1000);
    const secret = decryptField(row.secret_encrypted, encryptionSecret);
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.${body}`)
      .digest("hex");

    let responseStatus = null;
    let lastError = null;

    try {
      const response = await fetch(row.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "SentinelPay-Webhook/1.0",
          "X-SentinelPay-Delivery-Id": row.delivery_id,
          "X-SentinelPay-Event-Id": row.event_id,
          "X-SentinelPay-Event-Type": row.event_type,
          "X-SentinelPay-Event-Version": String(row.event_version),
          "X-SentinelPay-Timestamp": String(timestamp),
          "X-SentinelPay-Signature": `t=${timestamp},v1=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      responseStatus = response.status;
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
      }
    } catch (error) {
      lastError = String(error instanceof Error ? error.message : error);
    }

    if (!lastError) {
      await client.query(
        `
          UPDATE webhook_deliveries
          SET status = 'DELIVERED', response_status = $2,
              delivered_at = NOW(), last_error = NULL, updated_at = NOW()
          WHERE id = $1
        `,
        [delivery.id, responseStatus],
      );
      delivered += 1;
      continue;
    }

    const exhausted = row.attempts >= MAX_ATTEMPTS;

    await client.query(
      `
        UPDATE webhook_deliveries
        SET status = $2,
            response_status = $3,
            last_error = $4,
            next_attempt_at = NOW() + ($5::int * INTERVAL '1 second'),
            updated_at = NOW()
        WHERE id = $1
      `,
      [
        delivery.id,
        exhausted ? "DEAD_LETTER" : "FAILED",
        responseStatus,
        lastError.slice(0, 500),
        exhausted ? 0 : backoffSeconds(row.attempts),
      ],
    );

    if (exhausted) {
      deadLettered += 1;
    } else {
      failed += 1;
    }
  }

  return {
    claimed: claimed.rowCount ?? 0,
    delivered,
    failed,
    deadLettered,
  };
}

async function recordHeartbeat(client, stats) {
  const value = {
    at: new Date().toISOString(),
    pid: process.pid,
    ...stats,
  };

  await client.query(
    `
      INSERT INTO system_settings (key, value, updated_at)
      VALUES ('worker.outbox_heartbeat', $1::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_at = NOW()
    `,
    [JSON.stringify(value)],
  );
}

async function main() {
  await loadRootEnv();

  const options = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL;
  const encryptionSecret =
    process.env.MFA_ENCRYPTION_KEY ?? process.env.SESSION_SECRET;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!encryptionSecret || Buffer.byteLength(encryptionSecret) < 32) {
    throw new Error(
      "MFA_ENCRYPTION_KEY (or SESSION_SECRET fallback) must contain at least 32 bytes.",
    );
  }

  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
    application_name: "sentinelpay-outbox-worker",
  });

  await client.connect();

  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  console.log(
    JSON.stringify({
      level: "info",
      message: "outbox worker started",
      mode: options.once ? "once" : "loop",
      intervalMs: options.interval,
    }),
  );

  try {
    do {
      const startedAt = Date.now();
      const stale = await recoverStaleClaims(client);
      const expiredRefunds = await expireRefunds(client);
      const enabled = await featureEnabled(client, "webhooks.enabled");

      const events = enabled
        ? await dispatchEvents(client, options.batch)
        : { claimed: 0, fannedOut: 0, withoutEndpoints: 0, disabled: true };
      const deliveries = enabled
        ? await deliverDue(client, options.batch, encryptionSecret)
        : { claimed: 0, delivered: 0, failed: 0, deadLettered: 0, disabled: true };

      const stats = {
        staleClaimsRecovered: stale,
        expiredRefunds,
        events,
        deliveries,
        durationMs: Date.now() - startedAt,
      };

      await recordHeartbeat(client, stats);
      console.log(JSON.stringify({ level: "info", ...stats }));

      if (options.once) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, options.interval));
    } while (!stopping);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      level: "error",
      message: "outbox worker failed",
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});

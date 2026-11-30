import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import { metrics } from "../common/observability/metrics.js";
import { AppRedisService } from "../common/redis/redis.service.js";

function firstInfoValue(info: string, key: string): string | null {
  const match = info.match(new RegExp(`^${key}:(.*)$`, "m"));

  return match ? match[1].trim() : null;
}

function infoNumber(info: string, key: string): number | null {
  const parsed = Number(firstInfoValue(info, key));

  return Number.isFinite(parsed) ? parsed : null;
}

function configured(name: string): boolean {
  return Boolean(process.env[name]);
}

@Injectable()
export class InfrastructureService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: AppRedisService,
  ) {}

  private async databaseSnapshot() {
    const started = Date.now();

    try {
      const result = await this.db.query<{
        version: string;
        size: string;
        connections: number;
        migrations: number;
      }>(
        `
          SELECT
            version() AS "version",
            pg_database_size(current_database())::TEXT AS "size",
            (
              SELECT COUNT(*)::INTEGER
              FROM pg_stat_activity
              WHERE datname = current_database()
            ) AS "connections",
            (SELECT COUNT(*)::INTEGER FROM schema_migrations) AS "migrations"
        `,
      );

      const row = result.rows[0];

      return {
        status: "ok" as const,
        latencyMs: Date.now() - started,
        version: row?.version ?? null,
        databaseSizeBytes: row?.size ?? null,
        activeConnections: row?.connections ?? null,
        appliedMigrations: row?.migrations ?? null,
        pool: {
          total: this.db.pool.totalCount,
          idle: this.db.pool.idleCount,
          waiting: this.db.pool.waitingCount,
        },
      };
    } catch {
      return {
        status: "error" as const,
        latencyMs: null,
        version: null,
        databaseSizeBytes: null,
        activeConnections: null,
        appliedMigrations: null,
        pool: {
          total: this.db.pool.totalCount,
          idle: this.db.pool.idleCount,
          waiting: this.db.pool.waitingCount,
        },
      };
    }
  }

  private async redisSnapshot() {
    const started = Date.now();

    try {
      const pong = await this.redis.client.ping();

      if (pong !== "PONG") {
        throw new Error("Redis did not answer PONG");
      }

      const info = await this.redis.client.info();

      return {
        status: "ok" as const,
        latencyMs: Date.now() - started,
        version: firstInfoValue(info, "redis_version"),
        usedMemory: firstInfoValue(info, "used_memory_human"),
        connectedClients: infoNumber(info, "connected_clients"),
        uptimeSeconds: infoNumber(info, "uptime_in_seconds"),
        keys: await this.redis.client.dbsize(),
      };
    } catch {
      return {
        status: "error" as const,
        latencyMs: null,
        version: null,
        usedMemory: null,
        connectedClients: null,
        uptimeSeconds: null,
        keys: null,
      };
    }
  }

  private async outboxActivity() {
    try {
      const result = await this.db.query<{
        pending: number;
        failed: number;
        deadLetter: number;
        lastPublishedAt: Date | null;
        oldestPendingAgeSeconds: number | null;
      }>(
        `
          SELECT
            COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER AS pending,
            COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS failed,
            COUNT(*) FILTER (WHERE status = 'DEAD_LETTER')::INTEGER AS "deadLetter",
            MAX(published_at) AS "lastPublishedAt",
            CEIL(
              EXTRACT(EPOCH FROM (
                NOW() - MIN(created_at) FILTER (WHERE status = 'PENDING')
              ))
            )::INTEGER AS "oldestPendingAgeSeconds"
          FROM event_outbox
        `,
      );

      return result.rows[0];
    } catch {
      return null;
    }
  }

  async overview() {
    const [postgres, redis, outbox] = await Promise.all([
      this.databaseSnapshot(),
      this.redisSnapshot(),
      this.outboxActivity(),
    ]);

    return {
      checkedAt: new Date().toISOString(),
      status:
        postgres.status === "ok" && redis.status === "ok"
          ? "ok"
          : "degraded",
      runtime: {
        node: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        rssBytes: process.memoryUsage().rss,
        environment: process.env.NODE_ENV ?? "unknown",
        version: process.env.npm_package_version ?? null,
      },
      postgres,
      redis,
      backgroundWork: {
        pending: outbox?.pending ?? null,
        failed: outbox?.failed ?? null,
        deadLetter: outbox?.deadLetter ?? null,
        lastPublishedAt: outbox?.lastPublishedAt ?? null,
        oldestPendingAgeSeconds: outbox?.oldestPendingAgeSeconds ?? null,
        runnerVisible: false,
        note: "The outbox worker runs as a standalone process and is not supervised by this API.",
      },
    };
  }

  async services() {
    const [postgres, redis, outbox] = await Promise.all([
      this.databaseSnapshot(),
      this.redisSnapshot(),
      this.outboxActivity(),
    ]);

    const lastPublished = outbox?.lastPublishedAt
      ? new Date(outbox.lastPublishedAt).getTime()
      : null;
    const workerActive =
      lastPublished !== null && Date.now() - lastPublished < 5 * 60_000;

    return {
      generatedAt: new Date().toISOString(),
      services: [
        {
          name: "SentinelPay API",
          kind: "APPLICATION",
          status: "ok",
          detail: `Node ${process.version}`,
          checkedBy: "process",
        },
        {
          name: "PostgreSQL",
          kind: "DATABASE",
          status: postgres.status,
          detail:
            postgres.latencyMs !== null
              ? `${postgres.latencyMs} ms · ${postgres.activeConnections ?? 0} connections`
              : "Unreachable",
          checkedBy: "live query",
        },
        {
          name: "Redis",
          kind: "CACHE",
          status: redis.status,
          detail:
            redis.latencyMs !== null
              ? `${redis.latencyMs} ms · ${redis.keys ?? 0} keys`
              : "Unreachable",
          checkedBy: "live PING",
        },
        {
          name: "Transactional outbox worker",
          kind: "WORKER",
          status: workerActive ? "ok" : "unknown",
          detail: outbox?.lastPublishedAt
            ? `Last published ${new Date(outbox.lastPublishedAt).toISOString()}`
            : "No published events recorded",
          checkedBy: "outbox publish timestamps",
          note: "The worker is a standalone script; this API cannot query its process state.",
        },
      ],
    };
  }

  async observability() {
    return {
      generatedAt: new Date().toISOString(),
      exporters: [
        {
          name: "OpenTelemetry",
          configured: configured("OTEL_EXPORTER_OTLP_ENDPOINT"),
          connected: false,
          note: configured("OTEL_EXPORTER_OTLP_ENDPOINT")
            ? "OTEL_EXPORTER_OTLP_ENDPOINT is present. This deployment does not start an exporter, so telemetry is not being shipped."
            : "No OTLP endpoint configured.",
        },
        {
          name: "Prometheus",
          configured: false,
          connected: false,
          note: "No Prometheus scrape endpoint is exposed by this application.",
        },
        {
          name: "Grafana",
          configured: configured("GRAFANA_URL"),
          connected: false,
          note: configured("GRAFANA_URL")
            ? "A Grafana URL is recorded, but no dashboard provisioning or data source is managed here."
            : "No Grafana instance configured.",
        },
        {
          name: "Datadog",
          configured: configured("DD_API_KEY"),
          connected: false,
          note: configured("DD_API_KEY")
            ? "DD_API_KEY is present. No Datadog agent or SDK is started by this application."
            : "No Datadog credentials configured.",
        },
      ],
    };
  }

  database() {
    return this.databaseSnapshot();
  }

  redisMetrics() {
    return this.redisSnapshot();
  }

  metrics() {
    return metrics.snapshot();
  }
}

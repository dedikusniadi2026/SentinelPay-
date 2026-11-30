import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { AuditService } from "../audit/audit.service.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  type CreateReleaseDto,
  type ReleaseEnvironment,
  type ReleaseQueryDto,
  type ReleaseStatus,
  type UpdateFeatureFlagDto,
  type UpdateReleaseStatusDto,
} from "./dto/releases.dto.js";

const ALLOWED_TRANSITIONS: Record<ReleaseStatus, ReleaseStatus[]> = {
  PLANNED: ["DEPLOYED", "FAILED"],
  DEPLOYED: ["ROLLED_BACK"],
  ROLLED_BACK: [],
  FAILED: [],
};

export interface ReleaseRow {
  id: string;
  version: string;
  commitSha: string | null;
  environment: ReleaseEnvironment;
  status: ReleaseStatus;
  notes: string | null;
  deployedBy: string | null;
  deployedByEmail: string | null;
  deployedAt: string | null;
  createdAt: string;
}

export interface ConfigCheck {
  key: string;
  status: "ok" | "warning" | "error";
  detail: string;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isRedisUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "redis:" || url.protocol === "rediss:";
  } catch {
    return false;
  }
}

@Injectable()
export class ReleasesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async list(query: ReleaseQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = [];
    const params: unknown[] = [];

    if (query.environment) {
      params.push(query.environment);
      filters.push(`r.environment = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

    const [rows, count] = await Promise.all([
      this.db.query<ReleaseRow>(
        `
          SELECT
            r.id,
            r.version,
            r.commit_sha AS "commitSha",
            r.environment,
            r.status,
            r.notes,
            r.deployed_by AS "deployedBy",
            u.email AS "deployedByEmail",
            r.deployed_at AS "deployedAt",
            r.created_at AS "createdAt"
          FROM application_releases r
          LEFT JOIN users u ON u.id = r.deployed_by
          ${where}
          ORDER BY r.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::INTEGER AS "total" FROM application_releases r ${where}`,
        params,
      ),
    ]);

    return {
      page,
      pageSize,
      total: count.rows[0]?.total ?? 0,
      rows: rows.rows,
    };
  }

  async create(
    actorUserId: string,
    dto: CreateReleaseDto,
  ): Promise<ReleaseRow> {
    try {
      const result = await this.db.query<ReleaseRow>(
        `
          INSERT INTO application_releases (
            version, commit_sha, environment, status, notes
          )
          VALUES ($1, $2, $3, 'PLANNED', $4)
          RETURNING
            id,
            version,
            commit_sha AS "commitSha",
            environment,
            status,
            notes,
            deployed_by AS "deployedBy",
            NULL::text AS "deployedByEmail",
            deployed_at AS "deployedAt",
            created_at AS "createdAt"
        `,
        [
          dto.version,
          dto.commitSha ?? null,
          dto.environment,
          dto.notes ?? null,
        ],
      );

      const release = result.rows[0];

      await this.audit.record({
        actorUserId,
        action: "RELEASE_CREATED",
        targetType: "application_release",
        targetId: release.id,
        metadata: {
          version: release.version,
          environment: release.environment,
          commitSha: release.commitSha,
        },
      });

      return release;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "23505"
      ) {
        throw new ConflictException(
          `Release ${dto.version} already exists for ${dto.environment}`,
        );
      }
      throw error;
    }
  }

  async updateStatus(
    actorUserId: string,
    releaseId: string,
    dto: UpdateReleaseStatusDto,
  ): Promise<ReleaseRow> {
    return this.db.transaction(async (client) => {
      const current = await client.query<{
        id: string;
        version: string;
        environment: ReleaseEnvironment;
        status: ReleaseStatus;
      }>(
        `
          SELECT id, version, environment, status
          FROM application_releases
          WHERE id = $1
          FOR UPDATE
        `,
        [releaseId],
      );

      const release = current.rows[0];

      if (!release) {
        throw new NotFoundException("Release not found");
      }

      if (!ALLOWED_TRANSITIONS[release.status].includes(dto.status)) {
        throw new BadRequestException(
          `Cannot move release from ${release.status} to ${dto.status}`,
        );
      }

      if (dto.status === "DEPLOYED") {
        await client.query(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          [`release:${release.environment}`],
        );

        const active = await client.query<{ version: string }>(
          `
            SELECT version
            FROM application_releases
            WHERE environment = $1
              AND status = 'DEPLOYED'
              AND id <> $2
          `,
          [release.environment, release.id],
        );

        if (active.rows.length > 0) {
          throw new ConflictException(
            `Release ${active.rows[0].version} is still deployed in ` +
              `${release.environment}; roll it back before deploying again`,
          );
        }
      }

      const result = await client.query<ReleaseRow>(
        `
          UPDATE application_releases
          SET
            status = $2::varchar,
            notes = COALESCE($3, notes),
            deployed_by = CASE
              WHEN $2::varchar = 'DEPLOYED' THEN $4
              ELSE deployed_by
            END,
            deployed_at = CASE
              WHEN $2::varchar = 'DEPLOYED' THEN NOW()
              ELSE deployed_at
            END
          WHERE id = $1
          RETURNING
            id,
            version,
            commit_sha AS "commitSha",
            environment,
            status,
            notes,
            deployed_by AS "deployedBy",
            NULL::text AS "deployedByEmail",
            deployed_at AS "deployedAt",
            created_at AS "createdAt"
        `,
        [release.id, dto.status, dto.notes ?? null, actorUserId],
      );

      await this.audit.record({
        actorUserId,
        action: "RELEASE_STATUS_UPDATED",
        targetType: "application_release",
        targetId: release.id,
        metadata: {
          version: release.version,
          environment: release.environment,
          from: release.status,
          to: dto.status,
        },
      });

      return result.rows[0];
    });
  }

  async featureFlags() {
    const result = await this.db.query<{
      key: string;
      description: string;
      enabled: boolean;
      updatedByEmail: string | null;
      updatedAt: string;
    }>(
      `
        SELECT
          f.key,
          f.description,
          f.enabled,
          u.email AS "updatedByEmail",
          f.updated_at AS "updatedAt"
        FROM feature_flags f
        LEFT JOIN users u ON u.id = f.updated_by
        ORDER BY f.key
      `,
    );

    return { flags: result.rows };
  }

  async updateFeatureFlag(
    actorUserId: string,
    key: string,
    dto: UpdateFeatureFlagDto,
  ) {
    const result = await this.db.query<{
      key: string;
      description: string;
      enabled: boolean;
      updatedByEmail: string | null;
      updatedAt: string;
    }>(
      `
        UPDATE feature_flags
        SET
          enabled = $2,
          description = COALESCE($3, description),
          updated_by = $4,
          updated_at = NOW()
        WHERE key = $1
        RETURNING
          key,
          description,
          enabled,
          NULL::text AS "updatedByEmail",
          updated_at AS "updatedAt"
      `,
      [key, dto.enabled, dto.description ?? null, actorUserId],
    );

    const flag = result.rows[0];

    if (!flag) {
      throw new NotFoundException(`Unknown feature flag: ${key}`);
    }

    await this.audit.record({
      actorUserId,
      action: "FEATURE_FLAG_UPDATED",
      targetType: "feature_flag",
      targetId: key,
      metadata: { enabled: flag.enabled },
    });

    return flag;
  }

  async summary() {
    const [releases, flags] = await Promise.all([
      this.db.query<ReleaseRow>(
        `
          SELECT DISTINCT ON (r.environment)
            r.id,
            r.version,
            r.commit_sha AS "commitSha",
            r.environment,
            r.status,
            r.notes,
            r.deployed_by AS "deployedBy",
            u.email AS "deployedByEmail",
            r.deployed_at AS "deployedAt",
            r.created_at AS "createdAt"
          FROM application_releases r
          LEFT JOIN users u ON u.id = r.deployed_by
          WHERE r.status = 'DEPLOYED'
          ORDER BY r.environment, r.deployed_at DESC
        `,
      ),
      this.db.query<{ total: number; enabled: number }>(
        `
          SELECT
            COUNT(*)::INTEGER AS "total",
            COUNT(*) FILTER (WHERE enabled)::INTEGER AS "enabled"
          FROM feature_flags
        `,
      ),
    ]);

    const config = this.validateConfig();

    return {
      currentReleases: releases.rows,
      featureFlags: flags.rows[0] ?? { total: 0, enabled: 0 },
      config: {
        status: config.some((check) => check.status === "error")
          ? "error"
          : config.some((check) => check.status === "warning")
            ? "warning"
            : "ok",
        checks: config,
        checkedAt: new Date().toISOString(),
      },
    };
  }

  validateConfig(): ConfigCheck[] {
    const checks: ConfigCheck[] = [];
    const nodeEnv = process.env.NODE_ENV ?? "development";

    checks.push({
      key: "NODE_ENV",
      status: ["development", "test", "production"].includes(nodeEnv)
        ? "ok"
        : "error",
      detail: ["development", "test", "production"].includes(nodeEnv)
        ? `running as ${nodeEnv}`
        : "must be development, test or production",
    });

    const databaseUrl = this.config.get<string>("DATABASE_URL") ?? "";
    checks.push({
      key: "DATABASE_URL",
      status: databaseUrl ? "ok" : "error",
      detail: databaseUrl
        ? databaseUrl.startsWith("postgres")
          ? "PostgreSQL connection string configured"
          : "connection string is not PostgreSQL"
        : "missing",
    });

    const redisUrl = this.config.get<string>("REDIS_URL") ?? "";
    checks.push({
      key: "REDIS_URL",
      status: isRedisUrl(redisUrl) ? "ok" : "error",
      detail: !redisUrl
        ? "missing"
        : isRedisUrl(redisUrl)
          ? "Redis connection string configured"
          : "connection string is not redis:// or rediss://",
    });

    const sessionSecret = this.config.get<string>("SESSION_SECRET") ?? "";
    checks.push({
      key: "SESSION_SECRET",
      status: Buffer.byteLength(sessionSecret) >= 32 ? "ok" : "error",
      detail:
        Buffer.byteLength(sessionSecret) >= 32
          ? "at least 32 bytes"
          : "must contain at least 32 bytes",
    });

    const mfaKey = this.config.get<string>("MFA_ENCRYPTION_KEY");
    checks.push({
      key: "MFA_ENCRYPTION_KEY",
      status: !mfaKey
        ? nodeEnv === "production"
          ? "warning"
          : "ok"
        : Buffer.byteLength(mfaKey) >= 32
          ? "ok"
          : "error",
      detail: !mfaKey
        ? "not set; falls back to SESSION_SECRET for field encryption"
        : Buffer.byteLength(mfaKey) >= 32
          ? "at least 32 bytes"
          : "must contain at least 32 bytes",
    });

    const webOrigin = this.config.get<string>("WEB_ORIGIN");
    checks.push({
      key: "WEB_ORIGIN",
      status: !webOrigin
        ? nodeEnv === "production"
          ? "error"
          : "warning"
        : webOrigin
            .split(",")
            .map((origin) => origin.trim())
            .filter(Boolean)
            .every(isHttpUrl)
          ? "ok"
          : "error",
      detail: !webOrigin
        ? "not set; defaults to http://127.0.0.1:5173 for CORS and Origin checks"
        : "allow-list parsed",
    });

    const debugTokens = this.config.get<string>("AUTH_DEBUG_TOKENS") === "true";
    checks.push({
      key: "AUTH_DEBUG_TOKENS",
      status: debugTokens && nodeEnv === "production" ? "error" : "ok",
      detail:
        debugTokens && nodeEnv === "production"
          ? "debug token printing must be disabled in production"
          : debugTokens
            ? "enabled outside production"
            : "disabled",
    });

    const trustProxy = this.config.get<string>("TRUST_PROXY");
    checks.push({
      key: "TRUST_PROXY",
      status:
        nodeEnv === "production" && trustProxy !== "true" ? "warning" : "ok",
      detail:
        nodeEnv === "production" && trustProxy !== "true"
          ? "not enabled; client IPs and secure cookies may be wrong behind a proxy"
          : trustProxy === "true"
            ? "enabled"
            : "disabled",
    });

    return checks;
  }
}

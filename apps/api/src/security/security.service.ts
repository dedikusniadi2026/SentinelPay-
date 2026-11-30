import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";

import { DatabaseService } from "../common/database/database.service.js";

export interface SecurityEventInput {
  userId?: string | null;
  identifier?: string | null;
  eventType: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export interface RegisterSessionInput {
  userId: string;
  sessionId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  expiresAt: Date;
  deviceId?: string | null;
}

export interface SecurityEventQuery {
  page?: number;
  pageSize?: number;
  eventType?: string;
  userId?: string;
}

@Injectable()
export class SecurityService {
  constructor(private readonly db: DatabaseService) {}

  hashToken(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }

  async recordEvent(input: SecurityEventInput): Promise<void> {
    await this.db.query(
      `
        INSERT INTO security_events (
          user_id,
          identifier,
          event_type,
          ip_address,
          user_agent,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `,
      [
        input.userId ?? null,
        input.identifier?.slice(0, 254) ?? null,
        input.eventType,
        input.ipAddress ?? null,
        input.userAgent ?? null,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  }

  async listEvents(query: SecurityEventQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = [];
    const params: unknown[] = [];

    if (query.eventType) {
      params.push(query.eventType);
      filters.push(`event_type = $${params.length}`);
    }

    if (query.userId) {
      params.push(query.userId);
      filters.push(`user_id = $${params.length}`);
    }

    const where =
      filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            id,
            user_id AS "userId",
            identifier,
            event_type AS "eventType",
            ip_address AS "ipAddress",
            user_agent AS "userAgent",
            metadata,
            created_at AS "createdAt"
          FROM security_events
          ${where}
          ORDER BY created_at DESC, id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM security_events ${where}`,
        countParams,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async listUserEvents(userId: string, query: SecurityEventQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const params: unknown[] = [userId];
    const eventTypeFilter = query.eventType
      ? `AND event_type = $${params.length + 1}`
      : "";

    if (query.eventType) {
      params.push(query.eventType);
    }

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            id,
            event_type AS "eventType",
            ip_address AS "ipAddress",
            user_agent AS "userAgent",
            metadata,
            created_at AS "createdAt"
          FROM security_events
          WHERE user_id = $1 ${eventTypeFilter}
          ORDER BY created_at DESC, id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM security_events
          WHERE user_id = $1 ${eventTypeFilter}
        `,
        params,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async registerSession(input: RegisterSessionInput): Promise<string> {
    const result = await this.db.query<{ id: string }>(
      `
        INSERT INTO user_sessions (
          user_id,
          session_id_hash,
          user_agent,
          ip_address,
          expires_at,
          device_id
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
      `,
      [
        input.userId,
        this.hashToken(input.sessionId),
        input.userAgent ?? null,
        input.ipAddress ?? null,
        input.expiresAt,
        input.deviceId ?? null,
      ],
    );

    return result.rows[0].id;
  }

  async upsertDevice(input: {
    userId: string;
    deviceHash: string;
    label: string;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<{ id: string; isNew: boolean; wasRevoked: boolean }> {
    const result = await this.db.query<{
      id: string;
      is_new: boolean;
      was_revoked: boolean;
    }>(
      `
        WITH existing AS (
          SELECT id, revoked_at
          FROM user_devices
          WHERE user_id = $1 AND device_hash = $2
        ),
        upsert AS (
          INSERT INTO user_devices (
            user_id, device_hash, label, user_agent, ip_address
          )
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (user_id, device_hash)
          DO UPDATE SET
            label = EXCLUDED.label,
            user_agent = EXCLUDED.user_agent,
            ip_address = EXCLUDED.ip_address,
            last_seen_at = NOW(),
            revoked_at = NULL
          RETURNING id, (xmax = 0) AS is_new
        )
        SELECT
          upsert.id,
          upsert.is_new,
          COALESCE(
            (SELECT existing.revoked_at IS NOT NULL FROM existing),
            FALSE
          ) AS was_revoked
        FROM upsert
      `,
      [
        input.userId,
        input.deviceHash,
        input.label,
        input.userAgent ?? null,
        input.ipAddress ?? null,
      ],
    );

    return {
      id: result.rows[0].id,
      isNew: result.rows[0].is_new,
      wasRevoked: result.rows[0].was_revoked,
    };
  }

  async listDevices(userId: string) {
    const result = await this.db.query(
      `
        SELECT
          id,
          label,
          user_agent AS "userAgent",
          ip_address AS "ipAddress",
          first_seen_at AS "firstSeenAt",
          last_seen_at AS "lastSeenAt",
          revoked_at AS "revokedAt"
        FROM user_devices
        WHERE user_id = $1
        ORDER BY last_seen_at DESC
        LIMIT 50
      `,
      [userId],
    );

    return result.rows;
  }

  async revokeDevice(
    deviceId: string,
    userId: string,
  ): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const device = await client.query(
        `
          UPDATE user_devices
          SET revoked_at = COALESCE(revoked_at, NOW())
          WHERE id = $1 AND user_id = $2
          RETURNING id
        `,
        [deviceId, userId],
      );

      if ((device.rowCount ?? 0) === 0) {
        return false;
      }

      await client.query(
        `
          UPDATE user_sessions
          SET revoked_at = COALESCE(revoked_at, NOW())
          WHERE device_id = $1
            AND user_id = $2
            AND revoked_at IS NULL
        `,
        [deviceId, userId],
      );

      return true;
    });
  }

  async lastLoginIp(userId: string): Promise<string | null> {
    const result = await this.db.query<{ ip_address: string | null }>(
      `
        SELECT ip_address
        FROM security_events
        WHERE user_id = $1 AND event_type = 'LOGIN_SUCCESS'
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `,
      [userId],
    );

    return result.rows[0]?.ip_address ?? null;
  }

  async validateSession(
    sessionDbId: string,
    userId: string,
  ): Promise<boolean> {
    const result = await this.db.query(
      `
        UPDATE user_sessions
        SET last_seen_at = NOW()
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND expires_at > NOW()
          AND last_seen_at < NOW() - INTERVAL '1 minute'
        RETURNING id
      `,
      [sessionDbId, userId],
    );

    if (result.rowCount === 1) {
      return true;
    }

    const existing = await this.db.query(
      `
        SELECT 1
        FROM user_sessions
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND expires_at > NOW()
        LIMIT 1
      `,
      [sessionDbId, userId],
    );

    return (existing.rowCount ?? 0) > 0;
  }

  async revokeSession(
    sessionDbId: string,
    userId: string,
  ): Promise<boolean> {
    const result = await this.db.query(
      `
        UPDATE user_sessions
        SET revoked_at = COALESCE(revoked_at, NOW())
        WHERE id = $1 AND user_id = $2
        RETURNING id
      `,
      [sessionDbId, userId],
    );

    return (result.rowCount ?? 0) > 0;
  }

  async revokeAllSessions(
    userId: string,
    exceptSessionDbId?: string,
  ): Promise<number> {
    const result = await this.db.query(
      `
        UPDATE user_sessions
        SET revoked_at = NOW()
        WHERE user_id = $1
          AND revoked_at IS NULL
          AND ($2::uuid IS NULL OR id <> $2::uuid)
      `,
      [userId, exceptSessionDbId ?? null],
    );

    return result.rowCount ?? 0;
  }

  async listSessions(userId: string) {
    const result = await this.db.query(
      `
        SELECT
          id,
          user_agent AS "userAgent",
          ip_address AS "ipAddress",
          created_at AS "createdAt",
          last_seen_at AS "lastSeenAt",
          expires_at AS "expiresAt",
          revoked_at AS "revokedAt"
        FROM user_sessions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50
      `,
      [userId],
    );

    return result.rows;
  }
}

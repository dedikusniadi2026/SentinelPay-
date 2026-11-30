import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";

export interface AuditEntryInput {
  actorUserId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuditQuery {
  page?: number;
  pageSize?: number;
  action?: string;
  actorUserId?: string;
  targetType?: string;
  targetId?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async record(input: AuditEntryInput): Promise<void> {
    await this.db.query(
      `
        INSERT INTO audit_logs (
          actor_user_id,
          action,
          target_type,
          target_id,
          metadata,
          ip_address,
          user_agent
        )
        VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
      `,
      [
        input.actorUserId ?? null,
        input.action,
        input.targetType ?? null,
        input.targetId ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.ipAddress ?? null,
        input.userAgent ?? null,
      ],
    );
  }

  async findAll(query: AuditQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = [];
    const params: unknown[] = [];

    if (query.action) {
      params.push(query.action);
      filters.push(`action = $${params.length}`);
    }

    if (query.actorUserId) {
      params.push(query.actorUserId);
      filters.push(`actor_user_id = $${params.length}`);
    }

    if (query.targetType) {
      params.push(query.targetType);
      filters.push(`target_type = $${params.length}`);
    }

    if (query.targetId) {
      params.push(query.targetId);
      filters.push(`target_id = $${params.length}`);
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
            actor_user_id AS "actorUserId",
            action,
            target_type AS "targetType",
            target_id AS "targetId",
            metadata,
            ip_address AS "ipAddress",
            user_agent AS "userAgent",
            created_at AS "createdAt"
          FROM audit_logs
          ${where}
          ORDER BY created_at DESC, id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM audit_logs ${where}`,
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
}

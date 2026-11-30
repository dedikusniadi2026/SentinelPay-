import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import type { FailedAttemptQueryDto } from "./dto/settings.dto.js";

@Injectable()
export class OperationsService {
  constructor(private readonly db: DatabaseService) {}

  async listFailedAttempts(query: FailedAttemptQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.code) {
      params.push(query.code);
      filters.push(`a.failure_code = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(u.email ILIKE $${params.length} OR a.failure_message ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            a.id,
            a.type,
            a.amount::TEXT AS amount,
            a.currency,
            a.failure_code AS "failureCode",
            a.failure_message AS "failureMessage",
            a.metadata,
            a.created_at AS "createdAt",
            a.wallet_id AS "walletId",
            w.name AS "walletName",
            u.email
          FROM transaction_attempts a
          LEFT JOIN users u ON u.id = a.user_id
          LEFT JOIN wallets w ON w.id = a.wallet_id
          ${where}
          ORDER BY a.created_at DESC, a.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM transaction_attempts a
          LEFT JOIN users u ON u.id = a.user_id
          ${where}
        `,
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

  async runtimeStatus() {
    const pool = this.db.pool;

    return {
      uptimeSeconds: Math.floor(process.uptime()),
      databasePool: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
      },
      backgroundJobs: {
        runnerConfigured: false,
        jobs: [],
        note: "No background job runner is deployed in this environment. Scheduled reconciliation and reminder jobs are not available.",
      },
    };
  }
}

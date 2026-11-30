import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import { SecurityService } from "../security/security.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { TransactionsService } from "../transactions/transactions.service.js";
import {
  ALL_ROLES,
  PERMISSIONS,
  ROLE_LEVEL,
  ROLE_PERMISSIONS,
} from "../auth/permissions.js";
import type { AuthenticatedUser, UserRole } from "../auth/authenticated-user.js";
import type {
  AdminUserQueryDto,
  AdminWalletQueryDto,
} from "./dto/admin.dto.js";

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly security: SecurityService,
    private readonly notifications: NotificationsService,
    private readonly transactions: TransactionsService,
  ) {}

  async getStats() {
    const result = await this.db.query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM users) AS "totalUsers",
        (
          SELECT COUNT(*)::INTEGER FROM users WHERE status = 'ACTIVE'
        ) AS "activeUsers",
        (SELECT COUNT(*)::INTEGER FROM wallets) AS "totalWallets",
        (
          SELECT COUNT(*)::INTEGER FROM wallets WHERE status = 'FROZEN'
        ) AS "frozenWallets",
        (SELECT COUNT(*)::INTEGER FROM transfers) AS "totalTransfers",
        (
          SELECT COUNT(*)::INTEGER
          FROM transfers
          WHERE created_at >= NOW() - INTERVAL '24 hours'
        ) AS "transfersLast24h",
        (SELECT COUNT(*)::INTEGER FROM transactions) AS "totalTransactions",
        (
          SELECT COUNT(*)::INTEGER
          FROM transactions
          WHERE created_at >= NOW() - INTERVAL '24 hours'
        ) AS "transactionsLast24h",
        (
          SELECT COUNT(*)::INTEGER
          FROM transactions
          WHERE review_status = 'FLAGGED'
        ) AS "flaggedTransactions",
        (
          SELECT COUNT(*)::INTEGER
          FROM security_events
          WHERE created_at >= NOW() - INTERVAL '24 hours'
        ) AS "securityEventsLast24h",
        (
          SELECT COALESCE(SUM(amount), 0)::TEXT
          FROM transactions
          WHERE status = 'COMPLETED'
            AND currency = 'IDR'
            AND created_at >= NOW() - INTERVAL '24 hours'
        ) AS "volume24hIdr",
        (
          SELECT COALESCE(SUM(amount), 0)::TEXT
          FROM transactions
          WHERE status = 'COMPLETED'
            AND currency = 'USD'
            AND created_at >= NOW() - INTERVAL '24 hours'
        ) AS "volume24hUsd"
    `);

    return result.rows[0];
  }

  async getRoleCatalog() {
    const counts = await this.db.query<{
      role: UserRole;
      memberCount: number;
    }>(`
      SELECT role, COUNT(*)::INTEGER AS "memberCount"
      FROM users
      GROUP BY role
    `);

    const byRole = new Map(
      counts.rows.map((row) => [row.role, row.memberCount]),
    );

    return {
      permissions: PERMISSIONS,
      roles: ALL_ROLES.map((role) => ({
        role,
        level: ROLE_LEVEL[role],
        staff: role !== "CUSTOMER",
        permissions: ROLE_PERMISSIONS[role],
        memberCount: byRole.get(role) ?? 0,
      })),
    };
  }

  async getFraudSummary() {
    const [review, risk, riskEvents, flagged] = await Promise.all([
      this.db.query<{
        flagged: number;
        unreviewed: number;
        cleared: number;
      }>(`
        SELECT
          COUNT(*) FILTER (WHERE review_status = 'FLAGGED')::INTEGER
            AS flagged,
          COUNT(*) FILTER (WHERE review_status = 'UNREVIEWED')::INTEGER
            AS unreviewed,
          COUNT(*) FILTER (WHERE review_status = 'CLEARED')::INTEGER
            AS cleared
        FROM transactions
      `),
      this.db.query<{
        riskEvents24h: number;
        failedSignIns24h: number;
        blockedSignIns24h: number;
      }>(`
        SELECT
          COUNT(*)::INTEGER AS "riskEvents24h",
          COUNT(*) FILTER (WHERE event_type = 'LOGIN_FAILED')::INTEGER
            AS "failedSignIns24h",
          COUNT(*) FILTER (WHERE event_type = 'LOGIN_BLOCKED')::INTEGER
            AS "blockedSignIns24h"
        FROM security_events
        WHERE created_at >= NOW() - INTERVAL '24 hours'
          AND event_type IN ('LOGIN_FAILED', 'LOGIN_BLOCKED')
      `),
      this.db.query(`
        SELECT
          id,
          event_type AS "eventType",
          identifier,
          ip_address AS "ipAddress",
          created_at AS "createdAt"
        FROM security_events
        WHERE created_at >= NOW() - INTERVAL '7 days'
          AND event_type IN ('LOGIN_FAILED', 'LOGIN_BLOCKED')
        ORDER BY created_at DESC, id DESC
        LIMIT 20
      `),
      this.db.query(`
        SELECT
          t.id,
          t.reference,
          t.type,
          t.status,
          t.amount::TEXT AS amount,
          t.currency,
          t.review_note AS "reviewNote",
          t.reviewed_at AS "reviewedAt",
          t.created_at AS "createdAt",
          u.email AS "userEmail"
        FROM transactions t
        JOIN users u ON u.id = t.user_id
        WHERE t.review_status = 'FLAGGED'
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT 15
      `),
    ]);

    return {
      generatedAt: new Date(),
      reviewCounts: review.rows[0],
      riskCounts: risk.rows[0],
      riskEvents: riskEvents.rows,
      flaggedTransactions: flagged.rows,
    };
  }

  async findUsersPage(query: AdminUserQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(`u.email ILIKE $${params.length}`);
    }

    if (query.role) {
      params.push(query.role);
      filters.push(`u.role = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`u.status = $${params.length}`);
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
            u.id,
            u.email,
            u.role,
            u.status,
            u.email_verified_at AS "emailVerifiedAt",
            u.last_login_at AS "lastLoginAt",
            u.created_at AS "createdAt",
            (
              SELECT COUNT(*)::INTEGER
              FROM wallets w
              WHERE w.user_id = u.id
            ) AS "walletCount",
            (
              SELECT COUNT(*)::INTEGER
              FROM transactions t
              WHERE t.user_id = u.id
            ) AS "transactionCount"
          FROM users u
          ${where}
          ORDER BY u.created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM users u ${where}`,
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

  async findUsers() {
    const result = await this.findUsersPage({
      page: 1,
      pageSize: 100,
    });

    return result.items;
  }

  async findUserDetail(userId: string) {
    const userResult = await this.db.query(
      `
        SELECT
          id,
          email,
          role,
          status,
          email_verified_at AS "emailVerifiedAt",
          last_login_at AS "lastLoginAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM users
        WHERE id = $1
        LIMIT 1
      `,
      [userId],
    );

    const user = userResult.rows[0];

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const [wallets, transactions, sessions] = await Promise.all([
      this.db.query(
        `
          SELECT
            id,
            name,
            currency,
            balance::TEXT AS balance,
            status,
            frozen_at AS "frozenAt",
            created_at AS "createdAt"
          FROM wallets
          WHERE user_id = $1
          ORDER BY created_at DESC
        `,
        [userId],
      ),
      this.transactions.findAllForAdmin({ userId, pageSize: 10 }),
      this.db.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM user_sessions
          WHERE user_id = $1
            AND revoked_at IS NULL
            AND expires_at > NOW()
        `,
        [userId],
      ),
    ]);

    return {
      user,
      wallets: wallets.rows,
      transactions: transactions.items,
      activeSessions: Number(sessions.rows[0]?.count ?? 0),
    };
  }

  async updateUserStatus(
    actor: AuthenticatedUser,
    userId: string,
    status: "ACTIVE" | "SUSPENDED" | "CLOSED",
    reason: string | undefined,
  ) {
    if (actor.id === userId) {
      throw new ForbiddenException(
        "You cannot change your own account status",
      );
    }

    const target = await this.findTargetUser(userId);

    if (ROLE_LEVEL[target.role] >= ROLE_LEVEL[actor.role]) {
      throw new ForbiddenException(
        "You cannot manage an account with equal or higher privileges",
      );
    }

    if (target.status === status) {
      throw new BadRequestException(
        `Account is already ${status.toLowerCase()}`,
      );
    }

    const result = await this.db.query(
      `
        UPDATE users
        SET status = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING
          id,
          email,
          role,
          status,
          created_at AS "createdAt"
      `,
      [status, userId],
    );

    if (status !== "ACTIVE") {
      await this.security.revokeAllSessions(userId);
    }

    await this.security.recordEvent({
      userId,
      identifier: target.email,
      eventType: "ACCOUNT_STATUS_CHANGED",
      metadata: { status, reason: reason ?? null, actorId: actor.id },
    });

    await this.notifications.notify(
      userId,
      "SECURITY",
      status === "ACTIVE"
        ? "Account reactivated"
        : `Account ${status.toLowerCase()}`,
      status === "ACTIVE"
        ? "Your account has been reactivated by an administrator."
        : `Your account was ${status.toLowerCase()} by an administrator${reason ? `: ${reason}` : "."}`,
    );

    return result.rows[0];
  }

  async updateUserRole(
    actor: AuthenticatedUser,
    userId: string,
    role: UserRole,
  ) {
    if (actor.role !== "SUPER_ADMIN") {
      throw new ForbiddenException(
        "Only a super administrator can change roles",
      );
    }

    if (actor.id === userId) {
      throw new ForbiddenException("You cannot change your own role");
    }

    const target = await this.findTargetUser(userId);

    if (target.role === role) {
      throw new BadRequestException(`User already has role ${role}`);
    }

    const result = await this.db.query(
      `
        UPDATE users
        SET role = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING
          id,
          email,
          role,
          status,
          created_at AS "createdAt"
      `,
      [role, userId],
    );

    await this.security.revokeAllSessions(userId);

    return result.rows[0];
  }

  private async findTargetUser(userId: string) {
    const result = await this.db.query<{
      id: string;
      email: string;
      role: UserRole;
      status: string;
    }>(
      `SELECT id, email, role, status FROM users WHERE id = $1 LIMIT 1`,
      [userId],
    );

    const user = result.rows[0];

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return user;
  }

  async findWalletsPage(query: AdminWalletQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(w.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`,
      );
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`w.status = $${params.length}`);
    }

    if (query.currency) {
      params.push(query.currency);
      filters.push(`w.currency = $${params.length}`);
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
            w.id,
            w.name,
            w.currency,
            w.balance::TEXT AS balance,
            w.status,
            w.frozen_at AS "frozenAt",
            w.frozen_by AS "frozenBy",
            w.created_at AS "createdAt",
            w.user_id AS "userId",
            u.email AS "userEmail"
          FROM wallets w
          INNER JOIN users u ON u.id = w.user_id
          ${where}
          ORDER BY w.created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM wallets w
          INNER JOIN users u ON u.id = w.user_id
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

  async updateWalletStatus(
    actor: AuthenticatedUser,
    walletId: string,
    status: "ACTIVE" | "FROZEN" | "CLOSED",
    reason: string | undefined,
  ) {
    const walletResult = await this.db.query<{
      id: string;
      name: string;
      userId: string;
      status: string;
    }>(
      `
        SELECT
          id,
          name,
          user_id AS "userId",
          status
        FROM wallets
        WHERE id = $1
        LIMIT 1
      `,
      [walletId],
    );

    const wallet = walletResult.rows[0];

    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    if (wallet.status === status) {
      throw new BadRequestException(
        `Wallet is already ${status.toLowerCase()}`,
      );
    }

    await this.db.query(
      `
        UPDATE wallets
        SET
          status = $1::varchar,
          frozen_at = CASE WHEN $1::varchar = 'FROZEN' THEN NOW() ELSE NULL END,
          frozen_by = CASE WHEN $1::varchar = 'FROZEN' THEN $2::uuid ELSE NULL END,
          updated_at = NOW()
        WHERE id = $3
      `,
      [status, actor.id, walletId],
    );

    await this.notifications.notify(
      wallet.userId,
      "SECURITY",
      status === "FROZEN" ? "Wallet frozen" : `Wallet ${status.toLowerCase()}`,
      `Wallet ${wallet.name} was ${status.toLowerCase()} by an administrator${reason ? `: ${reason}` : "."}`,
    );

    return {
      id: wallet.id,
      name: wallet.name,
      status,
    };
  }
}

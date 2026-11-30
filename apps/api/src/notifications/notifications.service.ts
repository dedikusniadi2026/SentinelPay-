import { Injectable, NotFoundException } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";

export type NotificationType =
  | "WELCOME"
  | "TRANSFER"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "SECURITY"
  | "LOGIN"
  | "SYSTEM"
  | "SUPPORT"
  | "REFUND"
  | "KYC"
  | "COMPLIANCE";

export interface NotificationResponse {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface NotificationPreferences {
  transferInApp: boolean;
  securityInApp: boolean;
  loginAlerts: boolean;
}

export interface NotificationListQuery {
  page?: number;
  pageSize?: number;
  unreadOnly?: boolean;
}

const NOTIFICATION_COLUMNS = `
  id,
  type,
  title,
  body,
  read_at AS "readAt",
  created_at AS "createdAt"
`;

@Injectable()
export class NotificationsService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Best-effort delivery: a notification failure must never roll back an
   * already committed financial transaction.
   */
  async notify(
    userId: string,
    type: NotificationType,
    title: string,
    body: string,
  ): Promise<void> {
    try {
      const preferences = await this.getPreferences(userId);

      if (type === "TRANSFER" || type === "DEPOSIT" || type === "WITHDRAWAL") {
        if (!preferences.transferInApp) return;
      }

      if (type === "SECURITY" && !preferences.securityInApp) {
        return;
      }

      if (type === "LOGIN" && !preferences.loginAlerts) {
        return;
      }

      await this.db.query(
        `
          INSERT INTO notifications (user_id, type, title, body)
          VALUES ($1, $2, $3, $4)
        `,
        [userId, type, title.slice(0, 120), body],
      );
    } catch (error) {
      console.error(
        "Notification delivery failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  async findAll(userId: string, query: NotificationListQuery = {}) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const unreadFilter = query.unreadOnly ? "AND read_at IS NULL" : "";

    const [rows, count] = await Promise.all([
      this.db.query<NotificationResponse>(
        `
          SELECT ${NOTIFICATION_COLUMNS}
          FROM notifications
          WHERE user_id = $1 ${unreadFilter}
          ORDER BY created_at DESC
          LIMIT $2 OFFSET $3
        `,
        [userId, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM notifications
          WHERE user_id = $1 ${unreadFilter}
        `,
        [userId],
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

  async unreadCount(userId: string): Promise<{ count: number }> {
    const result = await this.db.query<{ count: number }>(
      `
        SELECT COUNT(*)::INTEGER AS count
        FROM notifications
        WHERE user_id = $1 AND read_at IS NULL
      `,
      [userId],
    );

    return result.rows[0] ?? { count: 0 };
  }

  async markRead(
    userId: string,
    notificationId: string,
  ): Promise<NotificationResponse> {
    const result = await this.db.query<NotificationResponse>(
      `
        UPDATE notifications
        SET read_at = COALESCE(read_at, NOW())
        WHERE id = $1 AND user_id = $2
        RETURNING ${NOTIFICATION_COLUMNS}
      `,
      [notificationId, userId],
    );

    const notification = result.rows[0];

    if (!notification) {
      throw new NotFoundException("Notification not found");
    }

    return notification;
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.db.query(
      `
        UPDATE notifications
        SET read_at = NOW()
        WHERE user_id = $1 AND read_at IS NULL
      `,
      [userId],
    );

    return { updated: result.rowCount ?? 0 };
  }

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const result = await this.db.query<NotificationPreferences>(
      `
        SELECT
          transfer_in_app AS "transferInApp",
          security_in_app AS "securityInApp",
          login_alerts AS "loginAlerts"
        FROM notification_preferences
        WHERE user_id = $1
        LIMIT 1
      `,
      [userId],
    );

    return (
      result.rows[0] ?? {
        transferInApp: true,
        securityInApp: true,
        loginAlerts: true,
      }
    );
  }

  async updatePreferences(
    userId: string,
    input: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    const result = await this.db.query<NotificationPreferences>(
      `
        INSERT INTO notification_preferences (
          user_id,
          transfer_in_app,
          security_in_app,
          login_alerts,
          updated_at
        )
        VALUES (
          $1,
          COALESCE($2, TRUE),
          COALESCE($3, TRUE),
          COALESCE($4, TRUE),
          NOW()
        )
        ON CONFLICT (user_id) DO UPDATE SET
          transfer_in_app = COALESCE($2, notification_preferences.transfer_in_app),
          security_in_app = COALESCE($3, notification_preferences.security_in_app),
          login_alerts = COALESCE($4, notification_preferences.login_alerts),
          updated_at = NOW()
        RETURNING
          transfer_in_app AS "transferInApp",
          security_in_app AS "securityInApp",
          login_alerts AS "loginAlerts"
      `,
      [
        userId,
        input.transferInApp ?? null,
        input.securityInApp ?? null,
        input.loginAlerts ?? null,
      ],
    );

    return result.rows[0];
  }
}

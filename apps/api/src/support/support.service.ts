import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../common/database/database.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import type {
  AdminTicketListQueryDto,
  AdminTicketUpdateDto,
  CreateTicketDto,
  TicketListQueryDto,
} from "./dto/support.dto.js";
import { TICKET_STATUSES } from "./dto/support.dto.js";

export interface TicketRow {
  id: string;
  reference: string;
  category: string;
  priority: string;
  status: string;
  subject: string;
  description?: string;
  userId?: string;
  customerEmail?: string;
  assignedTo: string | null;
  assigneeEmail?: string | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  messageCount?: number;
}

const STAFF_ROLES_SQL = `role <> 'CUSTOMER'`;

const TICKET_COLUMNS = `
  t.id,
  t.reference,
  t.category,
  t.priority,
  t.status,
  t.subject,
  t.assigned_to AS "assignedTo",
  t.resolved_at AS "resolvedAt",
  t.closed_at AS "closedAt",
  t.created_at AS "createdAt",
  t.updated_at AS "updatedAt"
`;

function reference(): string {
  return `SP-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}

function statusLabel(status: string): string {
  return status.replaceAll("_", " ").toLowerCase();
}

@Injectable()
export class SupportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  async createTicket(userId: string, dto: CreateTicketDto): Promise<TicketRow> {
    const ticketId = await this.db.transaction(async (client) => {
      const result = await client.query<{ id: string }>(
        `
          INSERT INTO support_tickets (
            user_id, reference, category, priority,
            subject, description
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id
        `,
        [
          userId,
          reference(),
          dto.category,
          dto.category === "COMPLAINT" ? "HIGH" : (dto.priority ?? "NORMAL"),
          dto.subject.trim(),
          dto.description.trim(),
        ],
      );

      const id = result.rows[0].id;

      await client.query(
        `
          INSERT INTO support_ticket_messages (
            ticket_id, author_user_id, author_role, body
          )
          VALUES ($1, $2, 'CUSTOMER', $3)
        `,
        [id, userId, dto.description.trim()],
      );

      return id;
    });

    return this.getTicketForUser(userId, ticketId);
  }

  async listTickets(userId: string, query: TicketListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const params: unknown[] = [userId];
    const statusFilter = query.status
      ? `AND t.status = $${params.length + 1}`
      : "";

    if (query.status) {
      params.push(query.status);
    }

    const [rows, count] = await Promise.all([
      this.db.query<TicketRow>(
        `
          SELECT
            ${TICKET_COLUMNS},
            LEFT(t.description, 160) AS preview,
            (
              SELECT COUNT(*)::INTEGER
              FROM support_ticket_messages m
              WHERE m.ticket_id = t.id AND m.internal = FALSE
            ) AS "messageCount"
          FROM support_tickets t
          WHERE t.user_id = $1 ${statusFilter}
          ORDER BY t.updated_at DESC, t.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM support_tickets t
          WHERE t.user_id = $1 ${statusFilter}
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

  async getTicketForUser(userId: string, ticketId: string) {
    const ticket = await this.findOwnedTicket(userId, ticketId);
    const messages = await this.db.query(
      `
        SELECT
          id,
          author_role AS "authorRole",
          body,
          created_at AS "createdAt"
        FROM support_ticket_messages
        WHERE ticket_id = $1 AND internal = FALSE
        ORDER BY created_at ASC, id ASC
      `,
      [ticketId],
    );

    return { ...ticket, messages: messages.rows };
  }

  async addCustomerMessage(
    userId: string,
    ticketId: string,
    body: string,
  ) {
    const ticket = await this.findOwnedTicket(userId, ticketId);

    if (ticket.status === "CLOSED") {
      throw new BadRequestException("This ticket is closed");
    }

    await this.db.transaction(async (client) => {
      await client.query(
        `
          INSERT INTO support_ticket_messages (
            ticket_id, author_user_id, author_role, body
          )
          VALUES ($1, $2, 'CUSTOMER', $3)
        `,
        [ticketId, userId, body.trim()],
      );

      await client.query(
        `
          UPDATE support_tickets
          SET
            status = CASE
              WHEN status IN ('WAITING_CUSTOMER', 'RESOLVED') THEN 'OPEN'
              ELSE status
            END,
            resolved_at = NULL,
            updated_at = NOW()
          WHERE id = $1
        `,
        [ticketId],
      );
    });

    return this.getTicketForUser(userId, ticketId);
  }

  async closeTicket(userId: string, ticketId: string) {
    const ticket = await this.findOwnedTicket(userId, ticketId);

    if (ticket.status !== "CLOSED") {
      await this.db.query(
        `
          UPDATE support_tickets
          SET status = 'CLOSED', closed_at = NOW(), updated_at = NOW()
          WHERE id = $1 AND user_id = $2
        `,
        [ticketId, userId],
      );
    }

    return this.getTicketForUser(userId, ticketId);
  }

  async listAllTickets(query: AdminTicketListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const offset = (page - 1) * pageSize;
    const filters: string[] = [];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`t.status = $${params.length}`);
    }

    if (query.priority) {
      params.push(query.priority);
      filters.push(`t.priority = $${params.length}`);
    }

    if (query.assignedTo) {
      params.push(query.assignedTo);
      filters.push(`t.assigned_to = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(t.reference ILIKE $${params.length}
          OR t.subject ILIKE $${params.length}
          OR u.email ILIKE $${params.length})`,
      );
    }

    const where =
      filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

    const [rows, count] = await Promise.all([
      this.db.query<TicketRow>(
        `
          SELECT
            ${TICKET_COLUMNS},
            u.email AS "customerEmail",
            a.email AS "assigneeEmail",
            (
              SELECT COUNT(*)::INTEGER
              FROM support_ticket_messages m
              WHERE m.ticket_id = t.id
            ) AS "messageCount"
          FROM support_tickets t
          JOIN users u ON u.id = t.user_id
          LEFT JOIN users a ON a.id = t.assigned_to
          ${where}
          ORDER BY t.updated_at DESC, t.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM support_tickets t
          JOIN users u ON u.id = t.user_id
          ${where}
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

  async summary() {
    const result = await this.db.query<{
      status: string;
      count: number;
    }>(
      `
        SELECT status, COUNT(*)::INTEGER AS count
        FROM support_tickets
        GROUP BY status
      `,
    );

    const byStatus = Object.fromEntries(
      TICKET_STATUSES.map((status) => [status, 0]),
    ) as Record<string, number>;

    for (const row of result.rows) {
      byStatus[row.status] = row.count;
    }

    const totals = await this.db.query<{
      active: number;
      unassigned: number;
      highPriority: number;
    }>(
      `
        SELECT
          COUNT(*) FILTER (
            WHERE status IN ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER')
          )::INTEGER AS active,
          COUNT(*) FILTER (
            WHERE assigned_to IS NULL
              AND status IN ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER')
          )::INTEGER AS unassigned,
          COUNT(*) FILTER (
            WHERE priority IN ('HIGH', 'URGENT')
              AND status IN ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER')
          )::INTEGER AS "highPriority"
        FROM support_tickets
      `,
    );

    return {
      ...(totals.rows[0] ?? {
        active: 0,
        unassigned: 0,
        highPriority: 0,
      }),
      byStatus,
    };
  }

  async listAgents() {
    const result = await this.db.query(
      `
        SELECT id, email, role
        FROM users
        WHERE role <> 'CUSTOMER' AND status = 'ACTIVE'
        ORDER BY email ASC
        LIMIT 100
      `,
    );

    return result.rows;
  }

  async getTicketForStaff(ticketId: string) {
    const ticket = await this.findTicketForStaff(ticketId);
    const messages = await this.db.query(
      `
        SELECT
          m.id,
          m.author_role AS "authorRole",
          m.internal,
          m.body,
          m.created_at AS "createdAt",
          u.email AS "authorEmail"
        FROM support_ticket_messages m
        LEFT JOIN users u ON u.id = m.author_user_id
        WHERE m.ticket_id = $1
        ORDER BY m.created_at ASC, m.id ASC
      `,
      [ticketId],
    );

    return { ...ticket, messages: messages.rows };
  }

  async updateTicket(ticketId: string, dto: AdminTicketUpdateDto) {
    await this.findTicketForStaff(ticketId);

    if (dto.assignedTo) {
      const assignee = await this.db.query(
        `
          SELECT id
          FROM users
          WHERE id = $1 AND ${STAFF_ROLES_SQL} AND status = 'ACTIVE'
          LIMIT 1
        `,
        [dto.assignedTo],
      );

      if ((assignee.rowCount ?? 0) === 0) {
        throw new BadRequestException(
          "Tickets can only be assigned to active staff users",
        );
      }
    }

    await this.db.query(
      `
        UPDATE support_tickets
        SET
          status = COALESCE($2, status),
          priority = COALESCE($3, priority),
          assigned_to = CASE
            WHEN $4::BOOLEAN THEN $5::UUID
            ELSE assigned_to
          END,
          resolved_at = CASE
            WHEN $2 IN ('RESOLVED', 'CLOSED') THEN COALESCE(resolved_at, NOW())
            WHEN $2 IN ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER') THEN NULL
            ELSE resolved_at
          END,
          closed_at = CASE
            WHEN $2 = 'CLOSED' THEN COALESCE(closed_at, NOW())
            WHEN $2 IS NOT NULL THEN NULL
            ELSE closed_at
          END,
          updated_at = NOW()
        WHERE id = $1
      `,
      [
        ticketId,
        dto.status ?? null,
        dto.priority ?? null,
        dto.assignedTo !== undefined,
        dto.assignedTo ?? null,
      ],
    );

    if (dto.status) {
      const ticket = await this.findTicketForStaff(ticketId);

      await this.notifications.notify(
        ticket.userId!,
        "SUPPORT",
        "Support ticket updated",
        `Ticket ${ticket.reference} is now ${statusLabel(dto.status)}.`,
      );
    }

    return this.getTicketForStaff(ticketId);
  }

  async addStaffMessage(
    ticketId: string,
    authorUserId: string,
    body: string,
    internal = false,
  ) {
    const ticket = await this.findTicketForStaff(ticketId);

    await this.db.transaction(async (client) => {
      await client.query(
        `
          INSERT INTO support_ticket_messages (
            ticket_id, author_user_id, author_role, body, internal
          )
          VALUES ($1, $2, 'STAFF', $3, $4)
        `,
        [ticketId, authorUserId, body.trim(), internal],
      );

      await client.query(
        `
          UPDATE support_tickets
          SET
            status = CASE
              WHEN $2::BOOLEAN THEN status
              WHEN status = 'OPEN' THEN 'IN_PROGRESS'
              ELSE status
            END,
            updated_at = NOW()
          WHERE id = $1
        `,
        [ticketId, internal],
      );
    });

    if (!internal) {
      await this.notifications.notify(
        ticket.userId!,
        "SUPPORT",
        "Support replied to your ticket",
        `Ticket ${ticket.reference}: ${body.trim().slice(0, 200)}`,
      );
    }

    return this.getTicketForStaff(ticketId);
  }

  private async findOwnedTicket(userId: string, ticketId: string) {
    const result = await this.db.query<TicketRow>(
      `
        SELECT
          ${TICKET_COLUMNS},
          t.description
        FROM support_tickets t
        WHERE t.id = $1 AND t.user_id = $2
        LIMIT 1
      `,
      [ticketId, userId],
    );

    const ticket = result.rows[0];

    if (!ticket) {
      throw new NotFoundException("Ticket not found");
    }

    return ticket;
  }

  private async findTicketForStaff(ticketId: string) {
    const result = await this.db.query<TicketRow>(
      `
        SELECT
          ${TICKET_COLUMNS},
          t.user_id AS "userId",
          t.description,
          u.email AS "customerEmail",
          a.email AS "assigneeEmail"
        FROM support_tickets t
        JOIN users u ON u.id = t.user_id
        LEFT JOIN users a ON a.id = t.assigned_to
        WHERE t.id = $1
        LIMIT 1
      `,
      [ticketId],
    );

    const ticket = result.rows[0];

    if (!ticket) {
      throw new NotFoundException("Ticket not found");
    }

    return ticket;
  }
}

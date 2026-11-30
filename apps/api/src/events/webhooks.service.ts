import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes } from "node:crypto";

import { AuditService } from "../audit/audit.service.js";
import { encryptField } from "../common/crypto/secret-crypto.js";
import { DatabaseService } from "../common/database/database.service.js";
import type {
  CreateWebhookDto,
  DeliveryQueryDto,
  EventQueryDto,
  UpdateWebhookDto,
} from "./dto/events.dto.js";

const MAX_ATTEMPTS = 5;

function pagination(query: {
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

@Injectable()
export class WebhooksService {
  private readonly encryptionSecret: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.encryptionSecret =
      config.get<string>("MFA_ENCRYPTION_KEY") ??
      config.getOrThrow<string>("SESSION_SECRET");

    if (Buffer.byteLength(this.encryptionSecret) < 32) {
      throw new Error(
        "MFA_ENCRYPTION_KEY (or SESSION_SECRET fallback) must contain at least 32 bytes",
      );
    }
  }

  private newSecret(): string {
    return `whsec_${randomBytes(32).toString("base64url")}`;
  }

  async create(actorUserId: string, dto: CreateWebhookDto) {
    const secret = this.newSecret();
    const result = await this.db.query<{ id: string }>(
      `
        INSERT INTO webhook_endpoints (
          label, url, secret_encrypted, event_types, created_by
        )
        VALUES ($1, $2, $3, $4::text[], $5)
        RETURNING id
      `,
      [
        dto.label.trim(),
        dto.url,
        encryptField(secret, this.encryptionSecret),
        dto.eventTypes ?? [],
        actorUserId,
      ],
    );

    await this.audit.record({
      actorUserId,
      action: "WEBHOOK_ENDPOINT_CREATED",
      targetType: "WEBHOOK_ENDPOINT",
      targetId: result.rows[0].id,
      metadata: { label: dto.label, eventTypes: dto.eventTypes ?? [] },
    });

    return {
      endpoint: await this.findOne(result.rows[0].id),
      secret,
      warning: "Store this signing secret now; it is not shown again.",
    };
  }

  async list() {
    const result = await this.db.query(
      `
        SELECT
          e.id,
          e.label,
          e.url,
          e.event_types AS "eventTypes",
          e.status,
          e.created_by AS "createdBy",
          e.created_at AS "createdAt",
          e.updated_at AS "updatedAt",
          e.rotated_at AS "rotatedAt",
          (
            SELECT COUNT(*)::INTEGER FROM webhook_deliveries d
            WHERE d.endpoint_id = e.id AND d.status = 'DELIVERED'
          ) AS "deliveredCount",
          (
            SELECT COUNT(*)::INTEGER FROM webhook_deliveries d
            WHERE d.endpoint_id = e.id AND d.status = 'FAILED'
          ) AS "failedCount",
          (
            SELECT COUNT(*)::INTEGER FROM webhook_deliveries d
            WHERE d.endpoint_id = e.id AND d.status = 'DEAD_LETTER'
          ) AS "deadLetterCount"
        FROM webhook_endpoints e
        ORDER BY e.created_at DESC
      `,
    );

    return { items: result.rows };
  }

  async findOne(id: string) {
    const result = await this.db.query(
      `
        SELECT
          id, label, url, event_types AS "eventTypes", status,
          created_by AS "createdBy", created_at AS "createdAt",
          updated_at AS "updatedAt", rotated_at AS "rotatedAt"
        FROM webhook_endpoints
        WHERE id = $1
      `,
      [id],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Webhook endpoint not found");
    }

    return result.rows[0];
  }

  async update(actorUserId: string, id: string, dto: UpdateWebhookDto) {
    const result = await this.db.query(
      `
        UPDATE webhook_endpoints
        SET
          label = COALESCE($2, label),
          url = COALESCE($3, url),
          event_types = COALESCE($4::text[], event_types),
          status = COALESCE($5, status),
          updated_at = NOW()
        WHERE id = $1
        RETURNING id
      `,
      [
        id,
        dto.label?.trim() ?? null,
        dto.url ?? null,
        dto.eventTypes ?? null,
        dto.status ?? null,
      ],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Webhook endpoint not found");
    }

    await this.audit.record({
      actorUserId,
      action: "WEBHOOK_ENDPOINT_UPDATED",
      targetType: "WEBHOOK_ENDPOINT",
      targetId: id,
      metadata: { fields: Object.keys(dto) },
    });

    return this.findOne(id);
  }

  async rotateSecret(actorUserId: string, id: string) {
    const secret = this.newSecret();
    const result = await this.db.query(
      `
        UPDATE webhook_endpoints
        SET secret_encrypted = $2, rotated_at = NOW(), updated_at = NOW()
        WHERE id = $1
        RETURNING id
      `,
      [id, encryptField(secret, this.encryptionSecret)],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Webhook endpoint not found");
    }

    await this.audit.record({
      actorUserId,
      action: "WEBHOOK_SECRET_ROTATED",
      targetType: "WEBHOOK_ENDPOINT",
      targetId: id,
    });

    return {
      endpoint: await this.findOne(id),
      secret,
      warning: "Store this signing secret now; it is not shown again.",
    };
  }

  async listEvents(query: EventQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`status = $${params.length}`);
    }

    if (query.eventType) {
      params.push(query.eventType);
      filters.push(`event_type = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT id, event_type AS "eventType", event_version AS "eventVersion",
                 aggregate_type AS "aggregateType", aggregate_id AS "aggregateId",
                 payload, status, attempts, available_at AS "availableAt",
                 last_error AS "lastError", published_at AS "publishedAt",
                 replay_count AS "replayCount", created_at AS "createdAt"
          FROM event_outbox
          ${where}
          ORDER BY created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM event_outbox ${where}`,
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

  async listDeliveries(query: DeliveryQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`d.status = $${params.length}`);
    }

    if (query.endpointId) {
      params.push(query.endpointId);
      filters.push(`d.endpoint_id = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            d.id, d.endpoint_id AS "endpointId", e.label AS "endpointLabel",
            d.outbox_event_id AS "outboxEventId",
            o.event_type AS "eventType", o.event_version AS "eventVersion",
            d.status, d.attempts, d.response_status AS "responseStatus",
            d.last_error AS "lastError", d.next_attempt_at AS "nextAttemptAt",
            d.delivered_at AS "deliveredAt", d.replay_count AS "replayCount",
            d.created_at AS "createdAt", d.updated_at AS "updatedAt"
          FROM webhook_deliveries d
          JOIN webhook_endpoints e ON e.id = d.endpoint_id
          JOIN event_outbox o ON o.id = d.outbox_event_id
          ${where}
          ORDER BY d.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM webhook_deliveries d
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

  async deliverySummary() {
    const result = await this.db.query(
      `
        SELECT
          COUNT(*) FILTER (WHERE status = 'DELIVERED')::INTEGER AS delivered,
          COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS failed,
          COUNT(*) FILTER (WHERE status = 'DEAD_LETTER')::INTEGER AS "deadLetter",
          COUNT(*) FILTER (WHERE status IN ('PENDING', 'DELIVERING'))::INTEGER AS pending,
          COUNT(*) FILTER (
            WHERE created_at >= NOW() - INTERVAL '24 hours'
          )::INTEGER AS "last24Hours",
          COUNT(*) FILTER (
            WHERE delivered_at >= NOW() - INTERVAL '24 hours'
          )::INTEGER AS "deliveredLast24Hours",
          MAX(attempts)::INTEGER AS "maxAttempts"
        FROM webhook_deliveries
      `,
    );

    return result.rows[0];
  }

  async replayDelivery(actorUserId: string, deliveryId: string) {
    const result = await this.db.query<{ outboxEventId: string }>(
      `
        UPDATE webhook_deliveries
        SET status = 'PENDING', next_attempt_at = NOW(),
            replay_count = replay_count + 1, last_error = NULL,
            updated_at = NOW()
        WHERE id = $1 AND status IN ('FAILED', 'DEAD_LETTER')
        RETURNING outbox_event_id AS "outboxEventId"
      `,
      [deliveryId],
    );

    if (!result.rows[0]) {
      throw new BadRequestException(
        "Only failed or dead-letter deliveries can be replayed",
      );
    }

    await this.audit.record({
      actorUserId,
      action: "WEBHOOK_DELIVERY_REPLAYED",
      targetType: "WEBHOOK_DELIVERY",
      targetId: deliveryId,
      metadata: { outboxEventId: result.rows[0].outboxEventId },
    });

    return { replayed: true, deliveryId };
  }

  async replayEvent(actorUserId: string, eventId: string) {
    const result = await this.db.query(
      `
        UPDATE event_outbox
        SET status = 'PENDING', attempts = 0, available_at = NOW(),
            last_error = NULL, replay_count = replay_count + 1
        WHERE id = $1 AND status IN ('PUBLISHED', 'FAILED', 'DEAD_LETTER')
        RETURNING id
      `,
      [eventId],
    );

    if (!result.rows[0]) {
      throw new BadRequestException(
        "Only published, failed or dead-letter events can be replayed",
      );
    }

    await this.db.query(
      `
        UPDATE webhook_deliveries
        SET status = 'PENDING', next_attempt_at = NOW(), replay_count = replay_count + 1,
            last_error = NULL, updated_at = NOW()
        WHERE outbox_event_id = $1 AND status IN ('FAILED', 'DEAD_LETTER')
      `,
      [eventId],
    );

    await this.audit.record({
      actorUserId,
      action: "OUTBOX_EVENT_REPLAYED",
      targetType: "OUTBOX_EVENT",
      targetId: eventId,
    });

    return { replayed: true, eventId };
  }

  async replayDeadLetters(actorUserId: string) {
    const result = await this.db.query(
      `
        UPDATE webhook_deliveries
        SET status = 'PENDING', next_attempt_at = NOW(),
            replay_count = replay_count + 1, last_error = NULL,
            updated_at = NOW()
        WHERE status = 'DEAD_LETTER'
        RETURNING id
      `,
    );

    await this.audit.record({
      actorUserId,
      action: "WEBHOOK_DEAD_LETTERS_REPLAYED",
      metadata: { count: result.rowCount ?? 0 },
    });

    return { replayed: result.rowCount ?? 0 };
  }

  async maxAttempts(): Promise<number> {
    return MAX_ATTEMPTS;
  }
}

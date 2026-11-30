import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

import { DatabaseService } from "../common/database/database.service.js";

export const EVENT_TYPES = {
  TRANSFER_COMPLETED: "transaction.transfer.completed",
  DEPOSIT_COMPLETED: "transaction.deposit.completed",
  WITHDRAWAL_COMPLETED: "transaction.withdrawal.completed",
  REVERSAL_COMPLETED: "transaction.reversal.completed",
  REFUND_REQUESTED: "refund.requested",
  REFUND_APPROVED: "refund.approved",
  REFUND_REJECTED: "refund.rejected",
  REFUND_PROCESSED: "refund.processed",
  REFUND_EXPIRED: "refund.expired",
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export interface EnqueueEventInput {
  eventType: EventType;
  aggregateType: "TRANSACTION" | "REFUND";
  aggregateId: string;
  payload: Record<string, unknown>;
  eventVersion?: number;
}

@Injectable()
export class OutboxService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Must be called with the same client that owns the financial transaction.
   * The outbox row therefore commits or rolls back with the movement.
   */
  async enqueue(
    client: PoolClient,
    input: EnqueueEventInput,
  ): Promise<string> {
    const eventId = randomUUID();

    await client.query(
      `
        INSERT INTO event_outbox (
          id, event_type, event_version, aggregate_type, aggregate_id, payload
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `,
      [
        eventId,
        input.eventType,
        input.eventVersion ?? 1,
        input.aggregateType,
        input.aggregateId,
        JSON.stringify(input.payload),
      ],
    );

    return eventId;
  }

  async summary() {
    const result = await this.db.query(
      `
        SELECT
          (SELECT COUNT(*)::INTEGER FROM event_outbox WHERE status = 'PENDING')
            AS "pendingEvents",
          (SELECT COUNT(*)::INTEGER FROM event_outbox WHERE status = 'PUBLISHING')
            AS "publishingEvents",
          (SELECT COUNT(*)::INTEGER FROM event_outbox WHERE status = 'PUBLISHED')
            AS "publishedEvents",
          (SELECT COUNT(*)::INTEGER FROM event_outbox WHERE status = 'FAILED')
            AS "failedEvents",
          (SELECT COUNT(*)::INTEGER FROM event_outbox WHERE status = 'DEAD_LETTER')
            AS "deadLetterEvents",
          (SELECT COUNT(*)::INTEGER FROM webhook_deliveries WHERE status = 'PENDING')
            AS "pendingDeliveries",
          (SELECT COUNT(*)::INTEGER FROM webhook_deliveries WHERE status = 'FAILED')
            AS "failedDeliveries",
          (SELECT COUNT(*)::INTEGER FROM webhook_deliveries WHERE status = 'DELIVERED')
            AS "deliveredDeliveries",
          (SELECT COUNT(*)::INTEGER FROM webhook_deliveries WHERE status = 'DEAD_LETTER')
            AS "deadLetterDeliveries",
          (SELECT COUNT(*)::INTEGER FROM webhook_endpoints WHERE status = 'ACTIVE')
            AS "activeEndpoints",
          (
            SELECT CEIL(EXTRACT(EPOCH FROM (NOW() - MIN(created_at))))::INTEGER
            FROM event_outbox
            WHERE status IN ('PENDING', 'FAILED')
          ) AS "oldestPendingAgeSeconds"
      `,
    );

    return result.rows[0];
  }
}

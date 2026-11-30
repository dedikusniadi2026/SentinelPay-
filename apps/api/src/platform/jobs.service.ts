import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import type { DeliveryQueryDto, EventQueryDto } from "../events/dto/events.dto.js";
import { OutboxService } from "../events/outbox.service.js";
import { WebhooksService } from "../events/webhooks.service.js";

@Injectable()
export class JobsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly outbox: OutboxService,
    private readonly webhooks: WebhooksService,
  ) {}

  private async lastActivity() {
    const result = await this.db.query<{
      lastEventAt: Date | null;
      lastDeliveryAt: Date | null;
    }>(
      `
        SELECT
          (SELECT MAX(created_at) FROM event_outbox) AS "lastEventAt",
          (SELECT MAX(updated_at) FROM webhook_deliveries) AS "lastDeliveryAt"
      `,
    );

    return result.rows[0] ?? { lastEventAt: null, lastDeliveryAt: null };
  }

  async overview() {
    const [summary, deliveries, activity] = await Promise.all([
      this.outbox.summary(),
      this.webhooks.deliverySummary(),
      this.lastActivity(),
    ]);

    const retryable =
      Number(summary?.deadLetterEvents ?? 0) + Number(deliveries?.deadLetter ?? 0);

    return {
      generatedAt: new Date().toISOString(),
      status:
        retryable > 0 || Number(summary?.oldestPendingAgeSeconds ?? 0) > 300
          ? "attention"
          : "ok",
      outbox: summary,
      deliveries,
      retryable,
      activity,
      runner: {
        visible: false,
        note: "The outbox worker is a standalone script (apps/api/scripts/outbox-worker.mjs). Retries below are queued for that worker; the API does not start or supervise it.",
      },
    };
  }

  async queues() {
    const [summary, deliveries] = await Promise.all([
      this.outbox.summary(),
      this.webhooks.deliverySummary(),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      queues: [
        {
          name: "event_outbox",
          label: "Transactional outbox",
          description:
            "Domain events written inside the same transaction as the financial movement.",
          pending: summary.pendingEvents,
          active: summary.publishingEvents,
          completed: summary.publishedEvents,
          failed: summary.failedEvents ?? 0,
          deadLetter: summary.deadLetterEvents,
          retryable: summary.deadLetterEvents,
          oldestPendingAgeSeconds: summary.oldestPendingAgeSeconds,
          retryScope: "event",
        },
        {
          name: "webhook_deliveries",
          label: "Webhook deliveries",
          description: "Signed HTTP deliveries produced from outbox events.",
          pending: deliveries.pending,
          active: 0,
          completed: deliveries.delivered,
          failed: deliveries.failed,
          deadLetter: deliveries.deadLetter,
          retryable: deliveries.failed + deliveries.deadLetter,
          oldestPendingAgeSeconds: null,
          retryScope: "delivery",
        },
      ],
    };
  }

  async listOutbox(query: EventQueryDto) {
    const result = await this.webhooks.listEvents(query);

    return {
      ...result,
      items: result.items.map((row: Record<string, unknown>) => ({
        ...row,
        retryable:
          row.status === "FAILED" || row.status === "DEAD_LETTER",
        retryScope: "event",
      })),
    };
  }

  async listDeliveries(query: DeliveryQueryDto) {
    const result = await this.webhooks.listDeliveries(query);

    return {
      ...result,
      items: result.items.map((row: Record<string, unknown>) => ({
        ...row,
        retryable:
          row.status === "FAILED" || row.status === "DEAD_LETTER",
        retryScope: "delivery",
      })),
    };
  }

  retryOutbox(actorId: string, id: string) {
    return this.webhooks.replayEvent(actorId, id);
  }

  retryDelivery(actorId: string, id: string) {
    return this.webhooks.replayDelivery(actorId, id);
  }
}

import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AdminEventsController } from "./admin-events.controller.js";
import { AdminWebhooksController } from "./admin-webhooks.controller.js";
import { OutboxService } from "./outbox.service.js";
import { WebhooksService } from "./webhooks.service.js";

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [AdminEventsController, AdminWebhooksController],
  providers: [OutboxService, WebhooksService],
  exports: [OutboxService, WebhooksService],
})
export class EventsModule {}

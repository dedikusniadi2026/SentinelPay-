import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { DeliveryQueryDto, EventQueryDto } from "./dto/events.dto.js";
import { OutboxService } from "./outbox.service.js";
import { WebhooksService } from "./webhooks.service.js";

@ApiTags("Admin events")
@ApiCookieAuth("session-cookie")
@Controller("admin/events")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminEventsController {
  constructor(
    private readonly outbox: OutboxService,
    private readonly webhooks: WebhooksService,
  ) {}

  @Get("summary")
  @RequirePermissions("events:read")
  @ApiOperation({ summary: "Outbox and webhook delivery counters" })
  async summary() {
    return {
      outbox: await this.outbox.summary(),
      deliveries: await this.webhooks.deliverySummary(),
      maxAttempts: await this.webhooks.maxAttempts(),
    };
  }

  @Get("outbox")
  @RequirePermissions("events:read")
  @ApiOperation({ summary: "List transactional outbox events" })
  events(@Query() query: EventQueryDto) {
    return this.webhooks.listEvents(query);
  }

  @Post("outbox/:id/replay")
  @RequirePermissions("events:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Replay an outbox event and its failed deliveries" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  replayEvent(
    @Param("id", new ParseUUIDPipe()) eventId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.webhooks.replayEvent(actor.id, eventId);
  }

  @Get("deliveries")
  @RequirePermissions("events:read")
  @ApiOperation({ summary: "List webhook delivery attempts" })
  deliveries(@Query() query: DeliveryQueryDto) {
    return this.webhooks.listDeliveries(query);
  }

  @Post("deliveries/:id/replay")
  @RequirePermissions("events:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Replay one failed webhook delivery" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  replayDelivery(
    @Param("id", new ParseUUIDPipe()) deliveryId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.webhooks.replayDelivery(actor.id, deliveryId);
  }

  @Post("deliveries/replay-dead-letters")
  @RequirePermissions("events:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Replay all dead-letter webhook deliveries" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  replayDeadLetters(@CurrentUser() actor: AuthenticatedUser) {
    return this.webhooks.replayDeadLetters(actor.id);
  }
}

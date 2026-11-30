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
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { DeliveryQueryDto, EventQueryDto } from "../events/dto/events.dto.js";
import { JobsService } from "./jobs.service.js";

@ApiTags("Admin Jobs")
@ApiCookieAuth("session-cookie")
@Controller("admin/jobs")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get("overview")
  @RequirePermissions("jobs:read")
  @ApiOperation({ summary: "Queue health, retryable backlog and worker note" })
  overview() {
    return this.jobs.overview();
  }

  @Get("queues")
  @RequirePermissions("jobs:read")
  @ApiOperation({ summary: "Queue definitions backed by real tables" })
  queues() {
    return this.jobs.queues();
  }

  @Get("outbox")
  @RequirePermissions("jobs:read")
  @ApiOperation({ summary: "Paginated transactional outbox jobs" })
  outbox(@Query() query: EventQueryDto) {
    return this.jobs.listOutbox(query);
  }

  @Get("deliveries")
  @RequirePermissions("jobs:read")
  @ApiOperation({ summary: "Paginated webhook delivery jobs" })
  deliveries(@Query() query: DeliveryQueryDto) {
    return this.jobs.listDeliveries(query);
  }

  @Post("outbox/:id/retry")
  @RequirePermissions("jobs:retry")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Queue an outbox job for retry" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  retryOutbox(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.jobs.retryOutbox(actor.id, id);
  }

  @Post("deliveries/:id/retry")
  @RequirePermissions("jobs:retry")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Queue a webhook delivery for retry" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  retryDelivery(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.jobs.retryDelivery(actor.id, id);
  }
}

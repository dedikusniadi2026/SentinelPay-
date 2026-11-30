import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { CreateWebhookDto, UpdateWebhookDto } from "./dto/events.dto.js";
import { WebhooksService } from "./webhooks.service.js";

@ApiTags("Admin webhooks")
@ApiCookieAuth("session-cookie")
@Controller("admin/webhooks")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminWebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get()
  @RequirePermissions("webhooks:read")
  @ApiOperation({ summary: "List registered webhook endpoints" })
  list() {
    return this.webhooks.list();
  }

  @Post()
  @RequirePermissions("webhooks:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Register a webhook endpoint" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @Body() dto: CreateWebhookDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.webhooks.create(actor.id, dto);
  }

  @Patch(":id")
  @RequirePermissions("webhooks:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a webhook endpoint or disable it" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateWebhookDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.webhooks.update(actor.id, id, dto);
  }

  @Post(":id/rotate-secret")
  @RequirePermissions("webhooks:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Rotate a webhook signing secret" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  rotateSecret(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.webhooks.rotateSecret(actor.id, id);
  }
}

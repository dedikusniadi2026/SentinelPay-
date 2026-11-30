import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  CreateProviderDto,
  ProviderEventQueryDto,
  UpdateProviderDto,
} from "./dto/integrations.dto.js";
import { ProvidersService } from "./providers.service.js";

@ApiTags("Admin Integrations")
@ApiCookieAuth("session-cookie")
@Controller("admin/integrations")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class IntegrationsController {
  constructor(private readonly providers: ProvidersService) {}

  @Get("providers")
  @RequirePermissions("integrations:read")
  @ApiOperation({ summary: "Payment provider registry with honest status labels" })
  list() {
    return this.providers.list();
  }

  @Get("providers/:id")
  @RequirePermissions("integrations:read")
  @ApiOperation({ summary: "Provider detail" })
  detail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.providers.findOne(id);
  }

  @Get("providers/:id/events")
  @RequirePermissions("integrations:read")
  @ApiOperation({ summary: "Provider webhook events" })
  providerEvents(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: ProviderEventQueryDto,
  ) {
    return this.providers.providerEvents(id, query);
  }

  @Get("webhook-events")
  @RequirePermissions("integrations:read")
  @ApiOperation({ summary: "All provider webhook events" })
  events(@Query() query: ProviderEventQueryDto) {
    return this.providers.listWebhookEvents(query);
  }

  @Post("providers")
  @RequirePermissions("integrations:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Register a provider definition" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @Body() dto: CreateProviderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.providers.create(actor, dto);
  }

  @Patch("providers/:id")
  @RequirePermissions("integrations:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a provider definition" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProviderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.providers.update(actor, id, dto);
  }
}

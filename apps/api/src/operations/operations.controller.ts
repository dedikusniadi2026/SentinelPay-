import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { clientIp, clientUserAgent } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { metrics } from "../common/observability/metrics.js";
import {
  ConfigurationHistoryQueryDto,
  FailedAttemptQueryDto,
  UpdateSettingDto,
} from "./dto/settings.dto.js";
import { OperationsService } from "./operations.service.js";
import { SettingsService } from "./settings.service.js";

interface AdminRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin Operations")
@ApiCookieAuth("session-cookie")
@Controller("admin")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class OperationsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly operations: OperationsService,
  ) {}

  @Get("settings")
  @RequirePermissions("settings:read")
  @ApiOperation({ summary: "List platform settings with descriptions" })
  @ApiOkResponse({ description: "Settings catalogue" })
  listSettings() {
    return this.settings.list();
  }

  @Patch("settings/:key")
  @RequirePermissions("settings:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update an allow-listed platform setting" })
  @ApiOkResponse({ description: "Updated setting" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  updateSetting(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("key") key: string,
    @Body() dto: UpdateSettingDto,
    @Req() request: AdminRequest,
  ) {
    return this.settings.update(
      actor,
      key,
      dto.value,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("configuration/catalog")
  @RequirePermissions("settings:read")
  @ApiOperation({ summary: "Allow-listed configuration catalog by category" })
  configurationCatalog() {
    return this.settings.list();
  }

  @Get("configuration/history")
  @RequirePermissions("settings:read")
  @ApiOperation({ summary: "Configuration change history" })
  configurationHistory(@Query() query: ConfigurationHistoryQueryDto) {
    return this.settings.history(query);
  }

  @Patch("configuration/:key")
  @RequirePermissions("settings:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update an allow-listed configuration value" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  updateConfiguration(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("key") key: string,
    @Body() dto: UpdateSettingDto,
    @Req() request: AdminRequest,
  ) {
    return this.settings.update(
      actor,
      key,
      dto.value,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("operations/failed-attempts")
  @RequirePermissions("transactions:read")
  @ApiOperation({
    summary: "Recent failed money-movement attempts",
  })
  @ApiOkResponse({ description: "Paginated failed attempts" })
  listFailedAttempts(@Query() query: FailedAttemptQueryDto) {
    return this.operations.listFailedAttempts(query);
  }

  @Get("operations/metrics")
  @RequirePermissions("system:read")
  @ApiOperation({ summary: "In-process HTTP and memory metrics" })
  @ApiOkResponse({ description: "Aggregate metrics snapshot" })
  getMetrics() {
    return metrics.snapshot();
  }

  @Get("operations/jobs")
  @RequirePermissions("system:read")
  @ApiOperation({
    summary: "Background job runner status and database pool usage",
  })
  @ApiOkResponse({ description: "Runtime operations status" })
  getJobStatus() {
    return this.operations.runtimeStatus();
  }
}

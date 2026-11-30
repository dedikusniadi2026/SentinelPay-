import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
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
import {
  PrivacyDecisionDto,
  PrivacyRequestQueryDto,
  RetentionRunDto,
} from "./dto/privacy.dto.js";
import { PrivacyService } from "./privacy.service.js";

interface StaffRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin privacy")
@ApiCookieAuth("session-cookie")
@Controller("admin/privacy")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminPrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get("summary")
  @RequirePermissions("privacy:read")
  @ApiOperation({ summary: "Privacy request and data access counters" })
  summary() {
    return this.privacy.summary();
  }

  @Get("requests")
  @RequirePermissions("privacy:read")
  @ApiOperation({ summary: "List data subject requests" })
  requests(@Query() query: PrivacyRequestQueryDto) {
    return this.privacy.listAll(query);
  }

  @Post("requests/:id/decision")
  @RequirePermissions("privacy:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Process or reject an erasure request" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  decide(
    @Param("id", new ParseUUIDPipe()) requestId: string,
    @Body() dto: PrivacyDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    return this.privacy.decideErasure(
      actor.id,
      actor.role,
      requestId,
      dto.action,
      dto.note.trim(),
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("retention-policies")
  @RequirePermissions("privacy:read")
  @ApiOperation({ summary: "List data retention policies" })
  retentionPolicies() {
    return this.privacy.retentionPolicies();
  }

  @Post("retention/run")
  @RequirePermissions("privacy:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Dry-run or execute retention policies" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  runRetention(
    @Body() dto: RetentionRunDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.privacy.runRetention(actor.id, dto.execute, dto.categories);
  }

  @Get("access-logs")
  @RequirePermissions("privacy:read")
  @ApiOperation({ summary: "Sensitive data access evidence" })
  accessLogs(@Query() query: PrivacyRequestQueryDto) {
    return this.privacy.accessLogs(query);
  }
}

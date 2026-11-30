import {
  Controller,
  Get,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { AuditService } from "../audit/audit.service.js";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { clientIp, clientUserAgent } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { BiService } from "./bi.service.js";
import { BiExportQueryDto, BiRangeQueryDto } from "./dto/bi.dto.js";

interface StaffRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Business intelligence")
@ApiCookieAuth("session-cookie")
@Controller("admin/bi")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminBiController {
  constructor(
    private readonly bi: BiService,
    private readonly audit: AuditService,
  ) {}

  @Get("overview")
  @RequirePermissions("bi:read")
  @ApiOperation({
    summary: "Operational and ledger-derived KPIs for a date range",
  })
  @ApiOkResponse({ description: "BI overview payload" })
  overview(@Query() query: BiRangeQueryDto) {
    return this.bi.overview(query.from, query.to);
  }

  @Get("export")
  @RequirePermissions("bi:read", "reports:export")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Export a BI dataset as CSV" })
  async exportDataset(
    @Query() query: BiExportQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const dataset = query.dataset ?? "transactions";
    const { fileName, csv } = await this.bi.exportReport(
      dataset,
      query.from,
      query.to,
    );

    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "BI_DATASET_EXPORTED",
      targetType: "BI_DATASET",
      targetId: dataset,
      metadata: {
        dataset,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return csv;
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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

import { AuditService } from "../audit/audit.service.js";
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
  AdminTicketListQueryDto,
  AdminTicketUpdateDto,
  StaffTicketMessageDto,
} from "./dto/support.dto.js";
import { SupportService } from "./support.service.js";

interface StaffRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin support")
@ApiCookieAuth("session-cookie")
@Controller("admin/support")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminSupportController {
  constructor(
    private readonly support: SupportService,
    private readonly audit: AuditService,
  ) {}

  @Get("summary")
  @RequirePermissions("support:read")
  @ApiOperation({ summary: "Support queue counters" })
  summary() {
    return this.support.summary();
  }

  @Get("agents")
  @RequirePermissions("support:read")
  @ApiOperation({ summary: "Active staff available for ticket assignment" })
  listAgents() {
    return this.support.listAgents();
  }

  @Get("tickets")
  @RequirePermissions("support:read")
  @ApiOperation({ summary: "Support ticket queue" })
  listTickets(@Query() query: AdminTicketListQueryDto) {
    return this.support.listAllTickets(query);
  }

  @Get("tickets/:id")
  @RequirePermissions("support:read")
  @ApiOperation({ summary: "Support ticket detail with internal messages" })
  getTicket(@Param("id", new ParseUUIDPipe()) ticketId: string) {
    return this.support.getTicketForStaff(ticketId);
  }

  @Patch("tickets/:id")
  @RequirePermissions("support:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Assign, prioritise or change ticket status" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async updateTicket(
    @Param("id", new ParseUUIDPipe()) ticketId: string,
    @Body() dto: AdminTicketUpdateDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const updated = await this.support.updateTicket(ticketId, dto);

    await this.audit.record({
      actorUserId: actor.id,
      action: "SUPPORT_TICKET_UPDATED",
      targetType: "SUPPORT_TICKET",
      targetId: ticketId,
      metadata: {
        status: dto.status ?? null,
        priority: dto.priority ?? null,
        assignedTo: dto.assignedTo ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return updated;
  }

  @Post("tickets/:id/messages")
  @RequirePermissions("support:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Reply to a customer or add an internal note" })
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async addMessage(
    @Param("id", new ParseUUIDPipe()) ticketId: string,
    @Body() dto: StaffTicketMessageDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const updated = await this.support.addStaffMessage(
      ticketId,
      actor.id,
      dto.body,
      dto.internal ?? false,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "SUPPORT_TICKET_REPLIED",
      targetType: "SUPPORT_TICKET",
      targetId: ticketId,
      metadata: { internal: dto.internal ?? false },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return updated;
  }
}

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
  CreateRefundDelegationDto,
  CreateRefundDto,
  RefundDecisionDto,
  RefundListQueryDto,
} from "./dto/refund.dto.js";
import { RefundsService } from "./refunds.service.js";

interface StaffRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin refunds")
@ApiCookieAuth("session-cookie")
@Controller("admin/refunds")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminRefundsController {
  constructor(
    private readonly refunds: RefundsService,
    private readonly audit: AuditService,
  ) {}

  @Get("summary")
  @RequirePermissions("refunds:read")
  @ApiOperation({ summary: "Refund queue counters" })
  summary() {
    return this.refunds.summary();
  }

  @Get()
  @RequirePermissions("refunds:read")
  @ApiOperation({ summary: "List refund requests" })
  list(@Query() query: RefundListQueryDto) {
    return this.refunds.listAll(query);
  }

  @Get("delegations")
  @RequirePermissions("refunds:read")
  @ApiOperation({ summary: "List refund approval delegations" })
  listDelegations() {
    return this.refunds.listDelegations();
  }

  @Post("delegations")
  @RequirePermissions("refunds:approve")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Delegate refund approval authority" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async createDelegation(
    @Body() dto: CreateRefundDelegationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const delegation = await this.refunds.createDelegation(actor.id, dto);

    await this.audit.record({
      actorUserId: actor.id,
      action: "REFUND_DELEGATION_CREATED",
      targetType: "REFUND_DELEGATION",
      targetId: delegation.id,
      metadata: {
        delegateId: dto.delegateId,
        endsAt: dto.endsAt,
        reason: dto.reason,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return delegation;
  }

  @Post("delegations/:id/revoke")
  @RequirePermissions("refunds:approve")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Revoke a refund approval delegation" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async revokeDelegation(
    @Param("id", new ParseUUIDPipe()) delegationId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const result = await this.refunds.revokeDelegation(
      actor.id,
      actor.role,
      delegationId,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "REFUND_DELEGATION_REVOKED",
      targetType: "REFUND_DELEGATION",
      targetId: delegationId,
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return result;
  }

  @Get(":id/workflow")
  @RequirePermissions("refunds:read")
  @ApiOperation({ summary: "Refund approval history and remaining approvals" })
  workflow(@Param("id", new ParseUUIDPipe()) refundId: string) {
    return this.refunds.workflow(refundId);
  }

  @Get(":id")
  @RequirePermissions("refunds:read")
  @ApiOperation({ summary: "Refund request detail" })
  findOne(@Param("id", new ParseUUIDPipe()) refundId: string) {
    return this.refunds.getForStaff(refundId);
  }

  @Post()
  @RequirePermissions("refunds:request")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Request a refund for a completed transaction" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async create(
    @Body() dto: CreateRefundDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const refund = await this.refunds.requestRefund(actor.id, dto);

    await this.audit.record({
      actorUserId: actor.id,
      action: "REFUND_REQUESTED",
      targetType: "REFUND_REQUEST",
      targetId: refund.id,
      metadata: {
        reference: refund.reference,
        transactionId: refund.transactionId,
        amount: refund.amount,
        currency: refund.currency,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return refund;
  }

  @Patch(":id/decision")
  @RequirePermissions("refunds:approve")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Approve or reject a refund request" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async decide(
    @Param("id", new ParseUUIDPipe()) refundId: string,
    @Body() dto: RefundDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const refund = await this.refunds.decide(actor.id, refundId, dto);

    await this.audit.record({
      actorUserId: actor.id,
      action:
        dto.decision === "APPROVED"
          ? "REFUND_APPROVED"
          : "REFUND_REJECTED",
      targetType: "REFUND_REQUEST",
      targetId: refund.id,
      metadata: { reference: refund.reference, note: dto.note ?? null },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return refund;
  }

  @Patch(":id/process")
  @RequirePermissions("refunds:process")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Process an approved refund through the ledger" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async process(
    @Param("id", new ParseUUIDPipe()) refundId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: StaffRequest,
  ) {
    const refund = await this.refunds.process(actor.id, refundId);

    await this.audit.record({
      actorUserId: actor.id,
      action: "REFUND_PROCESSED",
      targetType: "REFUND_REQUEST",
      targetId: refund.id,
      metadata: {
        reference: refund.reference,
        resultingTransactionId: refund.resultingTransactionId,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return refund;
  }
}

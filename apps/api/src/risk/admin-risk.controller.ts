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
  Res,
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
import type { Request, Response } from "express";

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
  AddCaseNoteDto,
  ComplianceExportQueryDto,
  CreateCaseDto,
  EscalateCaseDto,
  FreezeAccountDto,
  ReviewAlertDto,
  ReviewKycDto,
  RiskAssessmentQueryDto,
  RiskListQueryDto,
  UpdateCaseDto,
} from "./dto/risk.dto.js";
import { RiskService } from "./risk.service.js";

interface AdminRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin Compliance")
@ApiCookieAuth("session-cookie")
@Controller("admin/compliance")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminRiskController {
  constructor(
    private readonly risk: RiskService,
    private readonly audit: AuditService,
  ) {}

  @Get("summary")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "Compliance workload summary" })
  getSummary() {
    return this.risk.summary();
  }

  @Get("kyc")
  @RequirePermissions("kyc:read")
  @ApiOperation({ summary: "List KYC submissions" })
  listKyc(@Query() query: RiskListQueryDto) {
    return this.risk.listKyc(query);
  }

  @Patch("kyc/:userId/review")
  @RequirePermissions("kyc:review")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Approve or reject a KYC submission" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  reviewKyc(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: ReviewKycDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.reviewKyc(
      actor,
      userId,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("alerts")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "List AML alerts" })
  listAlerts(@Query() query: RiskListQueryDto) {
    return this.risk.listAlerts(query);
  }

  @Patch("alerts/:id")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Assign or resolve an AML alert" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  reviewAlert(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) alertId: string,
    @Body() dto: ReviewAlertDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.reviewAlert(
      actor,
      alertId,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("assessments")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "List explainable transaction risk assessments" })
  listAssessments(@Query() query: RiskAssessmentQueryDto) {
    return this.risk.listAssessments(query);
  }

  @Get("assessments/:transactionId")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "Risk assessment detail with rule findings" })
  getAssessment(
    @Param("transactionId", new ParseUUIDPipe()) transactionId: string,
  ) {
    return this.risk.getAssessment(transactionId);
  }

  @Get("cases")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "List compliance cases" })
  listCases(@Query() query: RiskListQueryDto) {
    return this.risk.listCases(query);
  }

  @Post("cases")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Open a compliance case" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  createCase(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCaseDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.createCase(
      actor,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("cases/:id")
  @RequirePermissions("compliance:read")
  @ApiOperation({ summary: "Compliance case detail with notes" })
  getCase(@Param("id", new ParseUUIDPipe()) caseId: string) {
    return this.risk.getCase(caseId);
  }

  @Patch("cases/:id")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update case status, priority or assignee" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  updateCase(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) caseId: string,
    @Body() dto: UpdateCaseDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.updateCase(
      actor,
      caseId,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Post("cases/:id/escalate")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Escalate a case with a reason and SLA" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  escalateCase(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) caseId: string,
    @Body() dto: EscalateCaseDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.escalateCase(
      actor,
      caseId,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Post("cases/:id/notes")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Append an investigation note" })
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  addNote(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) caseId: string,
    @Body() dto: AddCaseNoteDto,
  ) {
    return this.risk.addCaseNote(actor, caseId, dto);
  }

  @Post("users/:userId/freeze")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Freeze a customer account and wallets" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  freeze(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: FreezeAccountDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.freezeAccount(
      actor,
      userId,
      dto.reason,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Post("users/:userId/unfreeze")
  @RequirePermissions("compliance:manage")
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Restore a frozen customer account" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(CsrfGuard)
  unfreeze(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() dto: FreezeAccountDto,
    @Req() request: AdminRequest,
  ) {
    return this.risk.unfreezeAccount(
      actor,
      userId,
      dto.reason,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("export")
  @RequirePermissions("compliance:read")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Export KYC or AML data as CSV" })
  @ApiOkResponse({ description: "CSV attachment" })
  async export(
    @Query() query: ComplianceExportQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { fileName, csv } = await this.risk.exportCompliance(query);

    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "COMPLIANCE_EXPORTED",
      targetType: "COMPLIANCE",
      targetId: query.type,
      metadata: { type: query.type },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return csv;
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { AuditService } from "../audit/audit.service.js";
import { clientIp, clientUserAgent } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { SecurityService } from "../security/security.service.js";
import { TransactionsService } from "../transactions/transactions.service.js";
import {
  AdminTransactionQueryDto,
  ReviewTransactionDto,
} from "../transactions/dto/transaction-query.dto.js";
import { AdminReportsService } from "./admin-reports.service.js";
import { AdminService } from "./admin.service.js";
import {
  ReportExportQueryDto,
  ReportRangeQueryDto,
} from "./dto/reports.dto.js";
import {
  AdminUserQueryDto,
  AdminWalletQueryDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
  UpdateWalletStatusDto,
} from "./dto/admin.dto.js";

interface AdminRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Admin")
@ApiCookieAuth("session-cookie")
@Controller("admin")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly audit: AuditService,
    private readonly security: SecurityService,
    private readonly transactions: TransactionsService,
    private readonly reports: AdminReportsService,
  ) {}

  @Get("dashboard")
  @ApiOperation({ summary: "Admin landing payload" })
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: "Admin access granted",
      user: { id: user.id, email: user.email, role: user.role },
    };
  }

  @Get("stats")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Platform statistics" })
  @ApiOkResponse({ description: "Platform metrics" })
  getStats() {
    return this.adminService.getStats();
  }

  @Get("roles")
  @RequirePermissions("roles:read")
  @ApiOperation({ summary: "Role and permission catalog with member counts" })
  getRoles() {
    return this.adminService.getRoleCatalog();
  }

  @Get("fraud/summary")
  @RequirePermissions("fraud:read")
  @ApiOperation({ summary: "Fraud and risk monitoring summary" })
  getFraudSummary() {
    return this.adminService.getFraudSummary();
  }

  @Get("users")
  @RequirePermissions("customers:read")
  @ApiOperation({ summary: "List users (latest 100)" })
  getUsers() {
    return this.adminService.findUsers();
  }

  @Get("users/page")
  @RequirePermissions("customers:read")
  @ApiOperation({ summary: "Paginated user directory" })
  getUsersPage(@Query() query: AdminUserQueryDto) {
    return this.adminService.findUsersPage(query);
  }

  @Get("users/:id")
  @RequirePermissions("customers:read")
  @ApiOperation({ summary: "User detail with wallets and activity" })
  getUser(
    @Param("id", new ParseUUIDPipe()) userId: string,
  ) {
    return this.adminService.findUserDetail(userId);
  }

  @Patch("users/:id/status")
  @RequirePermissions("customers:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Suspend, close or reactivate an account" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async updateUserStatus(
    @Param("id", new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
  ) {
    const updated = await this.adminService.updateUserStatus(
      actor,
      userId,
      dto.status,
      dto.reason,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "USER_STATUS_CHANGED",
      targetType: "USER",
      targetId: userId,
      metadata: {
        status: dto.status,
        reason: dto.reason ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return updated;
  }

  @Patch("users/:id/role")
  @RequirePermissions("roles:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Change a user role (super admin only)" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async updateUserRole(
    @Param("id", new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
  ) {
    const updated = await this.adminService.updateUserRole(
      actor,
      userId,
      dto.role,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "USER_ROLE_CHANGED",
      targetType: "USER",
      targetId: userId,
      metadata: { role: dto.role },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    await this.security.recordEvent({
      userId,
      eventType: "ROLE_CHANGED",
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
      metadata: { role: dto.role, actorId: actor.id },
    });

    return updated;
  }

  @Get("wallets")
  @RequirePermissions("wallets:read")
  @ApiOperation({ summary: "Paginated wallet monitor" })
  getWallets(@Query() query: AdminWalletQueryDto) {
    return this.adminService.findWalletsPage(query);
  }

  @Patch("wallets/:id/status")
  @RequirePermissions("wallets:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Freeze, close or reactivate a wallet" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async updateWalletStatus(
    @Param("id", new ParseUUIDPipe()) walletId: string,
    @Body() dto: UpdateWalletStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
  ) {
    const updated = await this.adminService.updateWalletStatus(
      actor,
      walletId,
      dto.status,
      dto.reason,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "WALLET_STATUS_CHANGED",
      targetType: "WALLET",
      targetId: walletId,
      metadata: {
        status: dto.status,
        reason: dto.reason ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return updated;
  }

  @Get("transactions")
  @RequirePermissions("transactions:read")
  @ApiOperation({ summary: "Paginated transaction monitor" })
  getTransactions(@Query() query: AdminTransactionQueryDto) {
    return this.transactions.findAllForAdmin(query);
  }

  @Get("transactions/:id")
  @RequirePermissions("transactions:read")
  @ApiOperation({ summary: "Transaction detail for review" })
  getTransaction(
    @Param("id", new ParseUUIDPipe()) transactionId: string,
  ) {
    return this.transactions.findOneForAdmin(transactionId);
  }

  @Patch("transactions/:id/review")
  @RequirePermissions("transactions:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Mark a transaction cleared or flagged" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async reviewTransaction(
    @Param("id", new ParseUUIDPipe()) transactionId: string,
    @Body() dto: ReviewTransactionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
  ) {
    const updated = await this.transactions.review(
      actor.id,
      transactionId,
      dto.reviewStatus,
      dto.note ?? null,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "TRANSACTION_REVIEWED",
      targetType: "TRANSACTION",
      targetId: transactionId,
      metadata: {
        reviewStatus: dto.reviewStatus,
        note: dto.note ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return updated;
  }

  @Post("transactions/:id/reverse")
  @RequirePermissions("transactions:manage")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Reverse a completed transaction" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async reverseTransaction(
    @Param("id", new ParseUUIDPipe()) transactionId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
  ) {
    const reversal = await this.transactions.reverse(
      actor.id,
      transactionId,
    );

    await this.audit.record({
      actorUserId: actor.id,
      action: "TRANSACTION_REVERSED",
      targetType: "TRANSACTION",
      targetId: transactionId,
      metadata: { reversalId: reversal.id },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return reversal;
  }

  @Get("audit-logs")
  @RequirePermissions("audit:read")
  @ApiOperation({ summary: "Administrative audit trail" })
  getAuditLogs(
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
    @Query("action") action?: string,
    @Query("actorUserId") actorUserId?: string,
  ) {
    return this.audit.findAll({
      page: Number(page ?? "1") || 1,
      pageSize: Number(pageSize ?? "25") || 25,
      action,
      actorUserId,
    });
  }

  @Get("security-events")
  @RequirePermissions("security:read")
  @ApiOperation({ summary: "Security event feed" })
  getSecurityEvents(
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
    @Query("eventType") eventType?: string,
    @Query("userId") userId?: string,
  ) {
    return this.security.listEvents({
      page: Number(page ?? "1") || 1,
      pageSize: Number(pageSize ?? "25") || 25,
      eventType,
      userId,
    });
  }

  @Get("reports/financial")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Financial report for a date range" })
  getFinancialReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.financial(query.from, query.to);
  }

  @Get("reports/transactions")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Transaction report grouped by type and status" })
  getTransactionReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.transactions(query.from, query.to);
  }

  @Get("reports/customers")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Customer and role report" })
  getCustomerReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.customers(query.from, query.to);
  }

  @Get("reports/wallets")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Wallet balances and status report" })
  getWalletReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.wallets(query.from, query.to);
  }

  @Get("reports/overview")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Consolidated financial overview with daily series" })
  getOverviewReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.overview(query.from, query.to, query.timeZone);
  }

  @Get("reports/transfers")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Transfer volume report" })
  getTransferReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.transfers(query.from, query.to);
  }

  @Get("reports/refunds")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Refund workflow report" })
  getRefundReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.refunds(query.from, query.to);
  }

  @Get("reports/settlements")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Settlement and reconciliation report" })
  getSettlementReport(@Query() query: ReportRangeQueryDto) {
    return this.reports.settlements(query.from, query.to);
  }

  @Get("reports/export")
  @RequirePermissions("reports:read", "reports:export")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Export a report as CSV" })
  async exportReport(
    @Query() query: ReportExportQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { fileName, csv } = await this.reports.exportReport(
      query.report,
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
      action: "REPORT_EXPORTED",
      targetType: "REPORT",
      targetId: query.report,
      metadata: {
        report: query.report,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return csv;
  }

  @Get("system/health")
  @RequirePermissions("system:read")
  @ApiOperation({ summary: "Runtime, database and Redis health" })
  getSystemHealth() {
    return this.reports.systemHealth();
  }

  @Get("reconciliation")
  @RequirePermissions("reports:read")
  @ApiOperation({ summary: "Ledger reconciliation report" })
  getReconciliation() {
    return this.transactions.reconciliation();
  }
}

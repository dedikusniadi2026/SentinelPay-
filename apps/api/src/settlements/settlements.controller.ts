import {
  Body,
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
import {
  CreateSettlementBatchDto,
  ReconcileSettlementDto,
  ReconciliationExceptionQueryDto,
  ReconciliationQueryDto,
  ResolveExceptionDto,
  SettlementQueryDto,
} from "./dto/settlements.dto.js";
import { SettlementsService } from "./settlements.service.js";

@ApiTags("Admin Settlements")
@ApiCookieAuth("session-cookie")
@Controller("admin/settlements")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get("summary")
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Settlement batch totals and open exceptions" })
  summary() {
    return this.settlements.summary();
  }

  @Get()
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Paginated settlement batches" })
  list(@Query() query: SettlementQueryDto) {
    return this.settlements.list(query);
  }

  @Get("reconciliation")
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Paginated reconciliation records" })
  reconciliation(@Query() query: ReconciliationQueryDto) {
    return this.settlements.listReconciliation(query);
  }

  @Get("exceptions")
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Paginated reconciliation exceptions" })
  exceptions(@Query() query: ReconciliationExceptionQueryDto) {
    return this.settlements.listExceptions(query);
  }

  @Get("reports")
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Reconciliation status per recent batch" })
  reports() {
    return this.settlements.reconciliationReports();
  }

  @Get(":id")
  @RequirePermissions("settlements:read")
  @ApiOperation({ summary: "Settlement batch detail with items and exceptions" })
  detail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.settlements.findOne(id);
  }

  @Post()
  @RequirePermissions("settlements:reconcile")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Create a settlement batch from completed ledger transactions",
    description:
      "Batches are produced from the internal ledger. Until a real provider integration is configured the batch is labelled SANDBOX.",
  })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @Body() dto: CreateSettlementBatchDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settlements.createBatch(actor, dto);
  }

  @Post(":id/reconcile")
  @RequirePermissions("settlements:reconcile")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Reconcile a batch against operator-supplied provider records",
  })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reconcile(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ReconcileSettlementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settlements.reconcile(actor, id, dto);
  }

  @Post("exceptions/:id/resolve")
  @RequirePermissions("settlements:reconcile")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Resolve or waive an open reconciliation exception" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  resolve(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ResolveExceptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settlements.resolveException(actor, id, dto);
  }
}

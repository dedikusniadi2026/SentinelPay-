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
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import {
  AccessReviewDecisionDto,
  ChangeDecisionDto,
  CreateAccessReviewDto,
  CreateChangeRequestDto,
  CreateIncidentDto,
  CreateRiskDto,
  GovernanceQueryDto,
  UpdateIncidentDto,
  UpdateRiskDto,
} from "./dto/governance.dto.js";
import { GovernanceService } from "./governance.service.js";

@ApiTags("Admin governance")@ApiCookieAuth("session-cookie")
@Controller("admin/governance")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminGovernanceController {
  constructor(private readonly governance: GovernanceService) {}

  @Get("summary")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Governance and control health counters" })
  summary() {
    return this.governance.summary();
  }

  @Get("risk-register")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "List the risk register" })
  risks(@Query() query: GovernanceQueryDto) {
    return this.governance.listRisks(query);
  }

  @Post("risk-register")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Register a new risk" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createRisk(
    @Body() dto: CreateRiskDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.createRisk(actor.id, dto);
  }

  @Get("risk-register/:id")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Risk register detail" })
  risk(@Param("id", new ParseUUIDPipe()) riskId: string) {
    return this.governance.getRisk(riskId);
  }

  @Patch("risk-register/:id")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a risk register entry" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateRisk(
    @Param("id", new ParseUUIDPipe()) riskId: string,
    @Body() dto: UpdateRiskDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.updateRisk(actor.id, riskId, dto);
  }

  @Get("access-reviews")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "List access review campaigns" })
  accessReviews(@Query() query: GovernanceQueryDto) {
    return this.governance.listAccessReviews(query);
  }

  @Post("access-reviews")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Start an access review snapshot" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  createAccessReview(
    @Body() dto: CreateAccessReviewDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.createAccessReview(actor.id, dto);
  }

  @Get("access-reviews/:id")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Access review detail with item decisions" })
  accessReview(@Param("id", new ParseUUIDPipe()) reviewId: string) {
    return this.governance.getAccessReview(reviewId);
  }

  @Patch("access-reviews/:id/items/:itemId")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Retain or revoke a user's access" })
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  decideAccessReviewItem(
    @Param("id", new ParseUUIDPipe()) reviewId: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
    @Body() dto: AccessReviewDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.decideAccessReviewItem(
      actor.id,
      actor.role,
      reviewId,
      itemId,
      dto,
    );
  }

  @Post("access-reviews/:id/complete")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Complete an access review once every item is decided" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  completeAccessReview(
    @Param("id", new ParseUUIDPipe()) reviewId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.completeAccessReview(actor.id, reviewId);
  }

  @Get("change-requests")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "List change requests" })
  changeRequests(@Query() query: GovernanceQueryDto) {
    return this.governance.listChangeRequests(query);
  }

  @Post("change-requests")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Submit a change request" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createChangeRequest(
    @Body() dto: CreateChangeRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.createChangeRequest(actor.id, dto);
  }

  @Get("change-requests/:id")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Change request detail" })
  changeRequest(@Param("id", new ParseUUIDPipe()) changeId: string) {
    return this.governance.getChangeRequest(changeId);
  }

  @Post("change-requests/:id/decision")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Approve or reject a change request" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  decideChangeRequest(
    @Param("id", new ParseUUIDPipe()) changeId: string,
    @Body() dto: ChangeDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.decideChangeRequest(actor.id, changeId, dto);
  }

  @Post("change-requests/:id/implement")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Mark an approved change as implemented" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  implementChangeRequest(
    @Param("id", new ParseUUIDPipe()) changeId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.implementChangeRequest(actor.id, changeId);
  }

  @Get("controls")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Security control evidence register" })
  controls() {
    return this.governance.listControls();
  }

  @Get("incidents")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "List security incidents" })
  incidents(@Query() query: GovernanceQueryDto) {
    return this.governance.listIncidents(query);
  }

  @Post("incidents")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Open a security incident" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createIncident(
    @Body() dto: CreateIncidentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.createIncident(actor.id, dto);
  }

  @Get("incidents/:id")
  @RequirePermissions("governance:read")
  @ApiOperation({ summary: "Security incident detail" })
  incident(@Param("id", new ParseUUIDPipe()) incidentId: string) {
    return this.governance.getIncident(incidentId);
  }

  @Patch("incidents/:id")
  @RequirePermissions("governance:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update security incident status and findings" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateIncident(
    @Param("id", new ParseUUIDPipe()) incidentId: string,
    @Body() dto: UpdateIncidentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.governance.updateIncident(actor.id, incidentId, dto);
  }

  @Get("privileged-activity")
  @RequirePermissions("governance:read", "audit:read")
  @ApiOperation({ summary: "Recent privileged actions with actor roles" })
  privilegedActivity(@Query() query: GovernanceQueryDto) {
    return this.governance.privilegedActivity(query);
  }
}

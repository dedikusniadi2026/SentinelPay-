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
  CreateReleaseDto,
  ReleaseQueryDto,
  UpdateFeatureFlagDto,
  UpdateReleaseStatusDto,
} from "./dto/releases.dto.js";
import { ReleasesService } from "./releases.service.js";

@ApiTags("Admin releases")
@ApiCookieAuth("session-cookie")
@Controller("admin/releases")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class AdminReleasesController {
  constructor(private readonly releases: ReleasesService) {}

  @Get("summary")
  @RequirePermissions("releases:read")
  @ApiOperation({ summary: "Deployed versions, feature flags and env validation" })
  summary() {
    return this.releases.summary();
  }

  @Get()
  @RequirePermissions("releases:read")
  @ApiOperation({ summary: "List release history" })
  list(@Query() query: ReleaseQueryDto) {
    return this.releases.list(query);
  }

  @Post()
  @RequirePermissions("releases:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Register a planned release" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(
    @Body() dto: CreateReleaseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.releases.create(actor.id, dto);
  }

  @Patch(":id/status")
  @RequirePermissions("releases:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Deploy, roll back or fail a release" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  updateStatus(
    @Param("id", new ParseUUIDPipe()) releaseId: string,
    @Body() dto: UpdateReleaseStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.releases.updateStatus(actor.id, releaseId, dto);
  }

  @Get("feature-flags")
  @RequirePermissions("releases:read")
  @ApiOperation({ summary: "List feature flags" })
  featureFlags() {
    return this.releases.featureFlags();
  }

  @Patch("feature-flags/:key")
  @RequirePermissions("releases:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Toggle a feature flag" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateFeatureFlag(
    @Param("key") key: string,
    @Body() dto: UpdateFeatureFlagDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.releases.updateFeatureFlag(actor.id, key, dto);
  }

  @Get("config-validation")
  @RequirePermissions("releases:read")
  @ApiOperation({ summary: "Validate environment configuration without exposing values" })
  configValidation() {
    return { checks: this.releases.validateConfig() };
  }
}

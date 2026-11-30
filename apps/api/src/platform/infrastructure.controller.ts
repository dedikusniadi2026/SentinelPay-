import {
  Controller,
  Get,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiCookieAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

import { AuthGuard } from "../auth/auth.guard.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { InfrastructureService } from "./infrastructure.service.js";

@ApiTags("Admin Infrastructure")
@ApiCookieAuth("session-cookie")
@Controller("admin/infrastructure")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class InfrastructureController {
  constructor(private readonly infrastructure: InfrastructureService) {}

  @Get("overview")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "Dependency health and runtime overview" })
  overview() {
    return this.infrastructure.overview();
  }

  @Get("services")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "Per-service health derived from live checks" })
  services() {
    return this.infrastructure.services();
  }

  @Get("observability")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "Telemetry exporter interfaces and configuration" })
  observability() {
    return this.infrastructure.observability();
  }

  @Get("metrics")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "In-process HTTP and memory metrics" })
  metrics() {
    return this.infrastructure.metrics();
  }

  @Get("database")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "PostgreSQL health, pool usage and migration count" })
  database() {
    return this.infrastructure.database();
  }

  @Get("redis")
  @RequirePermissions("infrastructure:read")
  @ApiOperation({ summary: "Redis health and memory usage" })
  redis() {
    return this.infrastructure.redisMetrics();
  }
}

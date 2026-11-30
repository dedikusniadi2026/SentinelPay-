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
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { RequirePermissions } from "../auth/permissions.decorator.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { STAFF_ROLES } from "../auth/permissions.js";
import { Roles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import {
  CreateTransactionRuleDto,
  SetRuleActiveDto,
  TransactionRuleQueryDto,
  UpdateTransactionRuleDto,
} from "./dto/transaction-rules.dto.js";
import { TransactionRulesService } from "./transaction-rules.service.js";

@ApiTags("Admin Transaction Rules")
@ApiCookieAuth("session-cookie")
@Controller("admin/transaction-rules")
@UseGuards(AuthGuard, RolesGuard, PermissionsGuard)
@UseInterceptors(NoCacheInterceptor)
@Roles(...STAFF_ROLES)
export class TransactionRulesController {
  constructor(private readonly rules: TransactionRulesService) {}

  @Get("summary")
  @RequirePermissions("rules:read")
  @ApiOperation({ summary: "Rule counts and enforcement mode" })
  summary() {
    return this.rules.summary();
  }

  @Get()
  @RequirePermissions("rules:read")
  @ApiOperation({ summary: "Paginated transaction rules" })
  list(@Query() query: TransactionRuleQueryDto) {
    return this.rules.list(query);
  }

  @Get(":id")
  @RequirePermissions("rules:read")
  @ApiOperation({ summary: "Rule detail with change history" })
  detail(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.rules.findOne(id);
  }

  @Get(":id/history")
  @RequirePermissions("rules:read")
  @ApiOperation({ summary: "Rule change history" })
  history(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.rules.history(id);
  }

  @Post()
  @RequirePermissions("rules:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Create a transaction rule" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(
    @Body() dto: CreateTransactionRuleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rules.create(actor, dto);
  }

  @Patch(":id")
  @RequirePermissions("rules:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a transaction rule" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTransactionRuleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rules.update(actor, id, dto);
  }

  @Patch(":id/active")
  @RequirePermissions("rules:manage")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Activate or deactivate a rule" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  setActive(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: SetRuleActiveDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rules.setActive(actor, id, dto.active);
  }
}

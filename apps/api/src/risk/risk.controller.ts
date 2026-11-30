import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { SubmitKycDto } from "./dto/risk.dto.js";
import { RiskService } from "./risk.service.js";

@ApiTags("KYC")
@ApiCookieAuth("session-cookie")
@Controller("kyc")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class RiskController {
  constructor(private readonly risk: RiskService) {}

  @Get()
  @ApiOperation({ summary: "Get your identity verification status" })
  @ApiOkResponse({ description: "Current KYC profile or NOT_STARTED" })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.risk.getKyc(user.id);
  }

  @Post()
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Submit identity details for manual review" })
  @ApiCreatedResponse({ description: "KYC submission accepted" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitKycDto,
  ) {
    return this.risk.submitKyc(user.id, dto);
  }
}

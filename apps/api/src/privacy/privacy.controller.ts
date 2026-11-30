import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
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
import type { Request, Response } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { AuthService } from "../auth/auth.service.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { clientIp, clientUserAgent } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import {
  ErasureRequestDto,
  PrivacyRequestQueryDto,
  RecordConsentDto,
} from "./dto/privacy.dto.js";
import { PrivacyService } from "./privacy.service.js";

interface CustomerRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Privacy")
@ApiCookieAuth("session-cookie")
@Controller("privacy")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class PrivacyController {
  constructor(
    private readonly privacy: PrivacyService,
    private readonly authService: AuthService,
  ) {}

  private async requireStepUp(
    request: Request,
    userId: string,
  ): Promise<void> {
    if (!(await this.authService.hasStepUpConfigured(userId))) {
      return;
    }

    const verifiedAt = request.session.stepUpVerifiedAt;

    if (
      !verifiedAt ||
      Date.now() - verifiedAt > this.authService.stepUpMaxAgeMs()
    ) {
      throw new ForbiddenException({
        code: "STEP_UP_REQUIRED",
        message:
          "Re-verify your transaction PIN or authenticator code before exporting or erasing personal data",
      });
    }
  }

  @Get("consents")
  @ApiOperation({ summary: "Current consent state and consent history size" })
  consents(@CurrentUser() user: AuthenticatedUser) {
    return this.privacy.listConsents(user.id);
  }

  @Post("consents")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Grant or withdraw a consent" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  recordConsent(
    @Body() dto: RecordConsentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: CustomerRequest,
  ) {
    return this.privacy.recordConsent(
      user.id,
      dto,
      clientIp(request),
      clientUserAgent(request),
    );
  }

  @Get("requests")
  @ApiOperation({ summary: "List your privacy requests" })
  requests(
    @Query() query: PrivacyRequestQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.privacy.listOwnRequests(user.id, query);
  }

  @Post("requests/export")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Generate and download your personal data export" })
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async exportData(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: CustomerRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.requireStepUp(request, user.id);

    const { payload } = await this.privacy.createExport(
      user.id,
      user.role,
      clientIp(request),
      clientUserAgent(request),
    );

    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="sentinelpay-data-export-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    );

    return payload;
  }

  @Post("requests/erasure")
  @UseGuards(AuthGuard, CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Request erasure of your non-financial personal data" })
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async requestErasure(
    @Body() dto: ErasureRequestDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: CustomerRequest,
  ) {
    await this.requireStepUp(request, user.id);

    return this.privacy.createErasure(
      user.id,
      dto.reason.trim(),
      clientIp(request),
      clientUserAgent(request),
    );
  }
}

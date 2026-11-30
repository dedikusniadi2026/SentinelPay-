import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";

import { AuditService } from "../audit/audit.service.js";
import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { clientIp, clientUserAgent } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { CreatePaymentMethodDto } from "./dto/create-payment-method.dto.js";
import { UpdateFavoriteDto } from "./dto/update-favorite.dto.js";
import { PaymentMethodsService } from "./payment-methods.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Payment methods")
@ApiCookieAuth("session-cookie")
@Controller("payment-methods")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class PaymentMethodsController {
  constructor(
    private readonly methods: PaymentMethodsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List your active saved payment methods" })
  @ApiOkResponse({ description: "Saved destination metadata" })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.methods.findAll(request.user.id);
  }

  @Post()
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Save a payment method reference" })
  @ApiCreatedResponse({ description: "Payment method saved" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreatePaymentMethodDto,
  ) {
    const method = await this.methods.create(request.user.id, dto);

    await this.audit.record({
      actorUserId: request.user.id,
      action: "PAYMENT_METHOD_ADDED",
      targetType: "PAYMENT_METHOD",
      targetId: method.id,
      metadata: {
        kind: method.kind,
        institution: method.institution,
        currency: method.currency,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return method;
  }

  @Patch(":id/favorite")
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Mark or unmark a saved payment method as favorite" })
  @ApiOkResponse({ description: "Updated payment method" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async setFavorite(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) methodId: string,
    @Body() dto: UpdateFavoriteDto,
  ) {
    const method = await this.methods.setFavorite(
      request.user.id,
      methodId,
      dto.favorite,
    );

    await this.audit.record({
      actorUserId: request.user.id,
      action: "PAYMENT_METHOD_FAVORITE_CHANGED",
      targetType: "PAYMENT_METHOD",
      targetId: methodId,
      metadata: { favorite: dto.favorite },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return method;
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Remove a saved payment method" })
  @ApiNoContentResponse({ description: "Payment method removed" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) methodId: string,
  ) {
    await this.methods.remove(request.user.id, methodId);

    await this.audit.record({
      actorUserId: request.user.id,
      action: "PAYMENT_METHOD_REMOVED",
      targetType: "PAYMENT_METHOD",
      targetId: methodId,
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });
  }
}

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
import {
  CreateTransferTemplateDto,
  UpdateTransferTemplateDto,
} from "./dto/transfer-template.dto.js";
import { TransferTemplatesService } from "./transfer-templates.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Transfer templates")
@ApiCookieAuth("session-cookie")
@Controller("transfer-templates")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class TransferTemplatesController {
  constructor(
    private readonly templates: TransferTemplatesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List your saved transfer templates" })
  @ApiOkResponse({ description: "Transfer templates" })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.templates.findAll(request.user.id);
  }

  @Post()
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Save a transfer template" })
  @ApiCreatedResponse({ description: "Template created" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateTransferTemplateDto,
  ) {
    const template = await this.templates.create(request.user.id, dto);

    await this.audit.record({
      actorUserId: request.user.id,
      action: "TRANSFER_TEMPLATE_CREATED",
      targetType: "TRANSFER_TEMPLATE",
      targetId: template.id,
      metadata: {
        name: template.name,
        currency: template.currency,
      },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return template;
  }

  @Patch(":id")
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a transfer template" })
  @ApiOkResponse({ description: "Updated template" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) templateId: string,
    @Body() dto: UpdateTransferTemplateDto,
  ) {
    const template = await this.templates.update(
      request.user.id,
      templateId,
      dto,
    );

    await this.audit.record({
      actorUserId: request.user.id,
      action: "TRANSFER_TEMPLATE_UPDATED",
      targetType: "TRANSFER_TEMPLATE",
      targetId: templateId,
      metadata: { name: template.name },
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });

    return template;
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Delete a transfer template" })
  @ApiNoContentResponse({ description: "Template deleted" })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) templateId: string,
  ) {
    await this.templates.remove(request.user.id, templateId);

    await this.audit.record({
      actorUserId: request.user.id,
      action: "TRANSFER_TEMPLATE_DELETED",
      targetType: "TRANSFER_TEMPLATE",
      targetId: templateId,
      ipAddress: clientIp(request),
      userAgent: clientUserAgent(request),
    });
  }
}

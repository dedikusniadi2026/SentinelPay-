import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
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
import type { Request } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { AuthService } from "../auth/auth.service.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { CreateTransferDto } from "./dto/create-transfer.dto.js";
import { TransactionsService } from "./transactions.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Transfers")
@ApiCookieAuth("session-cookie")
@Controller("transfers")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class TransfersController {
  constructor(
    private readonly transactionsService: TransactionsService,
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
      Date.now() - verifiedAt >
        this.authService.stepUpMaxAgeMs()
    ) {
      throw new ForbiddenException({
        code: "STEP_UP_REQUIRED",
        message:
          "Re-verify your transaction PIN or authenticator code before this transfer",
      });
    }
  }

  @Post()
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Transfer funds between your own wallets",
  })
  @ApiCreatedResponse({ description: "Transfer completed successfully" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateTransferDto,
  ) {
    await this.requireStepUp(request, request.user.id);

    return this.transactionsService.createTransfer(
      request.user.id,
      dto,
    );
  }

  @Get()
  @ApiOperation({ summary: "Get your transfer history" })
  @ApiOkResponse({ description: "List of transfers" })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.transactionsService
      .findAll(request.user.id, { type: "TRANSFER", pageSize: 50 })
      .then((result) => result.items);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get transfer details" })
  @ApiOkResponse({ description: "Transfer details" })
  async findOne(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) transferId: string,
  ) {
    const transaction = await this.transactionsService.findOne(
      request.user.id,
      transferId,
    );

    if (transaction.type !== "TRANSFER") {
      throw new NotFoundException("Transfer not found");
    }

    return transaction;
  }
}

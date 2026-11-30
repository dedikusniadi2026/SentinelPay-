import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { AuthService } from "../auth/auth.service.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { CreateFundingDto } from "./dto/create-funding.dto.js";
import { StatementQueryDto } from "./dto/statement-query.dto.js";
import { TransactionQueryDto } from "./dto/transaction-query.dto.js";
import { TransactionsService } from "./transactions.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Transactions")
@ApiCookieAuth("session-cookie")
@Controller("transactions")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class TransactionsController {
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
          "Re-verify your transaction PIN or authenticator code before this money movement",
      });
    }
  }

  @Get()
  @ApiOperation({
    summary: "List your transactions with filters and pagination",
  })
  @ApiOkResponse({ description: "Paginated transaction history" })
  findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: TransactionQueryDto,
  ) {
    return this.transactionsService.findAll(request.user.id, query);
  }

  @Get("statement")
  @ApiOperation({
    summary: "Download a CSV statement of your transactions",
  })
  @ApiProduces("text/csv")
  @ApiOkResponse({ description: "CSV statement attachment" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async statement(
    @Req() request: AuthenticatedRequest,
    @Query() query: StatementQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { fileName, csv } = await this.transactionsService.statement(
      request.user.id,
      query,
    );

    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`,
    );

    return csv;
  }

  @Get(":id")
  @ApiOperation({ summary: "Get one of your transactions" })
  @ApiOkResponse({ description: "Transaction detail" })
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) transactionId: string,
  ) {
    return this.transactionsService.findOne(
      request.user.id,
      transactionId,
    );
  }

  @Post("deposits")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Simulate a deposit into your wallet" })
  @ApiCreatedResponse({ description: "Deposit completed" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  deposit(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateFundingDto,
  ) {
    return this.transactionsService.createDeposit(
      request.user.id,
      dto,
    );
  }

  @Post("withdrawals")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Simulate a withdrawal from your wallet",
  })
  @ApiCreatedResponse({ description: "Withdrawal completed" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async withdraw(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateFundingDto,
  ) {
    await this.requireStepUp(request, request.user.id);

    return this.transactionsService.createWithdrawal(
      request.user.id,
      dto,
    );
  }
}

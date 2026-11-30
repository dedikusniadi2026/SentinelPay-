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

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { CreateSavingsGoalDto } from "./dto/create-savings-goal.dto.js";
import {
  ContributeToGoalDto,
  WithdrawFromGoalDto,
} from "./dto/move-goal-funds.dto.js";
import { UpdateSavingsGoalDto } from "./dto/update-savings-goal.dto.js";
import { SavingsGoalsService } from "./savings-goals.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Savings goals")
@ApiCookieAuth("session-cookie")
@Controller("savings-goals")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class SavingsGoalsController {
  constructor(private readonly goals: SavingsGoalsService) {}

  @Post()
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Create a savings goal with a dedicated wallet",
  })
  @ApiCreatedResponse({ description: "Savings goal created" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateSavingsGoalDto,
  ) {
    return this.goals.create(request.user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "List your active savings goals" })
  @ApiOkResponse({ description: "Savings goals with live balances" })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.goals.findAll(request.user.id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get one of your savings goals" })
  @ApiOkResponse({ description: "Savings goal with live balance" })
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) goalId: string,
  ) {
    return this.goals.findOne(request.user.id, goalId);
  }

  @Patch(":id")
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Update a savings goal" })
  @ApiOkResponse({ description: "Savings goal updated" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) goalId: string,
    @Body() dto: UpdateSavingsGoalDto,
  ) {
    return this.goals.update(request.user.id, goalId, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Close a savings goal after its balance is withdrawn",
  })
  @ApiNoContentResponse({ description: "Savings goal archived" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async archive(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) goalId: string,
  ): Promise<void> {
    await this.goals.archive(request.user.id, goalId);
  }

  @Post(":id/contributions")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Move money from one of your wallets into a savings goal",
  })
  @ApiCreatedResponse({ description: "Contribution transfer completed" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  contribute(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) goalId: string,
    @Body() dto: ContributeToGoalDto,
  ) {
    return this.goals.contribute(request.user.id, goalId, dto);
  }

  @Post(":id/withdrawals")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({
    summary: "Move money from a savings goal back to one of your wallets",
  })
  @ApiCreatedResponse({ description: "Withdrawal transfer completed" })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  withdraw(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) goalId: string,
    @Body() dto: WithdrawFromGoalDto,
  ) {
    return this.goals.withdraw(request.user.id, goalId, dto);
  }
}

import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import type { Request } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { InsightsQueryDto } from "./dto/insights-query.dto.js";
import { InsightsService } from "./insights.service.js";

interface AuthenticatedRequest extends Request {
  user: { id: string };
}

@ApiTags("Insights")
@ApiCookieAuth("session-cookie")
@Controller("insights")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get("spending")
  @ApiOperation({
    summary: "Spending analytics derived from your completed transactions",
  })
  @ApiOkResponse({ description: "Spending overview and daily series" })
  getSpending(
    @Req() request: AuthenticatedRequest,
    @Query() query: InsightsQueryDto,
  ) {
    return this.insights.overview(request.user.id, query.days);
  }
}

import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { RefundListQueryDto } from "./dto/refund.dto.js";
import { RefundsService } from "./refunds.service.js";

interface CustomerRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags("Refunds")
@ApiCookieAuth("session-cookie")
@Controller("refunds")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Get()
  @ApiOperation({ summary: "List refund requests for your transactions" })
  @ApiOkResponse({ description: "Paginated customer refund history" })
  findAll(
    @Req() request: CustomerRequest,
    @Query() query: RefundListQueryDto,
  ) {
    return this.refunds.listForCustomer(request.user.id, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get one of your refund requests" })
  @ApiOkResponse({ description: "Refund request detail" })
  findOne(
    @Req() request: CustomerRequest,
    @Param("id", new ParseUUIDPipe()) refundId: string,
  ) {
    return this.refunds.getForCustomer(request.user.id, refundId);
  }
}

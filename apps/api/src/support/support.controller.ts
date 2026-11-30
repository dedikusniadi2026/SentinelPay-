import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiCookieAuth, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import {
  CreateTicketDto,
  TicketListQueryDto,
  TicketMessageDto,
} from "./dto/support.dto.js";
import { SupportService } from "./support.service.js";

@ApiTags("Support")
@ApiCookieAuth("session-cookie")
@Controller("support")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get("tickets")
  @ApiOperation({ summary: "List the current customer's support tickets" })
  listTickets(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TicketListQueryDto,
  ) {
    return this.support.listTickets(user.id, query);
  }

  @Post("tickets")
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Open a support ticket or complaint" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTicketDto,
  ) {
    return this.support.createTicket(user.id, dto);
  }

  @Get("tickets/:id")
  @ApiOperation({ summary: "Read one of the current customer's tickets" })
  getTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) ticketId: string,
  ) {
    return this.support.getTicketForUser(user.id, ticketId);
  }

  @Post("tickets/:id/messages")
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Reply to a support ticket" })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) ticketId: string,
    @Body() dto: TicketMessageDto,
  ) {
    return this.support.addCustomerMessage(user.id, ticketId, dto.body);
  }

  @Post("tickets/:id/close")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @ApiSecurity("csrf-token")
  @ApiOperation({ summary: "Close a support ticket" })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  closeTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) ticketId: string,
  ) {
    return this.support.closeTicket(user.id, ticketId);
  }
}


import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { CreateWalletDto } from "./dto/create-wallet.dto.js";
import { UpdateWalletDto } from "./dto/update-wallet.dto.js";
import { WalletsService } from "./wallets.service.js";

import { Throttle } from "@nestjs/throttler";

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

@Controller("wallets")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Post()
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateWalletDto,
  ) {
    return this.walletsService.create(request.user.id, dto);
  }

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.walletsService.findAll(request.user.id);
  }

  @Get(":id")
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) walletId: string,
  ) {
    return this.walletsService.findOne(request.user.id, walletId);
  }

  @Patch(":id")
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) walletId: string,
    @Body() dto: UpdateWalletDto,
  ) {
    return this.walletsService.update(
      request.user.id,
      walletId,
      dto,
    );
  }
}

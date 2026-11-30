import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { AuthService } from "../auth/auth.service.js";
import { UpdateProfileDto } from "../auth/dto/update-profile.dto.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { ResourceOwnershipService } from "./resource-ownership.service.js";

@Controller("users")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class UsersController {
  constructor(
    private readonly authService: AuthService,
    private readonly ownershipService: ResourceOwnershipService,
  ) {}

  @Get("me")
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @Patch("me")
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
    @Req() request: Request,
  ) {
    const updated = await this.authService.updateProfile(
      user.id,
      dto,
      request.session.userSessionId,
    );

    return { user: updated };
  }

  @Get(":id")
  async getUserById(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    this.ownershipService.assertOwner(id, currentUser.id);

    const user = await this.authService.findPublicUser(id);

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return { user };
  }
}

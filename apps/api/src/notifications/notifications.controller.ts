import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard } from "../auth/auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { UpdateNotificationPreferencesDto } from "./dto/update-preferences.dto.js";
import { NotificationsService } from "./notifications.service.js";

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

@Controller("notifications")
@UseGuards(AuthGuard)
@UseInterceptors(NoCacheInterceptor)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
  ) {}

  @Get()
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query("unreadOnly") unreadOnly?: string,
  ) {
    const result = await this.notificationsService.findAll(
      request.user.id,
      { pageSize: 50, unreadOnly: unreadOnly === "true" },
    );

    return result.items;
  }

  @Get("history")
  findHistory(
    @Req() request: AuthenticatedRequest,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
    @Query("unreadOnly") unreadOnly?: string,
  ) {
    return this.notificationsService.findAll(request.user.id, {
      page: Number(page ?? "1") || 1,
      pageSize: Number(pageSize ?? "20") || 20,
      unreadOnly: unreadOnly === "true",
    });
  }

  @Get("unread-count")
  unreadCount(@Req() request: AuthenticatedRequest) {
    return this.notificationsService.unreadCount(request.user.id);
  }

  @Get("preferences")
  getPreferences(@Req() request: AuthenticatedRequest) {
    return this.notificationsService.getPreferences(request.user.id);
  }

  @Patch("preferences")
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  updatePreferences(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationsService.updatePreferences(
      request.user.id,
      dto,
    );
  }

  @Patch(":id/read")
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  markRead(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.notificationsService.markRead(
      request.user.id,
      notificationId,
    );
  }

  @Post("read-all")
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  markAllRead(@Req() request: AuthenticatedRequest) {
    return this.notificationsService.markAllRead(request.user.id);
  }
}

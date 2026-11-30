import {
  Body,
  Controller,
  Delete,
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
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";

import { clientIp, clientDeviceId, clientUserAgent, deviceLabel } from "../common/http/request-context.js";
import { NoCacheInterceptor } from "../common/interceptors/no-cache.interceptor.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { SecurityService } from "../security/security.service.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService, type PublicUser } from "./auth.service.js";
import type { AuthenticatedUser } from "./authenticated-user.js";
import { CsrfGuard } from "./csrf.guard.js";
import { CurrentUser } from "./current-user.decorator.js";
import { LoginDto } from "./dto/login.dto.js";
import {
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from "./dto/password-recovery.dto.js";
import { RegisterDto } from "./dto/register.dto.js";
import {
  MfaChallengeDto,
  MfaDisableDto,
  MfaSetupConfirmDto,
  PasswordConfirmationDto,
  StepUpDto,
  TransactionPinDto,
} from "./dto/security.dto.js";
import {
  ABSOLUTE_SESSION_MAX_AGE_MS,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "./session.constants.js";

const authThrottle = {
  default: {
    limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? "5"),
    ttl: 60_000,
  },
};

const MFA_CHALLENGE_TTL_MS = 5 * 60_000;

function regenerateSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

@Controller("auth")
@UseInterceptors(NoCacheInterceptor)
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly security: SecurityService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get("csrf")
  async getCsrf(@Req() req: Request) {
    req.session.csrfToken ??= randomBytes(32).toString("base64url");
    await saveSession(req);

    return { csrfToken: req.session.csrfToken };
  }

  @Post("register")
  @UseGuards(CsrfGuard)
  @Throttle(authThrottle)
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Throttle(authThrottle)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ipAddress = clientIp(req);
    const userAgent = clientUserAgent(req);

    let result;

    try {
      result = await this.authService.verifyCredentials(
        dto.email,
        dto.password,
      );
    } catch (error) {
      await this.security.recordEvent({
        identifier: dto.email,
        eventType:
          error instanceof UnauthorizedException
            ? "LOGIN_FAILED"
            : "LOGIN_BLOCKED",
        ipAddress,
        userAgent,
      });

      throw error;
    }

    if (result.mfaRequired) {
      await regenerateSession(req);
      req.session.pendingMfaUserId = result.user.id;
      req.session.pendingMfaCreatedAt = Date.now();
      req.session.csrfToken = randomBytes(32).toString("base64url");
      await saveSession(req);

      await this.security.recordEvent({
        userId: result.user.id,
        eventType: "MFA_CHALLENGE_ISSUED",
        ipAddress,
        userAgent,
      });

      return {
        mfaRequired: true,
        csrfToken: req.session.csrfToken,
      };
    }

    return this.completeLogin(req, result.user, ipAddress, userAgent);
  }

  private async completeLogin(
    req: Request,
    user: PublicUser,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    await regenerateSession(req);

    req.session.userId = user.id;
    req.session.csrfToken = randomBytes(32).toString("base64url");
    req.session.authSessionCreatedAt = Date.now();
    delete req.session.pendingMfaUserId;
    delete req.session.pendingMfaCreatedAt;
    delete req.session.stepUpVerifiedAt;

    const previousIp = await this.security.lastLoginIp(user.id);
    const device = await this.security.upsertDevice({
      userId: user.id,
      deviceHash: this.security.hashToken(clientDeviceId(req)),
      label: deviceLabel(userAgent),
      userAgent,
      ipAddress,
    });

    req.session.deviceId = device.id;

    try {
      const sessionDbId = await this.security.registerSession({
        userId: user.id,
        sessionId: req.sessionID,
        ipAddress,
        userAgent,
        deviceId: device.id,
        expiresAt: new Date(
          Date.now() + ABSOLUTE_SESSION_MAX_AGE_MS,
        ),
      });

      req.session.userSessionId = sessionDbId;
      await saveSession(req);
    } catch (error) {
      await destroySession(req);
      throw error;
    }

    await this.authService.touchLastLogin(user.id);
    await this.security.recordEvent({
      userId: user.id,
      eventType: "LOGIN_SUCCESS",
      ipAddress,
      userAgent,
      metadata: {
        deviceId: device.id,
        newDevice: device.isNew,
        revokedDeviceReturned: device.wasRevoked,
      },
    });
    await this.notifications.notify(
      user.id,
      "LOGIN",
      "New sign-in",
      `A new session was started from ${ipAddress ?? "an unknown address"} (${deviceLabel(userAgent)}).`,
    );

    if (device.isNew || device.wasRevoked) {
      await this.security.recordEvent({
        userId: user.id,
        eventType: "SUSPICIOUS_LOGIN_NEW_DEVICE",
        ipAddress,
        userAgent,
        metadata: { deviceId: device.id },
      });
      await this.notifications.notify(
        user.id,
        "SECURITY",
        "Sign-in from a new device",
        `We noticed a sign-in from ${deviceLabel(userAgent)}. If this was not you, revoke the device and change your password.`,
      );
    }

    if (previousIp && ipAddress && previousIp !== ipAddress) {
      await this.security.recordEvent({
        userId: user.id,
        eventType: "SUSPICIOUS_LOGIN_NEW_IP",
        ipAddress,
        userAgent,
        metadata: { previousIp },
      });
      await this.notifications.notify(
        user.id,
        "SECURITY",
        "Sign-in from a new location",
        `This session came from ${ipAddress}, previous sessions came from ${previousIp}.`,
      );
    }

    return {
      user,
      csrfToken: req.session.csrfToken,
      mfaRequired: false,
    };
  }

  @Post("mfa/verify")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyMfa(@Body() dto: MfaChallengeDto, @Req() req: Request) {
    const pendingUserId = req.session.pendingMfaUserId;
    const createdAt = req.session.pendingMfaCreatedAt;

    if (
      !pendingUserId ||
      !createdAt ||
      Date.now() - createdAt >= MFA_CHALLENGE_TTL_MS
    ) {
      await destroySession(req);
      throw new UnauthorizedException(
        "MFA challenge expired; sign in again",
      );
    }

    try {
      await this.authService.verifyMfaChallenge(pendingUserId, dto.code);
    } catch (error) {
      await this.security.recordEvent({
        userId: pendingUserId,
        eventType: "MFA_CHALLENGE_FAILED",
        ipAddress: clientIp(req),
        userAgent: clientUserAgent(req),
      });
      throw error;
    }

    const user = await this.authService.findPublicUser(pendingUserId);

    if (!user || user.status !== "ACTIVE") {
      await destroySession(req);
      throw new ForbiddenException("Account is not active");
    }

    return this.completeLogin(
      req,
      user,
      clientIp(req),
      clientUserAgent(req),
    );
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(CsrfGuard)
  @Throttle(authThrottle)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Throttle(authThrottle)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
  ) {
    const result = await this.authService.resetPassword(
      dto.token,
      dto.password,
    );

    await destroySession(req).catch(() => undefined);

    return result;
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Post("email-verification")
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestEmailVerification(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.requestEmailVerification(user.id);
  }

  @Get("me")
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @Get("security")
  @UseGuards(AuthGuard)
  securityOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.securityOverview(user.id);
  }

  @Post("mfa/setup")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  startMfaSetup(
    @Body() dto: PasswordConfirmationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.startMfaSetup(user.id, dto.password);
  }

  @Post("mfa/setup/confirm")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  confirmMfaSetup(
    @Body() dto: MfaSetupConfirmDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.confirmMfaSetup(user.id, dto.code);
  }

  @Post("mfa/disable")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  disableMfa(
    @Body() dto: MfaDisableDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.disableMfa(
      user.id,
      dto.password,
      dto.code,
    );
  }

  @Post("mfa/recovery-codes")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  regenerateRecoveryCodes(
    @Body() dto: PasswordConfirmationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.regenerateRecoveryCodes(
      user.id,
      dto.password,
    );
  }

  @Post("step-up")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async stepUp(
    @Body() dto: StepUpDto,
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.authService.verifyStepUp(
      user.id,
      dto.method,
      dto.credential,
    );

    req.session.stepUpVerifiedAt = Date.now();
    await saveSession(req);

    return {
      verified: true,
      expiresAt: new Date(
        Date.now() + this.authService.stepUpMaxAgeMs(),
      ).toISOString(),
    };
  }

  @Post("transaction-pin")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  setTransactionPin(
    @Body() dto: TransactionPinDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.setTransactionPin(
      user.id,
      dto.password,
      dto.pin,
    );
  }

  @Delete("transaction-pin")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async removeTransactionPin(
    @Body() dto: PasswordConfirmationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.authService.removeTransactionPin(
      user.id,
      dto.password,
    );
  }

  @Get("devices")
  @UseGuards(AuthGuard)
  devices(
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.security
      .listDevices(user.id)
      .then((devices) =>
        devices.map((device) => ({
          ...device,
          current: device.id === req.session.deviceId,
        })),
      );
  }

  @Delete("devices/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async revokeDevice(
    @Param("id", new ParseUUIDPipe()) deviceId: string,
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const revoked = await this.security.revokeDevice(
      deviceId,
      user.id,
    );

    if (!revoked) {
      throw new UnauthorizedException("Device not found");
    }

    if (deviceId === req.session.deviceId) {
      await destroySession(req);
      res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    }
  }

  @Get("sessions")
  @UseGuards(AuthGuard)
  async sessions(
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const sessions = await this.security.listSessions(user.id);

    return sessions.map((session) => ({
      ...session,
      current: session.id === req.session.userSessionId,
    }));
  }

  @Get("security-events")
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  securityEvents(
    @Query("page") page: string | undefined,
    @Query("pageSize") pageSize: string | undefined,
    @Query("eventType") eventType: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.security.listUserEvents(user.id, {
      page: Number(page ?? "1") || 1,
      pageSize: Number(pageSize ?? "25") || 25,
      eventType,
    });
  }

  @Delete("sessions/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async revokeSession(
    @Param("id", new ParseUUIDPipe()) sessionId: string,
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.security.revokeSession(sessionId, user.id);

    if (sessionId === req.session.userSessionId) {
      await destroySession(req);
      res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    }
  }

  @Post("sessions/revoke-others")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async revokeOtherSessions(
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const updated = await this.security.revokeAllSessions(
      user.id,
      req.session.userSessionId,
    );

    return { updated };
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AuthGuard, CsrfGuard)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.session.userId) {
      throw new UnauthorizedException("Authentication required");
    }

    if (req.session.userSessionId) {
      await this.security.revokeSession(
        req.session.userSessionId,
        req.session.userId,
      );
    }

    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
  }
}

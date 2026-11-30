import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "./authenticated-request.js";
import { AuthService } from "./auth.service.js";
import { ABSOLUTE_SESSION_MAX_AGE_MS } from "./session.constants.js";
import { SecurityService } from "../security/security.service.js";
import { permissionsForRole } from "./permissions.js";

function destroySession(
  request: AuthenticatedRequest,
): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly security: SecurityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    const session = request.session;
    const userId = session?.userId;
    const createdAt = session?.authSessionCreatedAt;

    if (!userId || !createdAt) {
      throw new UnauthorizedException("Authentication required");
    }

    const sessionAge = Date.now() - createdAt;

    if (
      !Number.isFinite(createdAt) ||
      sessionAge < 0 ||
      sessionAge >= ABSOLUTE_SESSION_MAX_AGE_MS
    ) {
      await destroySession(request);
      throw new UnauthorizedException("Session expired");
    }

    const user = await this.authService.findPublicUser(userId);

    if (!user) {
      await destroySession(request);
      throw new UnauthorizedException("Authentication required");
    }

    if (user.status !== "ACTIVE") {
      await destroySession(request);
      throw new ForbiddenException("Account is not active");
    }

    if (session.userSessionId) {
      const valid = await this.security.validateSession(
        session.userSessionId,
        userId,
      );

      if (!valid) {
        await destroySession(request);
        throw new UnauthorizedException("Session has been revoked");
      }
    }

    request.user = {
      ...user,
      permissions: permissionsForRole(user.role),
    };

    return true;
  }
}

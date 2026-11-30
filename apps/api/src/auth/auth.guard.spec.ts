import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "./auth.guard.js";
import type { AuthenticatedRequest } from "./authenticated-request.js";
import type { AuthenticatedUser } from "./authenticated-user.js";
import { permissionsForRole } from "./permissions.js";
import type { AuthService } from "./auth.service.js";
import type { SecurityService } from "../security/security.service.js";

describe("AuthGuard", () => {
  let guard: AuthGuard;
  let request: Partial<AuthenticatedRequest>;
  let authService: Pick<AuthService, "findPublicUser">;
  let security: Pick<SecurityService, "validateSession">;

  const user: AuthenticatedUser = {
    id: "user-123",
    email: "test@example.test",
    role: "ADMIN",
    status: "ACTIVE",
    email_verified_at: null,
    created_at: new Date(),
    permissions: [],
  };

  const context = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as ExecutionContext;

  beforeEach(() => {
    request = {
      session: {} as AuthenticatedRequest["session"],
    };

    authService = {
      findPublicUser: vi.fn(),
    };

    security = {
      validateSession: vi.fn().mockResolvedValue(true),
    };

    guard = new AuthGuard(
      authService as AuthService,
      security as SecurityService,
    );
  });

  it("rejects requests without a session user ID", async () => {
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(authService.findPublicUser).not.toHaveBeenCalled();
  });

  it("rejects sessions belonging to deleted users", async () => {
    request.session!.userId = "deleted-user";
    request.session!.authSessionCreatedAt = Date.now();
    request.session!.destroy = vi.fn((callback) => callback(null));

    vi.mocked(authService.findPublicUser).mockResolvedValue(null);

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it("rejects sessions without authentication timestamp", async () => {
    request.session!.userId = user.id;

    await expect(
      guard.canActivate(context()),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(authService.findPublicUser).not.toHaveBeenCalled();
  });

  it("rejects and destroys expired sessions", async () => {
    request.session!.userId = user.id;
    request.session!.authSessionCreatedAt =
      Date.now() - 13 * 60 * 60 * 1000;

    request.session!.destroy = vi.fn((callback) => callback(null));

    await expect(
      guard.canActivate(context()),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(request.session!.destroy).toHaveBeenCalledOnce();
    expect(authService.findPublicUser).not.toHaveBeenCalled();
  });

  it("allows sessions within absolute lifetime", async () => {
    request.session!.userId = user.id;
    request.session!.authSessionCreatedAt = Date.now();

    vi.mocked(authService.findPublicUser).mockResolvedValue(user);

    await expect(
      guard.canActivate(context()),
    ).resolves.toBe(true);
  });

  it("allows authenticated users and attaches their identity", async () => {
    request.session!.userId = user.id;
    request.session!.authSessionCreatedAt = Date.now();

    vi.mocked(authService.findPublicUser).mockResolvedValue(user);

    await expect(guard.canActivate(context())).resolves.toBe(true);

    expect(request.user).toEqual({
      ...user,
      permissions: permissionsForRole("ADMIN"),
    });
  });

  it("rejects revoked sessions", async () => {
    request.session!.userId = user.id;
    request.session!.userSessionId = "session-db-id";
    request.session!.authSessionCreatedAt = Date.now();
    request.session!.destroy = vi.fn((callback) => callback(null));

    vi.mocked(authService.findPublicUser).mockResolvedValue(user);
    vi.mocked(security.validateSession).mockResolvedValue(false);

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(request.session!.destroy).toHaveBeenCalledOnce();
  });

  it("rejects suspended accounts", async () => {
    request.session!.userId = user.id;
    request.session!.authSessionCreatedAt = Date.now();
    request.session!.destroy = vi.fn((callback) => callback(null));

    vi.mocked(authService.findPublicUser).mockResolvedValue({
      ...user,
      status: "SUSPENDED",
    });

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

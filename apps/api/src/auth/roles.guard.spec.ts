import {
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { RolesGuard } from "./roles.guard.js";
import type { AuthenticatedRequest } from "./authenticated-request.js";
import type { AuthenticatedUser } from "./authenticated-user.js";

function createUser(
  role: AuthenticatedUser["role"],
): AuthenticatedUser {
  return {
    id: `${role.toLowerCase()}-id`,
    email: `${role.toLowerCase()}@example.com`,
    role,
    status: "ACTIVE",
    email_verified_at: null,
    created_at: new Date(),
    permissions: [],
  };
}

function createContext(user?: AuthenticatedRequest["user"]) {
  const handler = vi.fn();
  const controller = vi.fn();

  const request = { user };

  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  };

  return { context, handler, controller };
}

describe("RolesGuard", () => {
  it("allows routes without role metadata", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext();

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("allows ADMIN on ADMIN-only routes", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(["ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext(createUser("ADMIN"));

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("lets SUPER_ADMIN satisfy ADMIN-only routes", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(["ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext(createUser("SUPER_ADMIN"));

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("rejects CUSTOMER on ADMIN-only routes", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(["ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext(createUser("CUSTOMER"));

    expect(() => guard.canActivate(context as never)).toThrow(
      ForbiddenException,
    );
  });

  it("rejects ADMIN on SUPER_ADMIN-only routes", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(["SUPER_ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext(createUser("ADMIN"));

    expect(() => guard.canActivate(context as never)).toThrow(
      ForbiddenException,
    );
  });

  it("rejects anonymous requests on role-protected routes", () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(["ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext();

    expect(() => guard.canActivate(context as never)).toThrow(
      UnauthorizedException,
    );
  });

  it("supports multiple allowed roles", () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValue(["CUSTOMER", "ADMIN"]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const { context } = createContext(createUser("CUSTOMER"));

    expect(guard.canActivate(context as never)).toBe(true);
  });
});

import {
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { PermissionsGuard } from "./permissions.guard.js";
import { permissionsForRole } from "./permissions.js";
import type { AuthenticatedRequest } from "./authenticated-request.js";
import type {
  AuthenticatedUser,
  UserRole,
} from "./authenticated-user.js";

function createUser(role: UserRole): AuthenticatedUser {
  return {
    id: `${role.toLowerCase()}-id`,
    email: `${role.toLowerCase()}@example.com`,
    role,
    status: "ACTIVE",
    email_verified_at: null,
    created_at: new Date(),
    permissions: permissionsForRole(role),
  };
}

function createContext(user?: AuthenticatedRequest["user"]) {
  const request = { user };

  return {
    getHandler: () => vi.fn(),
    getClass: () => vi.fn(),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  };
}

function guardWith(required: string[] | undefined) {
  const reflector = {
    getAllAndOverride: vi.fn().mockReturnValue(required),
  } as unknown as Reflector;

  return new PermissionsGuard(reflector);
}

describe("PermissionsGuard", () => {
  it("allows routes without permission metadata", () => {
    const guard = guardWith(undefined);
    const context = createContext();

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("allows a role that holds the required permission", () => {
    const guard = guardWith(["customers:read"]);
    const context = createContext(createUser("SUPPORT"));

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("rejects a staff role without the required permission", () => {
    const guard = guardWith(["wallets:manage"]);
    const context = createContext(createUser("SUPPORT"));

    expect(() => guard.canActivate(context as never)).toThrow(
      ForbiddenException,
    );
  });

  it("requires every listed permission", () => {
    const guard = guardWith(["customers:manage", "transactions:manage"]);
    const context = createContext(createUser("SUPPORT"));

    expect(() => guard.canActivate(context as never)).toThrow(
      ForbiddenException,
    );
  });

  it("gives auditors read-only access only", () => {
    expect(
      guardWith(["audit:read"]).canActivate(
        createContext(createUser("AUDITOR")) as never,
      ),
    ).toBe(true);

    expect(() =>
      guardWith(["customers:manage"]).canActivate(
        createContext(createUser("AUDITOR")) as never,
      ),
    ).toThrow(ForbiddenException);
  });

  it("lets super admins satisfy any permission", () => {
    const guard = guardWith(["roles:manage", "settings:manage"]);
    const context = createContext(createUser("SUPER_ADMIN"));

    expect(guard.canActivate(context as never)).toBe(true);
  });

  it("rejects anonymous requests", () => {
    const guard = guardWith(["customers:read"]);
    const context = createContext();

    expect(() => guard.canActivate(context as never)).toThrow(
      UnauthorizedException,
    );
  });
});
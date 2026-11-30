
import {
  ForbiddenException,
  type ExecutionContext,
} from "@nestjs/common";
import { beforeEach, describe, expect, it } from "vitest";
import { CsrfGuard } from "./csrf.guard.js";

describe("CsrfGuard", () => {
  let guard: CsrfGuard;

  const request = {
    headers: {
      origin: "http://127.0.0.1:5173",
      "x-csrf-token": "valid-token",
    },
    session: {
      csrfToken: "valid-token",
    },
  };

  const context = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    guard = new CsrfGuard();
    request.headers.origin = "http://127.0.0.1:5173";
    request.headers["x-csrf-token"] = "valid-token";
    request.session.csrfToken = "valid-token";
  });

  it("allows valid origin and CSRF token", () => {
    expect(guard.canActivate(context())).toBe(true);
  });

  it("rejects invalid origin", () => {
    request.headers.origin = "https://attacker.example";

    expect(() => guard.canActivate(context())).toThrow(
      ForbiddenException,
    );
  });

  it("rejects missing origin", () => {
    request.headers.origin = undefined as unknown as string;

    expect(() => guard.canActivate(context())).toThrow(
      ForbiddenException,
    );
  });

  it("rejects invalid CSRF token", () => {
    request.headers["x-csrf-token"] = "invalid-token";

    expect(() => guard.canActivate(context())).toThrow(
      ForbiddenException,
    );
  });

  it("rejects missing CSRF token", () => {
    request.headers["x-csrf-token"] = undefined as unknown as string;

    expect(() => guard.canActivate(context())).toThrow(
      ForbiddenException,
    );
  });
});

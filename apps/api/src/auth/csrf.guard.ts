import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const allowedOrigin = new URL(
      process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
    ).origin;

    const requestOrigin = request.headers.origin;

    if (
      typeof requestOrigin !== "string" ||
      requestOrigin !== allowedOrigin
    ) {
      throw new ForbiddenException("Invalid request origin");
    }

    const expected = request.session?.csrfToken;
    const supplied = request.headers["x-csrf-token"];

    if (
      !expected ||
      typeof supplied !== "string" ||
      expected.length !== supplied.length
    ) {
      throw new ForbiddenException("Invalid CSRF token");
    }

    const valid = timingSafeEqual(
      Buffer.from(expected, "utf8"),
      Buffer.from(supplied, "utf8"),
    );

    if (!valid) {
      throw new ForbiddenException("Invalid CSRF token");
    }

    return true;
  }
}

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import type { Response } from "express";
import { Observable } from "rxjs";

@Injectable()
export class NoCacheInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const response = context
      .switchToHttp()
      .getResponse<Response>();

    response.setHeader(
      "Cache-Control",
      "private, no-store, no-cache, must-revalidate",
    );

    response.setHeader("Pragma", "no-cache");
    response.setHeader("Expires", "0");

    return next.handle();
  }
}

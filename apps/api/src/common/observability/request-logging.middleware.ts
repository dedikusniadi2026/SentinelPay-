import type { NextFunction, Request, RequestHandler, Response } from "express";
import { randomUUID } from "node:crypto";

import type { JsonLogger } from "./json-logger.js";
import { metrics } from "./metrics.js";
import { runWithRequestId } from "./request-context.js";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const SILENT_PATHS = new Set(["/api/v1/health/live", "/api/v1/health/ready"]);

function requestIdFrom(request: Request): string {
  const header = request.header("x-request-id");
  return header && REQUEST_ID_PATTERN.test(header)
    ? header
    : randomUUID();
}

export function requestLoggingMiddleware(
  logger: JsonLogger,
): RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    const requestId = requestIdFrom(request);
    const startedAt = process.hrtime.bigint();
    const path = request.originalUrl.split("?")[0] ?? request.path;

    response.setHeader("X-Request-Id", requestId);
    metrics.started();

    let finished = false;

    const complete = () => {
      if (finished) return;
      finished = true;

      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      metrics.finished(request.method, response.statusCode, durationMs);

      if (SILENT_PATHS.has(path)) return;

      logger.log(
        `${request.method} ${path} ${response.statusCode} ${Math.round(durationMs)}ms`,
        "HTTP",
      );

      if (durationMs > 1000) {
        logger.warn(
          `Slow request ${request.method} ${path} took ${Math.round(durationMs)}ms`,
          "HTTP",
        );
      }
    };

    response.on("finish", complete);
    response.on("close", complete);

    runWithRequestId(requestId, next);
  };
}

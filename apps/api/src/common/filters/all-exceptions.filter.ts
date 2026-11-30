import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  type ExceptionFilter,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";

import { currentRequestId } from "../observability/request-context.js";

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
  requestId: string | null;
  code?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = currentRequestId() ?? null;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const body: ErrorBody = {
        statusCode: status,
        message: exception.message,
        error: exception.name,
        requestId,
      };

      if (typeof payload === "string") {
        body.message = payload;
      } else if (typeof payload === "object" && payload !== null) {
        const details = payload as Record<string, unknown>;

        if (typeof details.message === "string") {
          body.message = details.message;
        } else if (Array.isArray(details.message)) {
          body.message = details.message.map(String);
        }

        if (typeof details.error === "string") {
          body.error = details.error;
        }

        if (typeof details.code === "string") {
          body.code = details.code;
        }
      }

      response.status(status).json(body);
      return;
    }

    this.logger.error(
      exception instanceof Error
        ? `${exception.message}`
        : "Unhandled exception",
      exception instanceof Error ? exception.stack : undefined,
      AllExceptionsFilter.name,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: "Internal server error",
      error: "InternalServerError",
      requestId,
    } satisfies ErrorBody);
  }
}

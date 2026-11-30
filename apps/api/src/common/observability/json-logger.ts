import type { LoggerService } from "@nestjs/common";

import { currentRequestId } from "./request-context.js";

type Level = "info" | "warn" | "error" | "debug" | "verbose";

const MAX_MESSAGE_LENGTH = 2000;

function serialize(message: unknown): string {
  if (typeof message === "string") {
    return message.slice(0, MAX_MESSAGE_LENGTH);
  }

  if (message instanceof Error) {
    return message.message.slice(0, MAX_MESSAGE_LENGTH);
  }

  try {
    return JSON.stringify(message).slice(0, MAX_MESSAGE_LENGTH);
  } catch {
    return "[unserializable message]";
  }
}

export class JsonLogger implements LoggerService {
  private readonly enabled: Record<Level, boolean>;

  constructor() {
    const configured = (process.env.LOG_LEVEL ?? "info").toLowerCase();

    this.enabled = {
      error: true,
      warn: true,
      info: configured !== "warn" && configured !== "error",
      debug:
        configured === "debug" || configured === "verbose",
      verbose: configured === "verbose",
    };
  }

  private write(
    level: Level,
    message: unknown,
    context?: string,
    extra?: Record<string, unknown>,
  ): void {
    if (!this.enabled[level]) return;

    const requestId = currentRequestId();
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      context: context ?? null,
      requestId: requestId ?? null,
      message: serialize(message),
      ...extra,
    });

    if (level === "error") {
      process.stderr.write(`${line}\n`);
      return;
    }

    process.stdout.write(`${line}\n`);
  }

  private contextFrom(params: unknown[]): string | undefined {
    const last = params[params.length - 1];
    return typeof last === "string" ? last : undefined;
  }

  log(message: unknown, ...params: unknown[]): void {
    this.write("info", message, this.contextFrom(params));
  }

  warn(message: unknown, ...params: unknown[]): void {
    this.write("warn", message, this.contextFrom(params));
  }

  debug(message: unknown, ...params: unknown[]): void {
    this.write("debug", message, this.contextFrom(params));
  }

  verbose(message: unknown, ...params: unknown[]): void {
    this.write("verbose", message, this.contextFrom(params));
  }

  error(message: unknown, ...params: unknown[]): void {
    const stack = params.find(
      (param): param is string =>
        typeof param === "string" &&
        param.includes("\n") &&
        param !== this.contextFrom(params),
    );

    this.write("error", message, this.contextFrom(params), {
      stack: stack?.slice(0, 4000) ?? null,
    });
  }
}

export const jsonLogger = new JsonLogger();


import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import session from "express-session";
import { createClient } from "redis";
import { RedisStore } from "connect-redis";

import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { jsonLogger } from "./common/observability/json-logger.js";
import { requestLoggingMiddleware } from "./common/observability/request-logging.middleware.js";

export async function configureHttpApp(app: INestApplication) {
  const production = process.env.NODE_ENV === "production";
  const sessionSecret = process.env.SESSION_SECRET;
  const redisUrl = process.env.REDIS_URL;

  if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes");
  }

  if (!redisUrl) {
    throw new Error("REDIS_URL is required");
  }

  const redis = createClient({ url: redisUrl });

  redis.on("error", (error: Error) => {
    console.error("Redis connection error:", error.message);
  });

  await redis.connect();

  app.setGlobalPrefix("api/v1");

  if (process.env.TRUST_PROXY === "true") {
    app.getHttpAdapter().getInstance().set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(requestLoggingMiddleware(jsonLogger));
  app.useGlobalFilters(new AllExceptionsFilter());

  const allowedOrigins = (
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "X-Device-Id"],
    exposedHeaders: ["Content-Disposition", "X-Request-Id"],
  });

  app.use(
    session({
      name: production ? "__Host-sentinel.sid" : "sentinel.sid",
      secret: sessionSecret,
      store: new RedisStore({
        client: redis,
        prefix: "sentinel:sess:",
        ttl: 1800,
      }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: production,
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 60 * 1000,
      },
    }),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  return {
    close: () => redis.destroy(),
  };
}

import dotenv from "dotenv";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { configureHttpApp } from "./configure-http-app.js";
import { configureSwagger } from "./config/swagger.config.js";
import { jsonLogger } from "./common/observability/json-logger.js";

dotenv.config({ path: "../../.env" });

async function bootstrap() {
  const production = process.env.NODE_ENV === "production";

  const app = await NestFactory.create(AppModule, {
    logger: jsonLogger,
  });

  const sessionStore = await configureHttpApp(app);

  if (production) {
    app.getHttpAdapter()
      .getInstance()
      .set("trust proxy", 1);
  }

  const docsEnabled =
    process.env.ENABLE_API_DOCS === "true" ||
    (!production && process.env.ENABLE_API_DOCS !== "false");

  if (docsEnabled) {
    configureSwagger(app);
  }

  app.getHttpServer().on("close", sessionStore.close);

  await app.listen(
    Number(process.env.API_PORT ?? 3000),
    production ? "0.0.0.0" : "127.0.0.1",
  );
}

bootstrap();
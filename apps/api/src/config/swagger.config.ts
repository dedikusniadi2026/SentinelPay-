import { INestApplication } from "@nestjs/common";
import {
  DocumentBuilder,
  SwaggerModule,
} from "@nestjs/swagger";

export function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle("SentinelPay API")
    .setDescription(
      [
        "Secure Fintech Platform API.",
        "",
        "Authentication uses server-side sessions.",
        "The session cookie is HttpOnly.",
        "",
        "For protected endpoints:",
        "1. Register or login using the authentication endpoints.",
        "2. The browser will retain the session cookie.",
        "3. Retrieve a CSRF token from GET /api/v1/auth/csrf.",
        "4. Supply the token using X-CSRF-Token for protected state-changing requests.",
      ].join("\n"),
    )
    .setVersion("1.0.0")
    .addCookieAuth(
      "sentinel.sid",
      {
        type: "apiKey",
        in: "cookie",
        description: "HttpOnly server-side session cookie",
      },
      "session-cookie",
    )
    .addApiKey(
      {
        type: "apiKey",
        in: "header",
        name: "X-CSRF-Token",
        description: "CSRF token obtained from GET /api/v1/auth/csrf",
      },
      "csrf-token",
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup("docs", app, document, {
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true,
      filter: true,
      docExpansion: "list",
      tagsSorter: "alpha",
      operationsSorter: "alpha",
    },
    customSiteTitle: "SentinelPay API Documentation",
  });
}
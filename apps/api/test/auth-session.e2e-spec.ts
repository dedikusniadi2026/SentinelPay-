
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types.js";
import { AppModule } from "../src/app.module.js";
import { configureHttpApp } from "../src/configure-http-app.js";
import { useTestDatabase } from "./test-database.js";

dotenv.config({ path: "../../.env" });
useTestDatabase();

describe("Auth Session Lifecycle (e2e)", () => {
  let app: INestApplication<App>;
 let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;
  let email: string;

  const password = `SentinelPay-E2E-${randomUUID()}!`;
  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  const cookieName =
    process.env.NODE_ENV === "production"
      ? "__Host-sentinel.sid"
      : "sentinel.sid";

  function getCookiePair(
  setCookie: string | string[] | undefined,
): string {
  const cookies = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];

  const cookie = cookies.find((value) =>
    value.startsWith(`${cookieName}=`),
  );

  if (!cookie) {
    throw new Error("Session cookie not found in response");
  }

  return cookie.split(";")[0];
}

  beforeAll(async () => {
    email = `sentinel-e2e-${randomUUID()}@example.com`;

    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required for E2E tests");
    }

    cleanupPool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });

    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    const sessionStore = await configureHttpApp(app);
    app.setGlobalPrefix("api/v1");
    closeRedis = sessionStore.close;

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (cleanupPool) {
      await cleanupPool.query(
        "DELETE FROM users WHERE email = $1",
        [email],
      );

      await cleanupPool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("should enforce the complete session security lifecycle", async () => {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    const initialCsrfToken = csrfResponse.body.csrfToken;

    expect(csrfResponse.headers["cache-control"]).toBe(
      "private, no-store, no-cache, must-revalidate",
    );

    expect(initialCsrfToken).toEqual(expect.any(String));

    const registerResponse = await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrfToken)
      .send({
        email,
        password,
      })
      .expect(201);


    const preLoginCookie = getCookiePair(
      registerResponse.headers["set-cookie"],
    );

    const loginResponse = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrfToken)
      .send({
        email,
        password,
      })
      .expect(200);

    expect(loginResponse.body).toHaveProperty("user");
    expect(loginResponse.body.csrfToken).toEqual(
      expect.any(String),
    );

    const authenticatedCookie = getCookiePair(
      loginResponse.headers["set-cookie"],
    );

    expect(authenticatedCookie).not.toBe(preLoginCookie);

   const meResponse = await agent
  .get("/api/v1/auth/me")
  .expect(200);

    expect(meResponse.headers["cache-control"]).toBe(
      "private, no-store, no-cache, must-revalidate",
    );

    const securityEvents = await agent
      .get("/api/v1/auth/security-events")
      .expect(200);

    expect(securityEvents.headers["cache-control"]).toBe(
      "private, no-store, no-cache, must-revalidate",
    );
    expect(securityEvents.body.page).toBe(1);
    expect(securityEvents.body.pageSize).toBe(25);
    expect(
      securityEvents.body.items.some(
        (event: { eventType: string }) =>
          event.eventType === "LOGIN_SUCCESS",
      ),
    ).toBe(true);
    expect(securityEvents.body.items[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        eventType: expect.any(String),
        createdAt: expect.any(String),
      }),
    );
    expect(securityEvents.body.items[0]).not.toHaveProperty("userId");

    await agent
      .post("/api/v1/auth/logout")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginResponse.body.csrfToken)
      .expect(204);

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", authenticatedCookie)
      .expect(401);
  });

  it("rejects unauthenticated security history requests", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/auth/security-events")
      .expect(401);
  });
});

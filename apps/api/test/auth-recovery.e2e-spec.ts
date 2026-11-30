import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types.js";

import { AppModule } from "../src/app.module.js";
import { configureHttpApp } from "../src/configure-http-app.js";
import { useTestDatabase } from "./test-database.js";

dotenv.config({ path: "../../.env" });
useTestDatabase();

describe("Auth recovery (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;

  const password = `SentinelPay-Original-${randomUUID()}!`;
  const nextPassword = `SentinelPay-Rotated-${randomUUID()}!`;
  const email = `recovery-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  async function csrf(agent: ReturnType<typeof request.agent>) {
    const response = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    return response.body.csrfToken as string;
  }

  beforeAll(async () => {
    process.env.AUTH_DEBUG_TOKENS = "true";

    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    const sessionStore = await configureHttpApp(app);
    closeRedis = sessionStore.close;

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (closeRedis) {
      closeRedis();
    }
  });

  it("verifies email, resets password and revokes prior sessions", async () => {
    const agent = request.agent(app.getHttpServer());
    const token = await csrf(agent);

    const register = await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", token)
      .send({ email, password })
      .expect(201);

    expect(register.body.verificationToken).toEqual(
      expect.any(String),
    );

    await agent
      .post("/api/v1/auth/verify-email")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", token)
      .send({ token: register.body.verificationToken })
      .expect(200);

    const login = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", token)
      .send({ email, password })
      .expect(200);

    const sessionToken = login.body.csrfToken as string;

    const me = await agent.get("/api/v1/auth/me").expect(200);

    expect(me.body.user.email_verified_at).not.toBeNull();

    const alreadyVerified = await agent
      .post("/api/v1/auth/email-verification")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", sessionToken)
      .expect(202);

    expect(alreadyVerified.body.alreadyVerified).toBe(true);

    const forgot = await agent
      .post("/api/v1/auth/forgot-password")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", sessionToken)
      .send({ email })
      .expect(202);

    expect(forgot.body.resetToken).toEqual(expect.any(String));

    const unknown = await agent
      .post("/api/v1/auth/forgot-password")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", sessionToken)
      .send({ email: `unknown-${randomUUID()}@example.com` })
      .expect(202);

    expect(unknown.body.resetToken).toBeUndefined();
    expect(unknown.body.message).toBe(forgot.body.message);

    await agent
      .post("/api/v1/auth/reset-password")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", sessionToken)
      .send({ token: forgot.body.resetToken, password: "short" })
      .expect(400);

    await agent
      .post("/api/v1/auth/reset-password")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", sessionToken)
      .send({
        token: forgot.body.resetToken,
        password: nextPassword,
      })
      .expect(200);

    await agent.get("/api/v1/auth/me").expect(401);

    const fresh = request.agent(app.getHttpServer());
    const freshToken = await csrf(fresh);

    await fresh
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", freshToken)
      .send({ email, password })
      .expect(401);

    await fresh
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", freshToken)
      .send({ email, password: nextPassword })
      .expect(200);

    const reuseAgent = request.agent(app.getHttpServer());
    const reuseToken = await csrf(reuseAgent);

    await reuseAgent
      .post("/api/v1/auth/reset-password")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", reuseToken)
      .send({
        token: forgot.body.resetToken,
        password: nextPassword,
      })
      .expect(400);
  });
});

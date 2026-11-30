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

describe("Profile email change security (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;

  const password = `SentinelPay-Profile-${randomUUID()}!`;
  const email = `profile-${randomUUID()}@example.com`;
  const nextEmail = `profile-next-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  beforeAll(async () => {
    cleanupPool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });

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

    if (cleanupPool) {
      await cleanupPool.query("DELETE FROM users WHERE email = $1", [
        nextEmail,
      ]);
      await cleanupPool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  async function csrf(agent: ReturnType<typeof request.agent>) {
    const response = await agent.get("/api/v1/auth/csrf").expect(200);
    return response.body.csrfToken as string;
  }

  it("requires the password, clears verification and revokes other sessions", async () => {
    const agent = request.agent(app.getHttpServer());
    const initialCsrf = await csrf(agent);

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrf)
      .send({ email, password })
      .expect(201);

    const login = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrf)
      .send({ email, password })
      .expect(200);

    const userId = login.body.user.id as string;
    const loginCsrf = login.body.csrfToken as string;

    const otherAgent = request.agent(app.getHttpServer());
    const otherCsrf = await csrf(otherAgent);

    await otherAgent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", otherCsrf)
      .send({ email, password })
      .expect(200);

    await agent
      .patch("/api/v1/users/me")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginCsrf)
      .send({ email: nextEmail })
      .expect(401);

    await agent
      .patch("/api/v1/users/me")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginCsrf)
      .send({ email: nextEmail, currentPassword: "wrong-password" })
      .expect(401);

    const update = await agent
      .patch("/api/v1/users/me")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginCsrf)
      .send({ email: nextEmail, currentPassword: password })
      .expect(200);

    expect(update.body.user.email).toBe(nextEmail);
    expect(update.body.user.email_verified_at).toBeNull();

    const verification = await cleanupPool.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM email_verification_tokens
       WHERE user_id = $1 AND used_at IS NULL`,
      [userId],
    );

    expect(verification.rows[0].count).toBeGreaterThan(0);

    await agent.get("/api/v1/auth/me").expect(200);
    await otherAgent.get("/api/v1/auth/me").expect(401);
  });
});

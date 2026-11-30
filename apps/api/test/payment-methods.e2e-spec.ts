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

describe("Payment methods (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;

  const password = `SentinelPay-PM-${randomUUID()}!`;
  const ownerEmail = `pm-owner-${randomUUID()}@example.com`;
  const otherEmail = `pm-other-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  interface TestSession {
    agent: ReturnType<typeof request.agent>;
    csrfToken: string;
    userId: string;
  }

  async function registerAndLogin(email: string): Promise<TestSession> {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent.get("/api/v1/auth/csrf").expect(200);
    const initialToken = csrfResponse.body.csrfToken as string;

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialToken)
      .send({ email, password })
      .expect(201);

    const loginResponse = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialToken)
      .send({ email, password })
      .expect(200);

    const me = await agent.get("/api/v1/users/me").expect(200);

    return {
      agent,
      csrfToken: loginResponse.body.csrfToken as string,
      userId: me.body.user.id,
    };
  }

  beforeAll(async () => {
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
    closeRedis = sessionStore.close;

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (cleanupPool) {
      await cleanupPool.query(
        "DELETE FROM users WHERE email = ANY($1::varchar[])",
        [[ownerEmail, otherEmail]],
      );

      await cleanupPool.end();
    }

    if (closeRedis) {
      closeRedis();
    }
  });

  it("rejects unauthenticated access", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/payment-methods")
      .expect(401);
  });

  let owner: TestSession;

  it("rejects create requests without a CSRF token", async () => {
    owner = await registerAndLogin(ownerEmail);

    await owner.agent
      .post("/api/v1/payment-methods")
      .set("Origin", webOrigin)
      .send({
        kind: "BANK_ACCOUNT",
        label: "Salary account",
        institution: "BCA",
        accountLast4: "1234",
        currency: "IDR",
      })
      .expect(403);
  });

  it("validates the last four digits server-side", async () => {
    await owner.agent
      .post("/api/v1/payment-methods")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({
        kind: "CARD",
        label: "Main card",
        institution: "Visa",
        accountLast4: "12ab",
        currency: "IDR",
      })
      .expect(400);
  });

  let methodId = "";

  it("creates and lists a payment method for its owner", async () => {
    const created = await owner.agent
      .post("/api/v1/payment-methods")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({
        kind: "BANK_ACCOUNT",
        label: "Salary account",
        institution: "Bank Central Asia",
        accountLast4: "1234",
        currency: "IDR",
      })
      .expect(201);

    expect(created.body.accountLast4).toBe("1234");
    expect(created.body.status).toBe("ACTIVE");
    expect(created.body.userId).toBeUndefined();
    methodId = created.body.id;

    const list = await owner.agent
      .get("/api/v1/payment-methods")
      .expect(200);

    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(methodId);

    const audit = await cleanupPool.query(
      `SELECT action, target_type, target_id
       FROM audit_logs
       WHERE actor_user_id = $1 AND action = 'PAYMENT_METHOD_ADDED'`,
      [owner.userId],
    );

    expect(audit.rowCount).toBe(1);
    expect(audit.rows[0].target_id).toBe(methodId);
    expect(audit.rows[0].target_type).toBe("PAYMENT_METHOD");
  });

  it("does not expose another user's payment methods", async () => {
    const other = await registerAndLogin(otherEmail);

    const list = await other.agent
      .get("/api/v1/payment-methods")
      .expect(200);

    expect(list.body).toHaveLength(0);

    await other.agent
      .delete(`/api/v1/payment-methods/${methodId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", other.csrfToken)
      .expect(404);
  });

  it("soft-deletes the payment method for its owner", async () => {
    await owner.agent
      .delete(`/api/v1/payment-methods/${methodId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", owner.csrfToken)
      .expect(204);

    const list = await owner.agent
      .get("/api/v1/payment-methods")
      .expect(200);

    expect(list.body).toHaveLength(0);

    const removed = await cleanupPool.query(
      "SELECT status FROM payment_methods WHERE id = $1",
      [methodId],
    );

    expect(removed.rows[0].status).toBe("REMOVED");
  });
});

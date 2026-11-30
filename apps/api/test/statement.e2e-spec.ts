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

describe("Customer statements (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const password = `SentinelPay-Statement-${randomUUID()}!`;
  const customerEmail = `statement-customer-${randomUUID()}@example.com`;
  const otherEmail = `statement-other-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let customerReference: string;
  let otherReference: string;

  async function registerAndLogin(email: string) {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfResponse.body.csrfToken)
      .send({ email, password })
      .expect(201);

    const loginResponse = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfResponse.body.csrfToken)
      .send({ email, password })
      .expect(200);

    return {
      agent,
      csrfToken: loginResponse.body.csrfToken as string,
    };
  }

  async function fundCustomer(email: string) {
    const session = await registerAndLogin(email);
    const agent = session.agent as ReturnType<typeof request.agent>;
    const csrfToken = session.csrfToken as string;

    const wallet = await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ name: "Statement Wallet", currency: "IDR" })
      .expect(201);

    const deposit = await agent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({
        walletId: wallet.body.id,
        amount: "25000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    return {
      agent,
      csrfToken,
      reference: deposit.body.reference as string,
    };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required for E2E tests");
    }

    pool = new Pool({ connectionString: process.env.DATABASE_URL });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    const sessionStore = await configureHttpApp(app);
    closeRedis = sessionStore.close;

    await app.init();

    const customer = await fundCustomer(customerEmail);
    customerAgent = customer.agent;
    customerCsrf = customer.csrfToken;
    customerReference = customer.reference;

    const other = await fundCustomer(otherEmail);
    otherReference = other.reference;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (pool) {
      await pool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("downloads an ownership-scoped CSV statement", async () => {
    const response = await customerAgent
      .get("/api/v1/transactions/statement")
      .expect(200);

    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toMatch(
      /^attachment; filename="sentinelpay-statement_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv"$/,
    );

    const csv = response.text;

    expect(csv).toContain(
      "Date,Reference,Type,Status,From wallet,To wallet,Amount,Fee,Currency,Description",
    );
    expect(csv).toContain(customerReference);
    expect(csv).toContain("DEPOSIT");
    expect(csv).not.toContain(otherReference);
  });

  it("honours explicit date ranges", async () => {
    const today = new Date().toISOString().slice(0, 10);

    const response = await customerAgent
      .get("/api/v1/transactions/statement")
      .query({ dateFrom: today, dateTo: today })
      .expect(200);

    expect(response.text).toContain(customerReference);
    expect(response.headers["content-disposition"]).toContain(
      `sentinelpay-statement_${today}_${today}.csv`,
    );
  });

  it("rejects invalid ranges and calendar dates", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000)
      .toISOString()
      .slice(0, 10);

    await customerAgent
      .get("/api/v1/transactions/statement")
      .query({ dateFrom: tomorrow, dateTo: today })
      .expect(400);

    await customerAgent
      .get("/api/v1/transactions/statement")
      .query({ dateFrom: "2026-02-30", dateTo: today })
      .expect(400);

    await customerAgent
      .get("/api/v1/transactions/statement")
      .query({ dateFrom: "2024-01-01", dateTo: "2025-06-01" })
      .expect(400);
  });

  it("requires an authenticated session", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/transactions/statement")
      .expect(401);
  });
});

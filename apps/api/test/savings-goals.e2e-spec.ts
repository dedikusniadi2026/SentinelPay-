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

describe("Savings goals (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const password = `SentinelPay-Goals-${randomUUID()}!`;
  const customerEmail = `goals-customer-${randomUUID()}@example.com`;
  const otherEmail = `goals-other-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let otherAgent: ReturnType<typeof request.agent>;
  let otherCsrf: string;
  let dailyWalletId: string;

  async function registerAndLogin(email: string) {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent.get("/api/v1/auth/csrf").expect(200);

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

    const customer = await registerAndLogin(customerEmail);
    customerAgent = customer.agent;
    customerCsrf = customer.csrfToken;

    const other = await registerAndLogin(otherEmail);
    otherAgent = other.agent;
    otherCsrf = other.csrfToken;

    const wallet = await customerAgent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ name: "Daily Wallet", currency: "IDR" })
      .expect(201);

    dailyWalletId = wallet.body.id;

    await customerAgent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId: dailyWalletId,
        amount: "100000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (pool) {
      await pool.query(
        `
          DELETE FROM savings_goals
          WHERE user_id IN (SELECT id FROM users WHERE email = $1)
        `,
        [customerEmail],
      );
      await pool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("creates a goal with a dedicated wallet and settles real contributions", async () => {
    const created = await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Emergency fund",
        targetAmount: "500000.00",
        currency: "IDR",
        targetDate: "2027-12-31",
      })
      .expect(201);

    const goalId = created.body.id as string;
    const goalWalletId = created.body.walletId as string;

    expect(created.body.balance).toBe("0.00");
    expect(created.body.status).toBe("ACTIVE");
    expect(created.body.targetDate).toBe("2027-12-31");

    const wallets = await customerAgent.get("/api/v1/wallets").expect(200);
    const goalWallet = wallets.body.find(
      (wallet: { id: string }) => wallet.id === goalWalletId,
    );

    expect(goalWallet.name).toBe("Emergency fund");
    expect(goalWallet.balance).toBe("0.00");

    const contributed = await customerAgent
      .post(`/api/v1/savings-goals/${goalId}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        fromWalletId: dailyWalletId,
        amount: "25000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    expect(contributed.body.type).toBe("TRANSFER");
    expect(contributed.body.toWalletId).toBe(goalWalletId);

    const afterContribution = await customerAgent
      .get(`/api/v1/savings-goals/${goalId}`)
      .expect(200);

    expect(afterContribution.body.balance).toBe("25000.00");

    const dailyAfterContribution = await customerAgent
      .get(`/api/v1/wallets/${dailyWalletId}`)
      .expect(200);

    expect(dailyAfterContribution.body.balance).toBe("75000.00");

    const idempotencyKey = randomUUID();

    const duplicateFirst = await customerAgent
      .post(`/api/v1/savings-goals/${goalId}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        fromWalletId: dailyWalletId,
        amount: "1000.00",
        idempotencyKey,
      })
      .expect(201);

    const duplicateSecond = await customerAgent
      .post(`/api/v1/savings-goals/${goalId}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        fromWalletId: dailyWalletId,
        amount: "1000.00",
        idempotencyKey,
      })
      .expect(201);

    expect(duplicateSecond.body.id).toBe(duplicateFirst.body.id);

    const afterDuplicate = await customerAgent
      .get(`/api/v1/savings-goals/${goalId}`)
      .expect(200);

    expect(afterDuplicate.body.balance).toBe("26000.00");

    await customerAgent
      .post(`/api/v1/savings-goals/${goalId}/withdrawals`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        toWalletId: dailyWalletId,
        amount: "5000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    const afterWithdrawal = await customerAgent
      .get(`/api/v1/savings-goals/${goalId}`)
      .expect(200);

    expect(afterWithdrawal.body.balance).toBe("21000.00");

    const updated = await customerAgent
      .patch(`/api/v1/savings-goals/${goalId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Rainy day fund",
        targetAmount: "600000.00",
        targetDate: null,
      })
      .expect(200);

    expect(updated.body.name).toBe("Rainy day fund");
    expect(updated.body.targetAmount).toBe("600000.00");
    expect(updated.body.targetDate).toBeNull();

    const renamedWallet = await customerAgent
      .get(`/api/v1/wallets/${goalWalletId}`)
      .expect(200);

    expect(renamedWallet.body.name).toBe("Rainy day fund");

    await customerAgent
      .delete(`/api/v1/savings-goals/${goalId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .expect(409);

    await customerAgent
      .post(`/api/v1/savings-goals/${goalId}/withdrawals`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        toWalletId: dailyWalletId,
        amount: "21000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    await customerAgent
      .delete(`/api/v1/savings-goals/${goalId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .expect(204);

    const list = await customerAgent
      .get("/api/v1/savings-goals")
      .expect(200);

    expect(
      list.body.some((goal: { id: string }) => goal.id === goalId),
    ).toBe(false);

    const closedWallet = await customerAgent
      .get(`/api/v1/wallets/${goalWalletId}`)
      .expect(200);

    expect(closedWallet.body.status).toBe("CLOSED");
    expect(closedWallet.body.balance).toBe("0.00");

    const completed = await customerAgent
      .get(`/api/v1/transactions?type=TRANSFER&pageSize=20`)
      .expect(200);

    expect(completed.body.total).toBeGreaterThanOrEqual(3);
    expect(
      completed.body.items.every(
        (item: { type: string }) => item.type === "TRANSFER",
      ),
    ).toBe(true);
  });

  it("validates goal input and rejects mismatched funding", async () => {
    await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Past goal",
        targetAmount: "1000.00",
        currency: "IDR",
        targetDate: "2020-01-01",
      })
      .expect(400);

    await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Zero goal",
        targetAmount: "0.00",
        currency: "IDR",
      })
      .expect(400);

    await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Bad currency",
        targetAmount: "1000.00",
        currency: "EUR",
      })
      .expect(400);

    const usdWallet = await customerAgent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ name: "USD Wallet", currency: "USD" })
      .expect(201);

    const usdGoal = await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "USD goal",
        targetAmount: "500.00",
        currency: "USD",
      })
      .expect(201);

    await customerAgent
      .post(`/api/v1/savings-goals/${usdGoal.body.id}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        fromWalletId: dailyWalletId,
        amount: "100.00",
        idempotencyKey: randomUUID(),
      })
      .expect(400);

    await customerAgent
      .post(`/api/v1/savings-goals/${usdGoal.body.id}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        fromWalletId: usdWallet.body.id,
        amount: "100.00",
        idempotencyKey: randomUUID(),
      })
      .expect(400);

    await customerAgent
      .patch(`/api/v1/savings-goals/${usdGoal.body.id}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({})
      .expect(400);

    const missing = await customerAgent
      .get(`/api/v1/savings-goals/${randomUUID()}`)
      .expect(404);

    expect(missing.body.message).toBeDefined();
  });

  it("keeps goals scoped to their owner", async () => {
    const goal = await customerAgent
      .post("/api/v1/savings-goals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        name: "Private goal",
        targetAmount: "1000.00",
        currency: "IDR",
      })
      .expect(201);

    await otherAgent
      .get(`/api/v1/savings-goals/${goal.body.id}`)
      .expect(404);

    await otherAgent
      .post(`/api/v1/savings-goals/${goal.body.id}/contributions`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", otherCsrf)
      .send({
        fromWalletId: dailyWalletId,
        amount: "10.00",
        idempotencyKey: randomUUID(),
      })
      .expect(404);

    await otherAgent
      .delete(`/api/v1/savings-goals/${goal.body.id}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", otherCsrf)
      .expect(404);

    const otherList = await otherAgent
      .get("/api/v1/savings-goals")
      .expect(200);

    expect(otherList.body).toHaveLength(0);
  });
});

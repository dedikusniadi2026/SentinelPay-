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

describe("Transaction lifecycle (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const password = `SentinelPay-TX-${randomUUID()}!`;
  const customerEmail = `tx-customer-${randomUUID()}@example.com`;
  const adminEmail = `tx-admin-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  async function csrf(agent: ReturnType<typeof request.agent>) {
    const response = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    return response.body.csrfToken as string;
  }

  async function signUp(email: string) {
    const agent = request.agent(app.getHttpServer());
    const token = await csrf(agent);

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", token)
      .send({ email, password })
      .expect(201);

    const login = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", token)
      .send({ email, password })
      .expect(200);

    return {
      agent,
      token: login.body.csrfToken as string,
      userId: login.body.user.id as string,
    };
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });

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

    if (pool) {
      await pool.end();
    }

    if (closeRedis) {
      closeRedis();
    }
  });

  it("settles deposits, withdrawals, reversals and admin controls", async () => {
    const customer = await signUp(customerEmail);

    const walletResponse = await customer.agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.token)
      .send({ name: "Lifecycle Wallet", currency: "IDR" })
      .expect(201);

    const walletId = walletResponse.body.id as string;

    expect(walletResponse.body.balance).toBe("0.00");

    const deposit = await customer.agent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.token)
      .send({
        walletId,
        amount: "100000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    expect(deposit.body.type).toBe("DEPOSIT");
    expect(deposit.body.feeAmount).toBe("0.00");

    const withdrawal = await customer.agent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.token)
      .send({
        walletId,
        amount: "10000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    // 0.5% of 10,000 is 50, below the Rp2,500 minimum fee.
    expect(withdrawal.body.type).toBe("WITHDRAWAL");
    expect(withdrawal.body.feeAmount).toBe("2500.00");

    const afterWithdrawal = await customer.agent
      .get(`/api/v1/wallets/${walletId}`)
      .expect(200);

    expect(afterWithdrawal.body.balance).toBe("87500.00");

    const history = await customer.agent
      .get("/api/v1/transactions?pageSize=50")
      .expect(200);

    expect(history.body.total).toBeGreaterThanOrEqual(2);
    expect(
      history.body.items.map(
        (item: { type: string }) => item.type,
      ),
    ).toEqual(
      expect.arrayContaining(["DEPOSIT", "WITHDRAWAL"]),
    );

    const notifications = await customer.agent
      .get("/api/v1/notifications")
      .expect(200);

    const notificationTypes = notifications.body.map(
      (item: { type: string }) => item.type,
    );

    expect(notificationTypes).toEqual(
      expect.arrayContaining([
        "WELCOME",
        "LOGIN",
        "DEPOSIT",
        "WITHDRAWAL",
      ]),
    );

    const preferences = await customer.agent
      .patch("/api/v1/notifications/preferences")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.token)
      .send({ transferInApp: false })
      .expect(200);

    expect(preferences.body.transferInApp).toBe(false);
    expect(preferences.body.securityInApp).toBe(true);

    const admin = await signUp(adminEmail);

    await pool.query(
      "UPDATE users SET role = 'ADMIN' WHERE email = $1",
      [adminEmail],
    );

    const stats = await admin.agent
      .get("/api/v1/admin/stats")
      .expect(200);

    expect(stats.body.totalUsers).toBeGreaterThanOrEqual(2);

    const missingCsrf = await admin.agent
      .post(`/api/v1/admin/transactions/${withdrawal.body.id}/reverse`)
      .set("Origin", webOrigin)
      .expect(403);

    expect(missingCsrf.body.message).toBeDefined();

    const reversal = await admin.agent
      .post(`/api/v1/admin/transactions/${withdrawal.body.id}/reverse`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.token)
      .expect(201);

    expect(reversal.body.type).toBe("REVERSAL");
    expect(reversal.body.originalTransactionId).toBe(
      withdrawal.body.id,
    );

    const originalAfterReversal = await customer.agent
      .get(`/api/v1/transactions/${withdrawal.body.id}`)
      .expect(200);

    expect(originalAfterReversal.body.status).toBe("REVERSED");

    const afterReversal = await customer.agent
      .get(`/api/v1/wallets/${walletId}`)
      .expect(200);

    expect(afterReversal.body.balance).toBe("100000.00");

    const reconciliation = await admin.agent
      .get("/api/v1/admin/reconciliation")
      .expect(200);

    expect(reconciliation.body.unbalancedJournals).toBe(0);
    expect(reconciliation.body.walletMismatches).toBe(0);
    expect(reconciliation.body.totalDebits).toBe(
      reconciliation.body.totalCredits,
    );
    expect(reconciliation.body.balanced).toBe(true);

    const audit = await admin.agent
      .get("/api/v1/admin/audit-logs?action=TRANSACTION_REVERSED")
      .expect(200);

    expect(audit.body.items[0].action).toBe(
      "TRANSACTION_REVERSED",
    );

    await admin.agent
      .patch(`/api/v1/admin/wallets/${walletId}/status`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.token)
      .send({ status: "FROZEN", reason: "Lifecycle check" })
      .expect(200);

    await customer.agent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.token)
      .send({
        walletId,
        amount: "100.00",
        idempotencyKey: randomUUID(),
      })
      .expect(400);

    await admin.agent
      .patch(`/api/v1/admin/wallets/${walletId}/status`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.token)
      .send({ status: "ACTIVE" })
      .expect(200);
  });
});

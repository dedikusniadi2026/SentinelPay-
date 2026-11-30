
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

describe("Transfers PostgreSQL Integration (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;
  let email: string;

  const password = `SentinelPay-E2E-${randomUUID()}!`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  beforeAll(async () => {
    email = `sentinel-transfer-${randomUUID()}@example.com`;

    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required for E2E tests");
    }

    if (!process.env.REDIS_URL) {
      throw new Error("REDIS_URL is required for E2E tests");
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
    try {
      if (app) {
        await app.close();
      }
    } finally {
      if (cleanupPool) {
        await cleanupPool.end();
      }

      if (closeRedis) {
        await closeRedis();
      }
    }
  });

  it("should allow PATCH through CORS preflight", async () => {
  const response = await request(app.getHttpServer())
    .options("/api/v1/wallets/test")
    .set("Origin", webOrigin)
    .set("Access-Control-Request-Method", "PATCH")
    .set(
      "Access-Control-Request-Headers",
      "content-type,x-csrf-token",
    )
    .expect(204);

  expect(response.headers["access-control-allow-origin"])
    .toBe(webOrigin);

  expect(response.headers["access-control-allow-credentials"])
    .toBe("true");

  expect(response.headers["access-control-allow-methods"])
    .toContain("PATCH");

  expect(response.headers["access-control-allow-headers"].toLowerCase())
    .toContain("x-csrf-token");
});

  it("should complete transfers safely with PostgreSQL transactions", async () => {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    const initialCsrfToken = csrfResponse.body.csrfToken;
    expect(initialCsrfToken).toEqual(expect.any(String));

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrfToken)
      .send({ email, password })
      .expect(201);

    const loginResponse = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", initialCsrfToken)
      .send({ email, password })
      .expect(200);

    const userId = loginResponse.body.user.id;
    const csrfToken = loginResponse.body.csrfToken;

    expect(userId).toEqual(expect.any(String));
    expect(csrfToken).toEqual(expect.any(String));

       const sourcePayload = {
      name: "Integration Source",
      currency: "IDR",
    };

    await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .send(sourcePayload)
      .expect(403);

    await agent
      .post("/api/v1/wallets")
      .set("Origin", "https://attacker.example")
      .set("X-CSRF-Token", csrfToken)
      .send(sourcePayload)
      .expect(403);

    const sourceResponse = await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send(sourcePayload)
      .expect(201);

    const destinationResponse = await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({
        name: "Integration Destination",
        currency: "IDR",
      })
      .expect(201);

    const sourceWalletId = sourceResponse.body.id;
    const destinationWalletId = destinationResponse.body.id;

    expect(sourceWalletId).toEqual(expect.any(String));
    expect(destinationWalletId).toEqual(expect.any(String));

    await agent
      .patch(`/api/v1/wallets/${sourceWalletId}`)
      .set("Origin", webOrigin)
      .send({ name: "Unauthorized Update" })
      .expect(403);

    await agent
      .patch(`/api/v1/wallets/${sourceWalletId}`)
      .set("Origin", "https://attacker.example")
      .set("X-CSRF-Token", csrfToken)
      .send({ name: "Unauthorized Update" })
      .expect(403);

    await agent
      .patch(`/api/v1/wallets/${sourceWalletId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ name: "Integration Source Updated" })
      .expect(200);

    expect(sourceWalletId).toEqual(expect.any(String));
    expect(destinationWalletId).toEqual(expect.any(String));

    await agent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({
        walletId: sourceWalletId,
        amount: "1000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    const transferPayload = {
      fromWalletId: sourceWalletId,
      toWalletId: destinationWalletId,
      amount: "100.00",
      idempotencyKey: randomUUID(),
    };

    const transferResponse = await agent
      .post("/api/v1/transfers")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send(transferPayload)
      .expect(201);

    const transferId = transferResponse.body.id;

    expect(transferId).toEqual(expect.any(String));
    expect(transferResponse.body.amount).toBe("100.00");
    expect(transferResponse.body.currency).toBe("IDR");
    expect(transferResponse.body.status).toBe("COMPLETED");

    const retryResponse = await agent
      .post("/api/v1/transfers")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send(transferPayload)
      .expect(201);

    expect(retryResponse.body.id).toBe(transferId);

    await agent
      .post("/api/v1/transfers")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({
        ...transferPayload,
        amount: "999999.00",
        idempotencyKey: randomUUID(),
      })
      .expect(400);

    await agent
      .post("/api/v1/transfers")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({
        ...transferPayload,
        amount: "50.00",
      })
      .expect(409);

    const walletsResponse = await agent
      .get("/api/v1/wallets")
      .expect(200);

    const sourceWallet = walletsResponse.body.find(
      (wallet: { id: string }) => wallet.id === sourceWalletId,
    );

    const destinationWallet = walletsResponse.body.find(
      (wallet: { id: string }) => wallet.id === destinationWalletId,
    );

    expect(walletsResponse.headers["cache-control"]).toBe(
      "private, no-store, no-cache, must-revalidate",
    );

    expect(sourceWallet.balance).toBe("900.00");
    expect(destinationWallet.balance).toBe("100.00");

    const transferCount = await cleanupPool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM transactions
       WHERE user_id = $1
         AND idempotency_key = $2`,
      [userId, transferPayload.idempotencyKey],
    );

    expect(transferCount.rows[0].count).toBe(1);

    const concurrentPayloadA = {
      fromWalletId: sourceWalletId,
      toWalletId: destinationWalletId,
      amount: "600.00",
      idempotencyKey: randomUUID(),
    };

    const concurrentPayloadB = {
      fromWalletId: sourceWalletId,
      toWalletId: destinationWalletId,
      amount: "600.00",
      idempotencyKey: randomUUID(),
    };

    const concurrentResponses = await Promise.all([
      agent
        .post("/api/v1/transfers")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", csrfToken)
        .send(concurrentPayloadA),

      agent
        .post("/api/v1/transfers")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", csrfToken)
        .send(concurrentPayloadB),
    ]);

    const statuses = concurrentResponses
      .map((response) => response.status)
      .sort((a, b) => a - b);

    expect(statuses).toEqual([201, 400]);

    const concurrentWallets = await cleanupPool.query(
      `SELECT id, balance::TEXT AS balance
       FROM wallets
       WHERE id = ANY($1::uuid[])
       ORDER BY id`,
      [[sourceWalletId, destinationWalletId]],
    );

    const balances = new Map(
      concurrentWallets.rows.map((wallet) => [
        wallet.id,
        wallet.balance,
      ]),
    );

    expect(balances.get(sourceWalletId)).toBe("300.00");
    expect(balances.get(destinationWalletId)).toBe("700.00");

    const concurrentTransferCount = await cleanupPool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM transactions
       WHERE user_id = $1
         AND idempotency_key = ANY($2::uuid[])`,
      [
        userId,
        [
          concurrentPayloadA.idempotencyKey,
          concurrentPayloadB.idempotencyKey,
        ],
      ],
    );

    expect(concurrentTransferCount.rows[0].count).toBe(1);

    const sharedIdempotencyKey = randomUUID();

    const idempotentPayload = {
      fromWalletId: sourceWalletId,
      toWalletId: destinationWalletId,
      amount: "50.00",
      idempotencyKey: sharedIdempotencyKey,
    };

    const idempotentResponses = await Promise.all([
      agent
        .post("/api/v1/transfers")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", csrfToken)
        .send(idempotentPayload),

      agent
        .post("/api/v1/transfers")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", csrfToken)
        .send(idempotentPayload),
    ]);

    expect(
      idempotentResponses.map((response) => response.status),
    ).toEqual([201, 201]);

    const firstTransferId = idempotentResponses[0].body.id;
    const secondTransferId = idempotentResponses[1].body.id;

    expect(firstTransferId).toEqual(expect.any(String));
    expect(secondTransferId).toBe(firstTransferId);

    const idempotentWallets = await cleanupPool.query(
      `SELECT id, balance::TEXT AS balance
       FROM wallets
       WHERE id = ANY($1::uuid[])`,
      [[sourceWalletId, destinationWalletId]],
    );

    const idempotentBalances = new Map(
      idempotentWallets.rows.map((wallet) => [
        wallet.id,
        wallet.balance,
      ]),
    );

    expect(idempotentBalances.get(sourceWalletId)).toBe("250.00");
    expect(idempotentBalances.get(destinationWalletId)).toBe("750.00");

    const idempotentCount = await cleanupPool.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM transactions
       WHERE user_id = $1
         AND idempotency_key = $2`,
      [userId, sharedIdempotencyKey],
    );

    expect(idempotentCount.rows[0].count).toBe(1);

    const ledgerBalance = await cleanupPool.query<{
      debits: string;
      credits: string;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount END), 0)::TEXT AS debits,
         COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount END), 0)::TEXT AS credits
       FROM ledger_entries`,
    );

    expect(ledgerBalance.rows[0].debits).toBe(
      ledgerBalance.rows[0].credits,
    );

    const reconciliation = await cleanupPool.query<{
      mismatches: string;
    }>(
      `SELECT COUNT(*)::TEXT AS mismatches
       FROM wallets w
       INNER JOIN ledger_accounts la ON la.wallet_id = w.id
       LEFT JOIN ledger_entries e ON e.account_id = la.id
       WHERE w.id = ANY($1::uuid[])
       GROUP BY w.id, w.balance
       HAVING w.balance <> COALESCE(
         SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END),
         0
       )`,
      [[sourceWalletId, destinationWalletId]],
    );

    expect(reconciliation.rows).toHaveLength(0);

    expect(sourceWallet.balance).toBe("900.00");
    expect(destinationWallet.balance).toBe("100.00");
    expect(sourceWallet.name).toBe("Integration Source Updated");
  });
});

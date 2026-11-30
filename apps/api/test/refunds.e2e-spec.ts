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

describe("Refund workflow (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const password = `SentinelPay-Refund-${randomUUID()}!`;
  const customerEmail = `refund-customer-${randomUUID()}@example.com`;
  const supportEmail = `refund-support-${randomUUID()}@example.com`;
  const financeEmail = `refund-finance-${randomUUID()}@example.com`;
  const operationsEmail = `refund-operations-${randomUUID()}@example.com`;
  const auditorEmail = `refund-auditor-${randomUUID()}@example.com`;
  const superAdminEmail = `refund-super-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let supportAgent: ReturnType<typeof request.agent>;
  let supportCsrf: string;
  let financeAgent: ReturnType<typeof request.agent>;
  let financeCsrf: string;
  let operationsAgent: ReturnType<typeof request.agent>;
  let operationsCsrf: string;
  let auditorAgent: ReturnType<typeof request.agent>;
  let auditorCsrf: string;
  let superAdminAgent: ReturnType<typeof request.agent>;
  let superAdminCsrf: string;

  let walletId: string;
  let firstWithdrawalId: string;
  let secondWithdrawalId: string;
  let firstRefundId: string;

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
      userId: loginResponse.body.user.id as string,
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

    const support = await registerAndLogin(supportEmail);
    supportAgent = support.agent;
    supportCsrf = support.csrfToken;

    const finance = await registerAndLogin(financeEmail);
    financeAgent = finance.agent;
    financeCsrf = finance.csrfToken;

    const operations = await registerAndLogin(operationsEmail);
    operationsAgent = operations.agent;
    operationsCsrf = operations.csrfToken;

    const auditor = await registerAndLogin(auditorEmail);
    auditorAgent = auditor.agent;
    auditorCsrf = auditor.csrfToken;

    const superAdmin = await registerAndLogin(superAdminEmail);
    superAdminAgent = superAdmin.agent;
    superAdminCsrf = superAdmin.csrfToken;

    await pool.query(
      `
        UPDATE users
        SET role = CASE email
          WHEN $1 THEN 'SUPPORT'
          WHEN $2 THEN 'FINANCE'
          WHEN $3 THEN 'OPERATIONS'
          WHEN $4 THEN 'AUDITOR'
          WHEN $5 THEN 'SUPER_ADMIN'
          ELSE role
        END
        WHERE email = ANY($6::varchar[])
      `,
      [
        supportEmail,
        financeEmail,
        operationsEmail,
        auditorEmail,
        superAdminEmail,
        [
          supportEmail,
          financeEmail,
          operationsEmail,
          auditorEmail,
          superAdminEmail,
        ],
      ],
    );

    const wallet = await customerAgent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ name: "Refund Wallet", currency: "IDR" })
      .expect(201);

    walletId = wallet.body.id;

    await customerAgent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId,
        amount: "100000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    const firstWithdrawal = await customerAgent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId,
        amount: "10000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    firstWithdrawalId = firstWithdrawal.body.id;

    const secondWithdrawal = await customerAgent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId,
        amount: "10000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    secondWithdrawalId = secondWithdrawal.body.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (pool) {
      await pool.query(
        `
          DELETE FROM refund_requests
          WHERE customer_user_id IN (
            SELECT id FROM users WHERE email = $1
          )
        `,
        [customerEmail],
      );
      await pool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("rejects refunds for deposits and for customers without staff access", async () => {
    const deposit = await customerAgent
      .get("/api/v1/transactions?type=DEPOSIT&pageSize=1")
      .expect(200);

    await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: deposit.body.items[0].id,
        reason: "Testing a deposit refund must be rejected.",
      })
      .expect(400);

    await customerAgent
      .get("/api/v1/admin/refunds")
      .expect(403);

    await customerAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        transactionId: firstWithdrawalId,
        reason: "Customers cannot open a staff refund request.",
      })
      .expect(403);
  });

  it("lets support request a refund and blocks duplicate requests", async () => {
    const created = await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: firstWithdrawalId,
        reason:
          "Customer reports the withdrawal was charged twice by mistake.",
      })
      .expect(201);

    expect(created.body.reference).toMatch(/^SP-RF-[0-9A-F]{8}$/);
    expect(created.body.status).toBe("REQUESTED");
    expect(created.body.amount).toBe("10000.00");
    expect(created.body.currency).toBe("IDR");
    expect(created.body.customerEmail).toBe(customerEmail);
    expect(created.body.requesterEmail).toBe(supportEmail);

    firstRefundId = created.body.id;

    await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: firstWithdrawalId,
        reason: "A second request for the same transaction is invalid.",
      })
      .expect(409);

    const customerView = await customerAgent
      .get(`/api/v1/refunds?transactionId=${firstWithdrawalId}`)
      .expect(200);

    expect(customerView.body.total).toBe(1);
    expect(customerView.body.items[0].status).toBe("REQUESTED");
  });

  it("enforces separation of duties: requester cannot approve", async () => {
    await supportAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({ decision: "APPROVED" })
      .expect(403);

    const superAdminRequest = await superAdminAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", superAdminCsrf)
      .send({
        transactionId: secondWithdrawalId,
        reason:
          "Break-glass requester must still not approve their own refund.",
      })
      .expect(201);

    const refundId = superAdminRequest.body.id as string;

    const selfApproval = await superAdminAgent
      .patch(`/api/v1/admin/refunds/${refundId}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", superAdminCsrf)
      .send({ decision: "APPROVED" })
      .expect(403);

    expect(selfApproval.body.message).toContain("own refund");

    await financeAgent
      .patch(`/api/v1/admin/refunds/${refundId}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeCsrf)
      .send({
        decision: "APPROVED",
        note: "Verified against the withdrawal ledger.",
      })
      .expect(200);

    const selfProcessing = await superAdminAgent
      .patch(`/api/v1/admin/refunds/${refundId}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", superAdminCsrf)
      .expect(403);

    expect(selfProcessing.body.message).toContain("own refund");

    await operationsAgent
      .patch(`/api/v1/admin/refunds/${refundId}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", operationsCsrf)
      .expect(200);
  });

  it("requires finance approval before operations can process", async () => {
    await operationsAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", operationsCsrf)
      .expect(400);

    await financeAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeCsrf)
      .send({ decision: "REJECTED" })
      .expect(400);

    const approved = await financeAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeCsrf)
      .send({
        decision: "APPROVED",
        note: "Customer evidence matches the ledger.",
      })
      .expect(200);

    expect(approved.body.status).toBe("APPROVED");
    expect(approved.body.deciderEmail).toBe(financeEmail);

    const processed = await operationsAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", operationsCsrf)
      .expect(200);

    expect(processed.body.status).toBe("PROCESSED");
    expect(processed.body.processorEmail).toBe(operationsEmail);
    expect(processed.body.resultingTransactionId).toEqual(expect.any(String));

    const original = await customerAgent
      .get(`/api/v1/transactions/${firstWithdrawalId}`)
      .expect(200);

    expect(original.body.status).toBe("REVERSED");

    const reversal = await customerAgent
      .get(`/api/v1/transactions/${processed.body.resultingTransactionId}`)
      .expect(200);

    expect(reversal.body.type).toBe("REVERSAL");
    expect(reversal.body.originalTransactionId).toBe(firstWithdrawalId);

    const wallet = await customerAgent
      .get(`/api/v1/wallets/${walletId}`)
      .expect(200);

    expect(wallet.body.balance).toBe("100000.00");

    await operationsAgent
      .patch(`/api/v1/admin/refunds/${firstRefundId}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", operationsCsrf)
      .expect(400);

    const audit = await auditorAgent
      .get("/api/v1/admin/audit-logs?action=REFUND_PROCESSED")
      .expect(200);

    expect(audit.body.items[0].action).toBe("REFUND_PROCESSED");

    const refunds = await auditorAgent
      .get("/api/v1/admin/refunds?status=PROCESSED")
      .expect(200);

    expect(
      refunds.body.items.some(
        (item: { id: string }) => item.id === firstRefundId,
      ),
    ).toBe(true);

    await auditorAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", auditorCsrf)
      .send({
        transactionId: secondWithdrawalId,
        reason: "Auditors must not open refund requests.",
      })
      .expect(403);

    const notifications = await pool.query(
      `SELECT type FROM notifications
       WHERE user_id = (SELECT id FROM users WHERE email = $1)
         AND type = 'REFUND'`,
      [customerEmail],
    );

    expect(notifications.rowCount).toBeGreaterThan(0);
  });
});

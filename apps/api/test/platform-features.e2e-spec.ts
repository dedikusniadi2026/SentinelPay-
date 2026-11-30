import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types.js";

import { AppModule } from "../src/app.module.js";
import { generateTotp } from "../src/auth/totp.js";
import { configureHttpApp } from "../src/configure-http-app.js";
import { useTestDatabase } from "./test-database.js";

dotenv.config({ path: "../../.env" });
useTestDatabase();

describe("Platform features (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;

  const password = `SentinelPay-Platform-${randomUUID()}!`;
  const customerEmail = `platform-customer-${randomUUID()}@example.com`;
  const complianceEmail = `platform-compliance-${randomUUID()}@example.com`;
  const adminEmail = `platform-admin-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  interface Session {
    agent: ReturnType<typeof request.agent>;
    csrfToken: string;
    userId: string;
  }

  async function registerAndLogin(email: string): Promise<Session> {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    const csrfToken = csrfResponse.body.csrfToken;

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ email, password })
      .expect(201);

    const loginResponse = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ email, password })
      .expect(200);

    return {
      agent,
      csrfToken: loginResponse.body.csrfToken,
      userId: loginResponse.body.user.id,
    };
  }

  beforeAll(async () => {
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
    if (app) {
      await app.close();
    }

    if (cleanupPool) {
      // Users that own wallets and ledger history cannot be removed because
      // the ledger is append-only. The test database is isolated, so those
      // rows are left intact instead of disabling append-only triggers.
      for (const email of [complianceEmail, adminEmail]) {
        try {
          await cleanupPool.query(
            "DELETE FROM users WHERE email = $1",
            [email],
          );
        } catch {
          // Ledger-owned accounts are intentionally retained.
        }
      }

      await cleanupPool.end();
    }

    if (closeRedis) {
      closeRedis();
    }
  });

  it("supports identity security, templates, insights and payment favorites", async () => {
    const customer = await registerAndLogin(customerEmail);
    const { agent } = customer;

    // Security overview starts with no MFA and no PIN.
    const overviewStart = await agent
      .get("/api/v1/auth/security")
      .expect(200);

    expect(overviewStart.body).toMatchObject({
      mfaEnabled: false,
      transactionPinSet: false,
      recoveryCodesRemaining: 0,
    });

    // Two wallets are required for transfer templates.
    const walletOne = await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ name: "Template source", currency: "IDR" })
      .expect(201);

    const walletTwo = await agent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ name: "Template destination", currency: "IDR" })
      .expect(201);

    const fromWalletId = walletOne.body.id;
    const toWalletId = walletTwo.body.id;

    const templateResponse = await agent
      .post("/api/v1/transfer-templates")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        name: "Monthly rent",
        fromWalletId,
        toWalletId,
        amount: "250000.00",
        description: "Recurring rent",
      })
      .expect(201);

    const templateId = templateResponse.body.id;

    const templates = await agent
      .get("/api/v1/transfer-templates")
      .expect(200);

    expect(templates.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: templateId,
          name: "Monthly rent",
          amount: "250000.00",
        }),
      ]),
    );

    await agent
      .patch(`/api/v1/transfer-templates/${templateId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ name: "Monthly rent (updated)" })
      .expect(200)
      .expect((response) => {
        expect(response.body.name).toBe("Monthly rent (updated)");
      });

    // Payment method with a favorite flag.
    const paymentMethod = await agent
      .post("/api/v1/payment-methods")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        kind: "BANK_ACCOUNT",
        label: "Salary account",
        institution: "Bank Mandiri",
        accountLast4: "1234",
        currency: "IDR",
      })
      .expect(201);

    await agent
      .patch(`/api/v1/payment-methods/${paymentMethod.body.id}/favorite`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ favorite: true })
      .expect(200)
      .expect((response) => {
        expect(response.body.isFavorite).toBe(true);
      });

    const methods = await agent
      .get("/api/v1/payment-methods")
      .expect(200);

    expect(methods.body[0]).toEqual(
      expect.objectContaining({
        id: paymentMethod.body.id,
        isFavorite: true,
      }),
    );

    // Fund a wallet so insights and withdrawals have real data.
    await agent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        walletId: fromWalletId,
        amount: "500000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    const insights = await agent
      .get("/api/v1/insights/spending")
      .query({ days: 30 })
      .expect(200);

    expect(insights.body.period.days).toBe(30);
    expect(insights.body.currencies.length).toBeGreaterThan(0);
    expect(insights.body.daily.length).toBeGreaterThan(0);

    // KYC submission then manual admin approval.
    const kycBefore = await agent.get("/api/v1/kyc").expect(200);
    expect(kycBefore.body.status).toBe("NOT_STARTED");

    await agent
      .post("/api/v1/kyc")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        legalName: "Platform Test Customer",
        dateOfBirth: "1990-01-01",
        country: "ID",
        documentType: "NATIONAL_ID",
        documentLast4: "9876",
      })
      .expect(201)
      .expect((response) => {
        expect(response.body.status).toBe("PENDING");
      });

    // A failed withdrawal is recorded for operations monitoring.
    await agent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        walletId: fromWalletId,
        amount: "9000000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(400);

    // Enable TOTP MFA.
    const setup = await agent
      .post("/api/v1/auth/mfa/setup")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ password })
      .expect(200);

    expect(setup.body.secret).toEqual(expect.any(String));

    const confirm = await agent
      .post("/api/v1/auth/mfa/setup/confirm")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ code: generateTotp(setup.body.secret) })
      .expect(200);

    expect(confirm.body.recoveryCodes.length).toBeGreaterThan(0);

    const enabledOverview = await agent
      .get("/api/v1/auth/security")
      .expect(200);

    expect(enabledOverview.body.mfaEnabled).toBe(true);

    // Sign in again: the password step now yields an MFA challenge.
    await agent
      .post("/api/v1/auth/logout")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .expect(204);

    const csrfAfterLogout = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    const loginChallenge = await agent
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfAfterLogout.body.csrfToken)
      .send({ email: customerEmail, password })
      .expect(200);

    expect(loginChallenge.body.mfaRequired).toBe(true);
    expect(loginChallenge.body.user).toBeUndefined();

    await agent
      .post("/api/v1/auth/mfa/verify")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginChallenge.body.csrfToken)
      .send({ code: "000000" })
      .expect(401);

    const verified = await agent
      .post("/api/v1/auth/mfa/verify")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", loginChallenge.body.csrfToken)
      .send({ code: generateTotp(setup.body.secret) })
      .expect(200);

    customer.csrfToken = verified.body.csrfToken;

    const devices = await agent.get("/api/v1/auth/devices").expect(200);

    expect(devices.body.some((device: { current: boolean }) => device.current))
      .toBe(true);

    // A transaction PIN enforces step-up before money leaves the account.
    await agent
      .post("/api/v1/auth/transaction-pin")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ password, pin: "654321" })
      .expect(200);

    await agent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        walletId: fromWalletId,
        amount: "10000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(403)
      .expect((response) => {
        expect(response.body.code).toBe("STEP_UP_REQUIRED");
      });

    await agent
      .post("/api/v1/auth/step-up")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({ method: "PIN", credential: "654321" })
      .expect(200)
      .expect((response) => {
        expect(response.body.verified).toBe(true);
      });

    await agent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        walletId: fromWalletId,
        amount: "10000.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    await agent
      .post("/api/v1/auth/logout")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .expect(204);
  });

  it("enforces compliance and operations RBAC with audited actions", async () => {
    const customer = await registerAndLogin(complianceEmail);
    const admin = await registerAndLogin(adminEmail);

    // Promote the admin only inside the isolated test database.
    await cleanupPool.query(
      `UPDATE users SET role = 'ADMIN' WHERE email = $1`,
      [adminEmail],
    );

    await customer.agent
      .get("/api/v1/admin/compliance/summary")
      .expect(403);

    await customer.agent
      .get("/api/v1/admin/settings")
      .expect(403);

    await customer.agent
      .post("/api/v1/kyc")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        legalName: "Compliance Customer",
        dateOfBirth: "1990-01-01",
        country: "ID",
        documentType: "PASSPORT",
        documentLast4: "4321",
      })
      .expect(201);

    const summary = await admin.agent
      .get("/api/v1/admin/compliance/summary")
      .expect(200);

    expect(summary.body).toEqual(
      expect.objectContaining({
        pendingKyc: expect.any(Number),
        openAlerts: expect.any(Number),
        openCases: expect.any(Number),
      }),
    );

    const kycList = await admin.agent
      .get("/api/v1/admin/compliance/kyc")
      .query({ status: "PENDING" })
      .expect(200);

    expect(
      kycList.body.items.some(
        (row: { userId: string }) => row.userId === customer.userId,
      ),
    ).toBe(true);

    await admin.agent
      .patch(`/api/v1/admin/compliance/kyc/${customer.userId}/review`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ decision: "APPROVED" })
      .expect(200)
      .expect((response) => {
        expect(response.body.status).toBe("APPROVED");
      });

    // Case lifecycle with notes.
    const createdCase = await admin.agent
      .post("/api/v1/admin/compliance/cases")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        userId: customer.userId,
        caseType: "KYC",
        priority: "NORMAL",
        summary: "Verify the manual identity review",
      })
      .expect(201);

    await admin.agent
      .post(`/api/v1/admin/compliance/cases/${createdCase.body.id}/notes`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ body: "Reviewed submitted reference data." })
      .expect(201);

    const caseDetail = await admin.agent
      .get(`/api/v1/admin/compliance/cases/${createdCase.body.id}`)
      .expect(200);

    expect(caseDetail.body.notes.length).toBe(1);

    await admin.agent
      .patch(`/api/v1/admin/compliance/cases/${createdCase.body.id}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ status: "RESOLVED" })
      .expect(200)
      .expect((response) => {
        expect(response.body.status).toBe("RESOLVED");
      });

    // Freeze and restore the customer account.
    await admin.agent
      .post(`/api/v1/admin/compliance/users/${customer.userId}/freeze`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ reason: "E2E compliance check" })
      .expect(201);

    const frozenCustomer = await customer.agent
      .get("/api/v1/auth/me");

    expect([401, 403]).toContain(frozenCustomer.status);

    await admin.agent
      .post(`/api/v1/admin/compliance/users/${customer.userId}/unfreeze`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ reason: "E2E compliance check complete" })
      .expect(201);

    // Settings are allow-listed and validated.
    const settings = await admin.agent
      .get("/api/v1/admin/settings")
      .expect(200);

    expect(
      settings.body.some(
        (row: { key: string }) =>
          row.key === "risk.velocity_max_transactions",
      ),
    ).toBe(true);

    await admin.agent
      .patch("/api/v1/admin/settings/risk.velocity_max_transactions")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ value: 6 })
      .expect(200);

    await admin.agent
      .patch("/api/v1/admin/settings/risk.velocity_max_transactions")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ value: 5 })
      .expect(200);

    await admin.agent
      .patch("/api/v1/admin/settings/unknown.setting")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ value: "x" })
      .expect(404);

    const failedAttempts = await admin.agent
      .get("/api/v1/admin/operations/failed-attempts")
      .expect(200);

    expect(
      failedAttempts.body.items.some(
        (row: { email: string | null }) => row.email === customerEmail,
      ),
    ).toBe(true);

    const metrics = await admin.agent
      .get("/api/v1/admin/operations/metrics")
      .expect(200);

    expect(metrics.body.requests.total).toBeGreaterThan(0);

    const jobs = await admin.agent
      .get("/api/v1/admin/operations/jobs")
      .expect(200);

    expect(jobs.body.backgroundJobs.runnerConfigured).toBe(false);
  });
});

import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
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

const WORKER_PATH = fileURLToPath(
  new URL("../scripts/outbox-worker.mjs", import.meta.url),
);

describe("Governance, privacy, events and approvals (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const password = `SentinelPay-Gov-${randomUUID()}!`;
  const customerEmail = `gov-customer-${randomUUID()}@example.com`;
  const supportEmail = `gov-support-${randomUUID()}@example.com`;
  const financeOfficerEmail = `gov-finance-officer-${randomUUID()}@example.com`;
  const financeManagerEmail = `gov-finance-manager-${randomUUID()}@example.com`;
  const operationsEmail = `gov-operations-${randomUUID()}@example.com`;
  const auditEmail = `gov-auditor-${randomUUID()}@example.com`;
  const adminEmail = `gov-admin-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let customerId: string;
  let supportAgent: ReturnType<typeof request.agent>;
  let supportCsrf: string;
  let financeOfficerAgent: ReturnType<typeof request.agent>;
  let financeOfficerCsrf: string;
  let financeManagerAgent: ReturnType<typeof request.agent>;
  let financeManagerCsrf: string;
  let operationsAgent: ReturnType<typeof request.agent>;
  let operationsCsrf: string;
  let auditAgent: ReturnType<typeof request.agent>;
  let adminAgent: ReturnType<typeof request.agent>;
  let adminCsrf: string;

  let walletId: string;
  let highValueWithdrawalId: string;
  let delegationWithdrawalId: string;
  let revokedDelegationWithdrawalId: string;
  let expiringWithdrawalId: string;

  let webhookEndpointId: string | undefined;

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

  function runWorkerOnce(): Promise<{ status: number | null; stderr: string }> {
    return new Promise((resolve) => {
      const child = spawn(
        process.execPath,
        [WORKER_PATH, "--once", "--batch=10"],
        { env: process.env },
      );

      let stderr = "";
      const timer = setTimeout(() => child.kill(), 60_000);

      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("close", (status) => {
        clearTimeout(timer);
        resolve({ status, stderr });
      });
    });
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
    customerId = customer.userId;

    const support = await registerAndLogin(supportEmail);
    supportAgent = support.agent;
    supportCsrf = support.csrfToken;

    const financeOfficer = await registerAndLogin(financeOfficerEmail);
    financeOfficerAgent = financeOfficer.agent;
    financeOfficerCsrf = financeOfficer.csrfToken;

    const financeManager = await registerAndLogin(financeManagerEmail);
    financeManagerAgent = financeManager.agent;
    financeManagerCsrf = financeManager.csrfToken;

    const operations = await registerAndLogin(operationsEmail);
    operationsAgent = operations.agent;
    operationsCsrf = operations.csrfToken;

    const auditor = await registerAndLogin(auditEmail);
    auditAgent = auditor.agent;

    const admin = await registerAndLogin(adminEmail);
    adminAgent = admin.agent;
    adminCsrf = admin.csrfToken;

    await pool.query(
      `
        UPDATE users
        SET role = CASE email
          WHEN $1 THEN 'SUPPORT'
          WHEN $2 THEN 'FINANCE_OFFICER'
          WHEN $3 THEN 'FINANCE_MANAGER'
          WHEN $4 THEN 'OPERATIONS'
          WHEN $5 THEN 'AUDITOR'
          WHEN $6 THEN 'SUPER_ADMIN'
          ELSE role
        END
        WHERE email = ANY($7::varchar[])
      `,
      [
        supportEmail,
        financeOfficerEmail,
        financeManagerEmail,
        operationsEmail,
        auditEmail,
        adminEmail,
        [
          supportEmail,
          financeOfficerEmail,
          financeManagerEmail,
          operationsEmail,
          auditEmail,
          adminEmail,
        ],
      ],
    );

    const wallet = await customerAgent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ name: "Governance USD", currency: "USD" })
      .expect(201);

    walletId = wallet.body.id;

    await customerAgent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ walletId, amount: "5000.00", idempotencyKey: randomUUID() })
      .expect(201);

    async function withdraw(amount: string) {
      const response = await customerAgent
        .post("/api/v1/transactions/withdrawals")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", customerCsrf)
        .send({ walletId, amount, idempotencyKey: randomUUID() })
        .expect(201);

      return response.body.id as string;
    }

    highValueWithdrawalId = await withdraw("2000.00");
    delegationWithdrawalId = await withdraw("100.00");
    revokedDelegationWithdrawalId = await withdraw("50.00");
    expiringWithdrawalId = await withdraw("75.00");
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (pool) {
      if (webhookEndpointId) {
        await pool.query(
          `DELETE FROM event_consumer_receipts WHERE consumer = $1`,
          [`webhook-fanout:${webhookEndpointId}`],
        );
        await pool.query(`DELETE FROM webhook_endpoints WHERE id = $1`, [
          webhookEndpointId,
        ]);
      }

      await pool.query(
        `DELETE FROM privacy_requests WHERE user_id = $1`,
        [customerId],
      );
      await pool.query(`DELETE FROM consents WHERE user_id = $1`, [customerId]);
      await pool.query(
        `DELETE FROM data_access_logs WHERE subject_user_id = $1`,
        [customerId],
      );
      await pool.query(
        `
          DELETE FROM refund_requests
          WHERE customer_user_id = $1
        `,
        [customerId],
      );
      await pool.query(
        `DELETE FROM refund_approval_delegations
         WHERE delegator_id IN (SELECT id FROM users WHERE email = $1)`,
        [financeManagerEmail],
      );
      await pool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("writes financial outbox events inside the transaction and protects them with events permissions", async () => {
    const events = await auditAgent
      .get(
        "/api/v1/admin/events/outbox?eventType=transaction.deposit.completed",
      )
      .expect(200);

    expect(events.body.total).toBeGreaterThan(0);

    const depositEvent = events.body.items.find(
      (item: { payload: { toWalletId?: string } }) =>
        item.payload?.toWalletId === walletId,
    );

    expect(depositEvent).toBeDefined();
    expect(depositEvent.eventVersion).toBe(1);
    expect(depositEvent.payload.amount).toBe("5000.00");
    expect(depositEvent.payload.currency).toBe("USD");

    const summary = await financeOfficerAgent
      .get("/api/v1/admin/events/summary")
      .expect(200);

    expect(summary.body.outbox).toBeDefined();
    expect(summary.body.maxAttempts).toBe(5);

    await customerAgent.get("/api/v1/admin/events/outbox").expect(403);
    await customerAgent.get("/api/v1/admin/events/summary").expect(403);
  });

  it("registers webhook endpoints with one-time secrets, rotation and disable controls", async () => {
    const created = await adminAgent
      .post("/api/v1/admin/webhooks")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        label: "Governance integration",
        url: "https://integrations.example.com/sentinelpay",
        eventTypes: ["transaction.deposit.completed"],
      })
      .expect(201);

    webhookEndpointId = created.body.endpoint.id;
    expect(created.body.secret).toMatch(/^whsec_/);
    expect(created.body.warning).toContain("not shown again");

    const listed = await auditAgent.get("/api/v1/admin/webhooks").expect(200);
    const endpoint = listed.body.items.find(
      (item: { id: string }) => item.id === webhookEndpointId,
    );

    expect(endpoint).toBeDefined();
    expect(endpoint.secret_encrypted).toBeUndefined();
    expect(endpoint.secretEncrypted).toBeUndefined();

    const rotated = await adminAgent
      .post(`/api/v1/admin/webhooks/${webhookEndpointId}/rotate-secret`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .expect(201);

    expect(rotated.body.secret).toMatch(/^whsec_/);
    expect(rotated.body.secret).not.toBe(created.body.secret);

    const disabled = await adminAgent
      .patch(`/api/v1/admin/webhooks/${webhookEndpointId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({ status: "DISABLED" })
      .expect(200);

    expect(disabled.body.status).toBe("DISABLED");

    await customerAgent
      .post("/api/v1/admin/webhooks")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ label: "Nope", url: "https://example.com/hook" })
      .expect(403);

    await financeOfficerAgent
      .post("/api/v1/admin/webhooks")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({ label: "Nope", url: "https://example.com/hook" })
      .expect(403);
  });

  it("tracks consent history and exports only non-credential personal data", async () => {
    await customerAgent
      .post("/api/v1/privacy/consents")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        consentType: "MARKETING",
        documentVersion: "2026-11",
        granted: true,
      })
      .expect(201);

    await customerAgent
      .post("/api/v1/privacy/consents")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        consentType: "MARKETING",
        documentVersion: "2026-11",
        granted: false,
      })
      .expect(201);

    const consents = await customerAgent
      .get("/api/v1/privacy/consents")
      .expect(200);

    expect(consents.body.historyCount).toBe(2);
    const marketing = consents.body.items.find(
      (item: { consentType: string }) => item.consentType === "MARKETING",
    );
    expect(marketing.granted).toBe(false);

    const exported = await customerAgent
      .post("/api/v1/privacy/requests/export")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .expect(200);

    expect(exported.headers["content-disposition"]).toContain("attachment");
    expect(exported.body.formatVersion).toBe("1.0");
    expect(exported.body.subject.email).toBe(customerEmail);
    expect(exported.body.wallets.length).toBeGreaterThan(0);
    expect(exported.body.transactions.items.length).toBeGreaterThan(0);
    expect(exported.body.kyc).toBeDefined();

    const serialized = JSON.stringify(exported.body);
    expect(serialized).not.toContain("password_hash");
    expect(serialized).not.toContain("mfa_secret_encrypted");
    expect(serialized).not.toContain("transaction_pin_hash");

    const requests = await customerAgent
      .get("/api/v1/privacy/requests")
      .expect(200);

    const exportRequest = requests.body.items.find(
      (item: { requestType: string }) => item.requestType === "EXPORT",
    );
    expect(exportRequest.status).toBe("COMPLETED");

    const accessLogs = await adminAgent
      .get("/api/v1/admin/privacy/access-logs")
      .expect(200);

    const exportLog = accessLogs.body.items.find(
      (item: { action: string; subjectUserId: string }) =>
        item.action === "EXPORT" && item.subjectUserId === customerId,
    );
    expect(exportLog).toBeDefined();
    expect(exportLog.recordCount).toBeGreaterThan(0);

    await customerAgent.get("/api/v1/admin/privacy/access-logs").expect(403);
  });

  it("blocks erasure while balances exist and records the rejection decision", async () => {
    const erasure = await customerAgent
      .post("/api/v1/privacy/requests/erasure")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        reason: "Requesting removal of marketing profile data for this account.",
      })
      .expect(201);

    expect(erasure.body.status).toBe("PENDING");

    await adminAgent
      .post(`/api/v1/admin/privacy/requests/${erasure.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        action: "PROCESS",
        note: "Attempting erasure while the wallet still holds funds.",
      })
      .expect(400);

    const rejected = await adminAgent
      .post(`/api/v1/admin/privacy/requests/${erasure.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({
        action: "REJECT",
        note: "Financial records must be retained while the account is active.",
      })
      .expect(201);

    expect(rejected.body.status).toBe("REJECTED");

    const policies = await adminAgent
      .get("/api/v1/admin/privacy/retention-policies")
      .expect(200);

    const transactionsPolicy = policies.body.find(
      (item: { dataCategory: string }) =>
        item.dataCategory === "TRANSACTIONS",
    );
    expect(transactionsPolicy.action).toBe("RETAIN");

    const dryRun = await adminAgent
      .post("/api/v1/admin/privacy/retention/run")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({ execute: false, categories: ["NOTIFICATIONS"] })
      .expect(201);

    expect(dryRun.body.execute).toBe(false);
    expect(Array.isArray(dryRun.body.results)).toBe(true);

    await adminAgent
      .post("/api/v1/admin/privacy/retention/run")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", adminCsrf)
      .send({ execute: false, categories: ["TRANSACTIONS"] })
      .expect(400);
  });

  it("requires two independent approvers for high-value refunds and blocks approvers from processing", async () => {
    const created = await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: highValueWithdrawalId,
        reason: "Customer disputes this high-value withdrawal.",
      })
      .expect(201);

    expect(created.body.requiredApprovals).toBe(2);
    expect(created.body.approvalsReceived).toBe(0);
    expect(created.body.status).toBe("REQUESTED");

    const first = await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({
        decision: "APPROVED",
        note: "First approval after ledger review.",
      })
      .expect(200);

    expect(first.body.status).toBe("AWAITING_SECOND_APPROVAL");
    expect(first.body.approvalsReceived).toBe(1);

    await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({ decision: "APPROVED", note: "Attempting a duplicate approval." })
      .expect(409);

    const second = await financeManagerAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .send({
        decision: "APPROVED",
        note: "Second independent approval for a high-value refund.",
      })
      .expect(200);

    expect(second.body.status).toBe("APPROVED");
    expect(second.body.approvalsReceived).toBe(2);

    const workflow = await auditAgent
      .get(`/api/v1/admin/refunds/${created.body.id}/workflow`)
      .expect(200);

    expect(workflow.body.approvalsRemaining).toBe(0);
    expect(workflow.body.approvals).toHaveLength(2);
    expect(
      workflow.body.approvals.map(
        (item: { approverEmail: string }) => item.approverEmail,
      ),
    ).toEqual(
      expect.arrayContaining([financeOfficerEmail, financeManagerEmail]),
    );

    await financeManagerAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .expect(403);

    const processed = await operationsAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/process`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", operationsCsrf)
      .expect(200);

    expect(processed.body.status).toBe("PROCESSED");

    const outbox = await pool.query(
      `SELECT event_type FROM event_outbox
       WHERE aggregate_id = $1 ORDER BY created_at ASC`,
      [created.body.id],
    );

    expect(outbox.rows.map((row) => row.event_type)).toEqual(
      expect.arrayContaining([
        "refund.requested",
        "refund.approved",
        "refund.processed",
      ]),
    );
  });

  it("delegates approval authority within limits and rejects revoked delegations", async () => {
    const firstRefund = await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: delegationWithdrawalId,
        reason: "Customer requested a refund for this withdrawal.",
      })
      .expect(201);

    const endsAt = new Date(Date.now() + 48 * 60 * 60_000).toISOString();
    const delegation = await financeManagerAgent
      .post("/api/v1/admin/refunds/delegations")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .send({
        delegateId: (
          await pool.query(`SELECT id FROM users WHERE email = $1`, [
            financeOfficerEmail,
          ])
        ).rows[0].id,
        endsAt,
        reason: "Annual leave coverage for refund approvals.",
      })
      .expect(201);

    expect(delegation.body.active).toBe(true);

    await financeManagerAgent
      .post("/api/v1/admin/refunds/delegations")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .send({
        delegateId: customerId,
        endsAt,
        reason: "Customers cannot receive approval delegation.",
      })
      .expect(400);

    const approved = await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${firstRefund.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({
        decision: "APPROVED",
        note: "Approved under delegated authority.",
        delegationId: delegation.body.id,
      })
      .expect(200);

    expect(approved.body.status).toBe("APPROVED");

    const workflow = await auditAgent
      .get(`/api/v1/admin/refunds/${firstRefund.body.id}/workflow`)
      .expect(200);

    expect(workflow.body.approvals[0].delegatedFromEmail).toBe(
      financeManagerEmail,
    );

    await financeManagerAgent
      .post(`/api/v1/admin/refunds/delegations/${delegation.body.id}/revoke`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .expect(201);

    const secondRefund = await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: revokedDelegationWithdrawalId,
        reason: "Customer requested a refund for this withdrawal.",
      })
      .expect(201);

    const revoked = await financeManagerAgent
      .post("/api/v1/admin/refunds/delegations")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .send({
        delegateId: (
          await pool.query(`SELECT id FROM users WHERE email = $1`, [
            financeOfficerEmail,
          ])
        ).rows[0].id,
        endsAt,
        reason: "Temporary delegation that will be revoked.",
      })
      .expect(201);

    await financeManagerAgent
      .post(`/api/v1/admin/refunds/delegations/${revoked.body.id}/revoke`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeManagerCsrf)
      .expect(201);

    await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${secondRefund.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({
        decision: "APPROVED",
        note: "Approval referencing a revoked delegation.",
        delegationId: revoked.body.id,
      })
      .expect(400);

    const direct = await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${secondRefund.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({
        decision: "APPROVED",
        note: "Direct approval without delegation.",
      })
      .expect(200);

    expect(direct.body.status).toBe("APPROVED");
  });

  it("expires stale refund requests through the worker and emits refund.expired", async () => {
    const created = await supportAgent
      .post("/api/v1/admin/refunds")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", supportCsrf)
      .send({
        transactionId: expiringWithdrawalId,
        reason: "Customer requested a refund that will hit its expiry window.",
      })
      .expect(201);

    await pool.query(
      `UPDATE refund_requests
       SET expires_at = NOW() - INTERVAL '1 minute'
       WHERE id = $1`,
      [created.body.id],
    );

    const worker = await runWorkerOnce();
    expect(worker.status).toBe(0);

    const expiredRefund = await auditAgent
      .get(`/api/v1/admin/refunds/${created.body.id}`)
      .expect(200);

    expect(expiredRefund.body.status).toBe("EXPIRED");

    await financeOfficerAgent
      .patch(`/api/v1/admin/refunds/${created.body.id}/decision`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", financeOfficerCsrf)
      .send({ decision: "APPROVED", note: "Too late to approve." })
      .expect(400);

    const expiredEvent = await pool.query(
      `SELECT id FROM event_outbox
       WHERE event_type = 'refund.expired' AND aggregate_id = $1`,
      [created.body.id],
    );

    expect(expiredEvent.rowCount).toBe(1);

    const notification = await pool.query(
      `SELECT id FROM notifications
       WHERE user_id = $1 AND title = 'Refund request expired'`,
      [customerId],
    );

    expect(notification.rowCount).toBeGreaterThan(0);
  });
});

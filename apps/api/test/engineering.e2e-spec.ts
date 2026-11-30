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

describe("BI, governance and release engineering (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let pool: Pool;

  const suffix = randomUUID().slice(0, 8);
  const password = `SentinelPay-Eng-${randomUUID()}!`;
  const customerEmail = `eng-customer-${suffix}@example.com`;
  const adminEmail = `eng-admin-${suffix}@example.com`;
  const complianceEmail = `eng-compliance-${suffix}@example.com`;
  const auditorEmail = `eng-auditor-${suffix}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let customerId: string;
  let riskWithdrawalId: string;
  let adminAgent: ReturnType<typeof request.agent>;
  let adminCsrf: string;
  let adminId: string;
  let complianceAgent: ReturnType<typeof request.agent>;
  let complianceCsrf: string;
  let auditorAgent: ReturnType<typeof request.agent>;
  let auditorCsrf: string;

  const riskIds: string[] = [];
  const changeIds: string[] = [];
  const incidentIds: string[] = [];
  const releaseIds: string[] = [];
  const reviewIds: string[] = [];
  const caseIds: string[] = [];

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
    customerId = customer.userId;

    const admin = await registerAndLogin(adminEmail);
    adminAgent = admin.agent;
    adminCsrf = admin.csrfToken;
    adminId = admin.userId;

    const compliance = await registerAndLogin(complianceEmail);
    complianceAgent = compliance.agent;
    complianceCsrf = compliance.csrfToken;

    const auditor = await registerAndLogin(auditorEmail);
    auditorAgent = auditor.agent;
    auditorCsrf = auditor.csrfToken;

    await pool.query(
      `
        UPDATE users
        SET role = CASE email
          WHEN $1 THEN 'SUPER_ADMIN'
          WHEN $2 THEN 'COMPLIANCE_MANAGER'
          WHEN $3 THEN 'AUDITOR'
          ELSE role
        END
        WHERE email = ANY($4::varchar[])
      `,
      [
        adminEmail,
        complianceEmail,
        auditorEmail,
        [adminEmail, complianceEmail, auditorEmail],
      ],
    );

    const wallet = await customerAgent
      .post("/api/v1/wallets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ name: "Engineering USD", currency: "USD" })
      .expect(201);

    await customerAgent
      .post("/api/v1/transactions/deposits")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId: wallet.body.id,
        amount: "1500.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    const withdrawal = await customerAgent
      .post("/api/v1/transactions/withdrawals")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        walletId: wallet.body.id,
        amount: "1200.00",
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    riskWithdrawalId = withdrawal.body.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (pool) {
      await pool.query(`UPDATE feature_flags SET enabled = TRUE WHERE key = 'bi.advanced_analytics'`);

      if (reviewIds.length > 0) {
        await pool.query(
          `DELETE FROM access_review_items WHERE review_id = ANY($1::uuid[])`,
          [reviewIds],
        );
        await pool.query(
          `DELETE FROM access_reviews WHERE id = ANY($1::uuid[])`,
          [reviewIds],
        );
      }

      if (riskIds.length > 0) {
        await pool.query(
          `DELETE FROM risk_register WHERE id = ANY($1::uuid[])`,
          [riskIds],
        );
      }

      if (changeIds.length > 0) {
        await pool.query(
          `DELETE FROM change_requests WHERE id = ANY($1::uuid[])`,
          [changeIds],
        );
      }

      if (incidentIds.length > 0) {
        await pool.query(
          `DELETE FROM security_incidents WHERE id = ANY($1::uuid[])`,
          [incidentIds],
        );
      }

      if (releaseIds.length > 0) {
        await pool.query(
          `DELETE FROM application_releases WHERE id = ANY($1::uuid[])`,
          [releaseIds],
        );
      }

      if (caseIds.length > 0) {
        await pool.query(
          `DELETE FROM compliance_cases WHERE id = ANY($1::uuid[])`,
          [caseIds],
        );
      }

      await pool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  describe("business intelligence", () => {
    it("separates operational metrics from ledger accounting", async () => {
      const overview = await adminAgent
        .get("/api/v1/admin/bi/overview")
        .expect(200);

      expect(overview.body.definitions.operational).toContain("not accounting");
      expect(overview.body.definitions.accounting).toContain("ledger");
      expect(Array.isArray(overview.body.operational.kpis)).toBe(true);
      expect(overview.body.operational.events).toHaveProperty("deadLetter");
      expect(Array.isArray(overview.body.accounting.trialBalance)).toBe(true);

      for (const row of overview.body.accounting.trialBalance) {
        expect(typeof row.currency).toBe("string");
        expect(typeof row.balanced).toBe("boolean");
      }

      await customerAgent.get("/api/v1/admin/bi/overview").expect(403);
      await request(app.getHttpServer())
        .get("/api/v1/admin/bi/overview")
        .expect(401);
    });

    it("exports CSV with real rows and honours the BI feature flag", async () => {
      const csv = await adminAgent
        .get("/api/v1/admin/bi/export?dataset=transactions")
        .expect(200);

      expect(csv.headers["content-type"]).toContain("text/csv");
      expect(csv.headers["content-disposition"]).toContain("attachment");
      expect(csv.text.split("\n")[0]).toContain("currency");

      await adminAgent
        .patch("/api/v1/admin/releases/feature-flags/bi.advanced_analytics")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ enabled: false })
        .expect(200);

      await adminAgent.get("/api/v1/admin/bi/overview").expect(403);

      await adminAgent
        .patch("/api/v1/admin/releases/feature-flags/bi.advanced_analytics")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ enabled: true })
        .expect(200);

      await adminAgent.get("/api/v1/admin/bi/overview").expect(200);
    });
  });

  describe("governance controls", () => {
    it("scores risks and records control evidence", async () => {
      const created = await adminAgent
        .post("/api/v1/admin/governance/risk-register")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          title: `E2E risk ${suffix}`,
          description: "Automated governance coverage test.",
          category: "TECHNOLOGY",
          likelihood: 4,
          impact: 5,
          mitigationPlan: "Tracked by engineering.",
        })
        .expect(201);

      riskIds.push(created.body.id);
      expect(created.body.inherentScore).toBe(20);
      expect(created.body.severity).toBe("CRITICAL");

      const updated = await adminAgent
        .patch(`/api/v1/admin/governance/risk-register/${created.body.id}`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "MITIGATING" })
        .expect(200);

      expect(updated.body.status).toBe("MITIGATING");

      const audit = await pool.query(
        `SELECT action FROM audit_logs WHERE target_id = $1 ORDER BY created_at`,
        [created.body.id],
      );
      expect(audit.rows.map((row) => row.action)).toEqual(
        expect.arrayContaining(["RISK_REGISTERED", "RISK_UPDATED"]),
      );

      await auditorAgent
        .post("/api/v1/admin/governance/risk-register")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", auditorCsrf)
        .send({
          title: "Auditor cannot write",
          description: "Read-only role must be rejected.",
          category: "COMPLIANCE",
          likelihood: 1,
          impact: 1,
        })
        .expect(403);
    });

    it("snapshots access reviews and blocks self-review", async () => {
      const review = await adminAgent
        .post("/api/v1/admin/governance/access-reviews")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ scope: `E2E review ${suffix}` })
        .expect(201);

      reviewIds.push(review.body.id);
      expect(review.body.items.length).toBeGreaterThanOrEqual(3);

      const detail = await adminAgent
        .get(`/api/v1/admin/governance/access-reviews/${review.body.id}`)
        .expect(200);

      const ownItem = detail.body.items.find(
        (item: { userId: string }) => item.userId === adminId,
      );
      expect(ownItem).toBeDefined();

      await adminAgent
        .patch(
          `/api/v1/admin/governance/access-reviews/${review.body.id}/items/${ownItem.id}`,
        )
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ decision: "RETAINED", note: "self review should fail" })
        .expect(403);

      const auditorItem = detail.body.items.find(
        (item: { userEmail: string }) => item.userEmail === auditorEmail,
      );

      await adminAgent
        .patch(
          `/api/v1/admin/governance/access-reviews/${review.body.id}/items/${auditorItem.id}`,
        )
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ decision: "RETAINED", note: "verified with line manager" })
        .expect(200);

      await adminAgent
        .post(
          `/api/v1/admin/governance/access-reviews/${review.body.id}/complete`,
        )
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({})
        .expect(400);
    });

    it("enforces change management separation of duties", async () => {
      const created = await adminAgent
        .post("/api/v1/admin/governance/change-requests")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          title: `E2E change ${suffix}`,
          description: "Apply a reviewed configuration change.",
          changeType: "NORMAL",
          riskLevel: "MEDIUM",
        })
        .expect(201);

      changeIds.push(created.body.id);
      expect(created.body.status).toBe("SUBMITTED");

      await adminAgent
        .post(`/api/v1/admin/governance/change-requests/${created.body.id}/decision`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ decision: "APPROVED", note: "self approval" })
        .expect(403);

      const approved = await complianceAgent
        .post(`/api/v1/admin/governance/change-requests/${created.body.id}/decision`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", complianceCsrf)
        .send({ decision: "APPROVED", note: "independent approval" })
        .expect(201);

      expect(approved.body.status).toBe("APPROVED");

      const implemented = await complianceAgent
        .post(`/api/v1/admin/governance/change-requests/${created.body.id}/implement`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", complianceCsrf)
        .send({})
        .expect(201);

      expect(implemented.body.status).toBe("IMPLEMENTED");
    });

    it("requires root cause before resolving an incident", async () => {
      const created = await adminAgent
        .post("/api/v1/admin/governance/incidents")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          title: `E2E incident ${suffix}`,
          severity: "SEV3",
          summary: "Suspicious login burst observed in test data.",
        })
        .expect(201);

      incidentIds.push(created.body.id);

      await adminAgent
        .patch(`/api/v1/admin/governance/incidents/${created.body.id}`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "RESOLVED" })
        .expect(400);

      const resolved = await adminAgent
        .patch(`/api/v1/admin/governance/incidents/${created.body.id}`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          status: "RESOLVED",
          rootCause: "Credential stuffing against a test account.",
          correctiveActions: "Rate limits verified; no data exposure.",
        })
        .expect(200);

      expect(resolved.body.status).toBe("RESOLVED");
      expect(resolved.body.resolvedAt).not.toBeNull();
    });
  });

  describe("risk explainability and case escalation", () => {
    it("explains assessment decisions from rule signals", async () => {
      const detail = await adminAgent
        .get(`/api/v1/admin/compliance/assessments/${riskWithdrawalId}`)
        .expect(200);

      expect(detail.body.assessmentVersion).toBe("rules-v1");
      expect(["LOW", "MEDIUM", "HIGH"]).toContain(detail.body.level);
      expect(["PENDING", "CLEARED", "FLAGGED"]).toContain(
        detail.body.decision,
      );
      expect(Array.isArray(detail.body.signals)).toBe(true);

      const highValue = detail.body.signals.find(
        (signal: { code: string }) => signal.code === "HIGH_VALUE",
      );
      expect(highValue).toBeDefined();
      expect(highValue.weight).toBe(30);
      expect(detail.body.explanation.totalWeight).toBeGreaterThanOrEqual(30);
      expect(detail.body.explanation.note).toContain("No machine-learning");

      const list = await adminAgent
        .get("/api/v1/admin/compliance/assessments?level=LOW")
        .expect(200);

      expect(list.body.items.length).toBeGreaterThanOrEqual(1);
      expect(list.body.ruleSet).toBe("rules-v1");

      await customerAgent
        .get(`/api/v1/admin/compliance/assessments/${riskWithdrawalId}`)
        .expect(403);
    });

    it("escalates open cases and blocks escalation after resolution", async () => {
      const created = await adminAgent
        .post("/api/v1/admin/compliance/cases")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          userId: customerId,
          caseType: "FRAUD",
          priority: "NORMAL",
          summary: `E2E investigation ${suffix}`,
        })
        .expect(201);

      caseIds.push(created.body.id);
      expect(created.body.slaDueAt).not.toBeNull();
      expect(created.body.escalationLevel).toBe(0);
      expect(created.body.events.map((event: { eventType: string }) => event.eventType)).toContain("CREATED");

      const first = await adminAgent
        .post(`/api/v1/admin/compliance/cases/${created.body.id}/escalate`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ reason: "Repeated anomalous attempts", priority: "HIGH" })
        .expect(201);

      expect(first.body.escalationLevel).toBe(1);
      expect(first.body.priority).toBe("HIGH");
      expect(first.body.escalationReason).toBe("Repeated anomalous attempts");

      const second = await adminAgent
        .post(`/api/v1/admin/compliance/cases/${created.body.id}/escalate`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          reason: "Confirmed fraud pattern",
          priority: "URGENT",
          slaHours: 2,
        })
        .expect(201);

      expect(second.body.escalationLevel).toBe(2);
      expect(second.body.priority).toBe("URGENT");
      expect(
        second.body.events.filter(
          (event: { eventType: string }) => event.eventType === "ESCALATED",
        ),
      ).toHaveLength(2);

      const resolved = await adminAgent
        .patch(`/api/v1/admin/compliance/cases/${created.body.id}`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "RESOLVED" })
        .expect(200);

      expect(resolved.body.status).toBe("RESOLVED");
      expect(
        resolved.body.events.map(
          (event: { eventType: string }) => event.eventType,
        ),
      ).toContain("STATUS_CHANGED");

      await adminAgent
        .post(`/api/v1/admin/compliance/cases/${created.body.id}/escalate`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ reason: "Too late", priority: "URGENT" })
        .expect(400);
    });
  });

  describe("release engineering", () => {
    it("prevents two concurrently deployed releases per environment", async () => {
      const v1 = `1.0.0-e2e-${suffix}`;
      const v2 = `1.1.0-e2e-${suffix}`;

      const first = await adminAgent
        .post("/api/v1/admin/releases")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          version: v1,
          commitSha: "0123456789abcdef",
          environment: "staging",
          notes: "First e2e release",
        })
        .expect(201);

      releaseIds.push(first.body.id);

      await adminAgent
        .post("/api/v1/admin/releases")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          version: v1,
          commitSha: "0123456789abcdef",
          environment: "staging",
        })
        .expect(409);

      const deployed = await adminAgent
        .patch(`/api/v1/admin/releases/${first.body.id}/status`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "DEPLOYED" })
        .expect(200);

      expect(deployed.body.status).toBe("DEPLOYED");
      expect(deployed.body.deployedAt).not.toBeNull();

      const second = await adminAgent
        .post("/api/v1/admin/releases")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({
          version: v2,
          commitSha: "fedcba9876543210",
          environment: "staging",
        })
        .expect(201);

      releaseIds.push(second.body.id);

      await adminAgent
        .patch(`/api/v1/admin/releases/${second.body.id}/status`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "DEPLOYED" })
        .expect(409);

      const rolledBack = await adminAgent
        .patch(`/api/v1/admin/releases/${first.body.id}/status`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "ROLLED_BACK", notes: "Rolled back for e2e" })
        .expect(200);

      expect(rolledBack.body.status).toBe("ROLLED_BACK");

      await adminAgent
        .patch(`/api/v1/admin/releases/${second.body.id}/status`)
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", adminCsrf)
        .send({ status: "DEPLOYED" })
        .expect(200);

      const summary = await adminAgent
        .get("/api/v1/admin/releases/summary")
        .expect(200);

      expect(summary.body.currentReleases).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            environment: "staging",
            version: v2,
            status: "DEPLOYED",
          }),
        ]),
      );
    });

    it("validates environment configuration without leaking secrets", async () => {
      const response = await adminAgent
        .get("/api/v1/admin/releases/config-validation")
        .expect(200);

      const checks = response.body.checks as Array<{
        key: string;
        status: string;
        detail: string;
      }>;

      expect(checks.map((check) => check.key)).toEqual(
        expect.arrayContaining([
          "DATABASE_URL",
          "REDIS_URL",
          "SESSION_SECRET",
          "NODE_ENV",
        ]),
      );

      for (const check of checks) {
        expect(["ok", "warning", "error"]).toContain(check.status);
        expect(check.detail).not.toContain(process.env.DATABASE_URL ?? "@");
        expect(check.detail).not.toContain(process.env.REDIS_URL ?? "@");
      }

      expect(
        checks.find((check) => check.key === "SESSION_SECRET")?.status,
      ).toBe("ok");

      await auditorAgent.get("/api/v1/admin/releases").expect(200);
      await auditorAgent
        .post("/api/v1/admin/releases")
        .set("Origin", webOrigin)
        .set("X-CSRF-Token", auditorCsrf)
        .send({ version: "9.9.9", environment: "production" })
        .expect(403);
    });
  });
});

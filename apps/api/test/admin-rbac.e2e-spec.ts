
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

describe("Admin RBAC (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;

  const password = `SentinelPay-RBAC-${randomUUID()}!`;

  const userEmail = `rbac-user-${randomUUID()}@example.com`;
const adminEmail = `rbac-admin-${randomUUID()}@example.com`;
const profileEmail = `rbac-profile-${randomUUID()}@example.com`;
const injectionEmail = `rbac-injection-${randomUUID()}@example.com`;
const supportEmail = `rbac-support-${randomUUID()}@example.com`;
const auditorEmail = `rbac-auditor-${randomUUID()}@example.com`;
const supportAgentEmail = `rbac-support-agent-${randomUUID()}@example.com`;
const financeOfficerEmail = `rbac-finance-${randomUUID()}@example.com`;
const riskAnalystEmail = `rbac-risk-${randomUUID()}@example.com`;

  let customerAgent:
    | Awaited<ReturnType<typeof registerAndLogin>>
    | undefined;
  let adminAgent:
    | Awaited<ReturnType<typeof registerAndLogin>>
    | undefined;
  let supportAgent:
    | Awaited<ReturnType<typeof registerAndLogin>>
    | undefined;
  let auditorAgent:
    | Awaited<ReturnType<typeof registerAndLogin>>
    | undefined;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  async function registerAndLogin(email: string) {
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

    return agent;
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
        [
          [
            userEmail,
            adminEmail,
            profileEmail,
            injectionEmail,
            supportEmail,
            auditorEmail,
            supportAgentEmail,
            financeOfficerEmail,
            riskAnalystEmail,
          ],
        ],
      );

      await cleanupPool.end();
    }

    if (closeRedis) {
      closeRedis();
    }
  });

  it("rejects anonymous users from admin dashboard", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/admin/dashboard")
      .expect(401);
  });

  it("rejects USER role from admin dashboard", async () => {
    customerAgent = await registerAndLogin(userEmail);

    await customerAgent
      .get("/api/v1/admin/dashboard")
      .expect(403);
  });

  it("allows ADMIN role to access admin dashboard", async () => {
    adminAgent = await registerAndLogin(adminEmail);

    // Promote only through the isolated E2E database setup.
    const result = await cleanupPool.query(
      `UPDATE users
       SET role = 'ADMIN'
       WHERE email = $1
       RETURNING id`,
      [adminEmail],
    );

    expect(result.rowCount).toBe(1);

    const response = await adminAgent
      .get("/api/v1/admin/dashboard")
      .expect(200);

      expect(response.headers["cache-control"]).toBe(
  "private, no-store, no-cache, must-revalidate",
);

    expect(response.body.message).toBe("Admin access granted");
    expect(response.body.user.role).toBe("ADMIN");
    expect(response.body.user.email).toBe(adminEmail);
  });

it("allows USER to access their own profile", async () => {
  const userAgent = await registerAndLogin(profileEmail);

  const response = await userAgent
    .get("/api/v1/users/me")
    .expect(200);

  expect(response.body.user.role).toBe("CUSTOMER");
});

  it("lets support read customers but not wallets", async () => {
    supportAgent = await registerAndLogin(supportEmail);

    await cleanupPool.query(
      "UPDATE users SET role = 'SUPPORT' WHERE email = $1",
      [supportEmail],
    );

    await supportAgent
      .get("/api/v1/admin/users/page")
      .expect(200);

    await supportAgent
      .get("/api/v1/admin/wallets")
      .expect(403);
  });

  it("keeps auditors read-only", async () => {
    auditorAgent = await registerAndLogin(auditorEmail);

    await cleanupPool.query(
      "UPDATE users SET role = 'AUDITOR' WHERE email = $1",
      [auditorEmail],
    );

    await auditorAgent
      .get("/api/v1/admin/audit-logs")
      .expect(200);

    await auditorAgent
      .patch(`/api/v1/admin/users/${randomUUID()}/status`)
      .expect(403);
  });

  it("lets support read reports but blocks exports and system health", async () => {
    const agent = supportAgent!;

    await agent.get("/api/v1/admin/reports/financial").expect(200);

    await agent.get("/api/v1/admin/reports/transactions").expect(200);

    await agent
      .get("/api/v1/admin/reports/export?report=financial")
      .expect(403);

    await agent.get("/api/v1/admin/system/health").expect(403);
  });

  it("lets auditors export CSV reports and read system health", async () => {
    const agent = auditorAgent!;

    const customers = await agent
      .get("/api/v1/admin/reports/customers")
      .expect(200);

    expect(customers.body.summary.total).toBeGreaterThanOrEqual(0);

    const exported = await agent
      .get("/api/v1/admin/reports/export?report=customers")
      .expect(200)
      .expect("Content-Type", /text\/csv/);

    expect(exported.headers["content-disposition"]).toContain(
      "sentinelpay-customers_",
    );
    expect(exported.text).toContain("Section,Key,Value");

    const health = await agent
      .get("/api/v1/admin/system/health")
      .expect(200);

    expect(health.body.postgres.status).toBe("ok");
    expect(health.body.redis.status).toBe("ok");
    expect(health.body.backgroundJobs.configured).toBe(false);
  });

  it("rejects invalid report ranges", async () => {
    await supportAgent!
      .get(
        "/api/v1/admin/reports/financial?from=2026-02-01T00:00:00.000Z&to=2026-01-01T00:00:00.000Z",
      )
      .expect(400);
  });

  it("blocks customers from the enterprise RBAC endpoints", async () => {
    await customerAgent!
      .get("/api/v1/admin/roles")
      .expect(403);

    await customerAgent!
      .get("/api/v1/admin/fraud/summary")
      .expect(403);
  });

  it("grants SUPPORT_AGENT transfer access but not risk or role data", async () => {
    const agent = await registerAndLogin(supportAgentEmail);

    await cleanupPool.query(
      "UPDATE users SET role = 'SUPPORT_AGENT' WHERE email = $1",
      [supportAgentEmail],
    );

    await agent.get("/api/v1/admin/users/page").expect(200);
    await agent.get("/api/v1/admin/transactions").expect(200);
    await agent.get("/api/v1/admin/wallets").expect(403);
    await agent.get("/api/v1/admin/roles").expect(403);
    await agent.get("/api/v1/admin/fraud/summary").expect(403);
  });

  it("grants FINANCE_OFFICER wallet and risk read access only", async () => {
    const agent = await registerAndLogin(financeOfficerEmail);

    await cleanupPool.query(
      "UPDATE users SET role = 'FINANCE_OFFICER' WHERE email = $1",
      [financeOfficerEmail],
    );

    await agent.get("/api/v1/admin/wallets").expect(200);
    await agent.get("/api/v1/admin/fraud/summary").expect(200);
    await agent.get("/api/v1/admin/audit-logs").expect(200);
    await agent.get("/api/v1/admin/roles").expect(403);
    await agent.get("/api/v1/admin/system/health").expect(403);

    await agent
      .patch(`/api/v1/admin/users/${randomUUID()}/role`)
      .expect(403);
  });

  it("grants RISK_ANALYST risk read access without the security feed", async () => {
    const agent = await registerAndLogin(riskAnalystEmail);

    await cleanupPool.query(
      "UPDATE users SET role = 'RISK_ANALYST' WHERE email = $1",
      [riskAnalystEmail],
    );

    const fraud = await agent
      .get("/api/v1/admin/fraud/summary")
      .expect(200);

    expect(fraud.body.flaggedTransactions).toBeInstanceOf(Array);
    expect(fraud.body.reviewCounts).toHaveProperty("flagged");

    await agent.get("/api/v1/admin/transactions").expect(200);
    await agent.get("/api/v1/admin/security-events").expect(403);
    await agent.get("/api/v1/admin/roles").expect(403);
  });

  it("exposes the role catalog and fraud summary to admins", async () => {
    const roles = await adminAgent!
      .get("/api/v1/admin/roles")
      .expect(200);

    const customer = roles.body.roles.find(
      (entry: { role: string }) => entry.role === "CUSTOMER",
    );
    const admin = roles.body.roles.find(
      (entry: { role: string }) => entry.role === "ADMIN",
    );
    const risk = roles.body.roles.find(
      (entry: { role: string }) => entry.role === "RISK_ANALYST",
    );

    expect(customer.permissions).toContain("self:portal");
    expect(customer.staff).toBe(false);
    expect(admin.permissions).not.toContain("self:portal");
    expect(risk.permissions).toContain("fraud:read");
    expect(roles.body.permissions).toContain("fraud:read");

    const fraud = await adminAgent!
      .get("/api/v1/admin/fraud/summary")
      .expect(200);

    expect(fraud.body.riskCounts).toHaveProperty("failedSignIns24h");
    expect(fraud.body.riskEvents).toBeInstanceOf(Array);
  });

  it("rejects attempts to register with ADMIN role", async () => {
    const agent = request.agent(app.getHttpServer());

    const csrfResponse = await agent
      .get("/api/v1/auth/csrf")
      .expect(200);

    await agent
      .post("/api/v1/auth/register")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", csrfResponse.body.csrfToken)
      .send({
        email: injectionEmail,
        password,
        role: "ADMIN",
      })
      .expect(400);

    const result = await cleanupPool.query(
      "SELECT id FROM users WHERE email = $1",
      [injectionEmail],
    );

    expect(result.rowCount).toBe(0);
  });
});

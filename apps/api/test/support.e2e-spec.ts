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

describe("Support tickets (e2e)", () => {
  let app: INestApplication<App>;
  let closeRedis: (() => void) | undefined;
  let cleanupPool: Pool;

  const password = `SentinelPay-Support-${randomUUID()}!`;
  const customerEmail = `support-customer-${randomUUID()}@example.com`;
  const otherEmail = `support-other-${randomUUID()}@example.com`;
  const agentEmail = `support-agent-${randomUUID()}@example.com`;

  const webOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
  ).origin;

  let customerAgent: ReturnType<typeof request.agent>;
  let customerCsrf: string;
  let otherAgent: ReturnType<typeof request.agent>;
  let otherCsrf: string;
  let staffAgent: ReturnType<typeof request.agent>;
  let staffCsrf: string;
  let staffId: string;
  let ticketId: string;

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

    cleanupPool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });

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

    const staff = await registerAndLogin(agentEmail);
    staffAgent = staff.agent;
    staffCsrf = staff.csrfToken;
    staffId = staff.userId;

    await cleanupPool.query(
      "UPDATE users SET role = 'SUPPORT' WHERE email = $1",
      [agentEmail],
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (cleanupPool) {
      await cleanupPool.query(
        "DELETE FROM users WHERE email = ANY($1::varchar[])",
        [[customerEmail, otherEmail, agentEmail]],
      );

      await cleanupPool.end();
    }

    if (closeRedis) {
      await closeRedis();
    }
  });

  it("creates a ticket owned by the signed-in customer", async () => {
    const created = await customerAgent
      .post("/api/v1/support/tickets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        category: "TRANSACTION",
        subject: "Transfer has not arrived",
        description:
          "My transfer to the savings wallet is still pending after ten minutes.",
      })
      .expect(201);

    expect(created.body.reference).toMatch(/^SP-[0-9A-F]{8}$/);
    expect(created.body.status).toBe("OPEN");
    expect(created.body.priority).toBe("NORMAL");
    expect(created.body.messages).toHaveLength(1);
    expect(created.body.messages[0].authorRole).toBe("CUSTOMER");

    ticketId = created.body.id;

    const list = await customerAgent
      .get("/api/v1/support/tickets")
      .expect(200);

    expect(list.body.total).toBeGreaterThanOrEqual(1);
    expect(
      list.body.items.some(
        (ticket: { id: string }) => ticket.id === ticketId,
      ),
    ).toBe(true);
  });

  it("validates ticket input", async () => {
    await customerAgent
      .post("/api/v1/support/tickets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        category: "TRANSACTION",
        subject: "Bad",
        description: "Too short",
      })
      .expect(400);

    await customerAgent
      .post("/api/v1/support/tickets")
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({
        category: "UNKNOWN",
        subject: "This category is invalid",
        description: "The category must be one of the supported values.",
      })
      .expect(400);
  });

  it("prevents another customer from reading or replying to the ticket", async () => {
    await otherAgent
      .get(`/api/v1/support/tickets/${ticketId}`)
      .expect(404);

    await otherAgent
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", otherCsrf)
      .send({ body: "I should not be able to reply here." })
      .expect(404);

    const otherList = await otherAgent
      .get("/api/v1/support/tickets")
      .expect(200);

    expect(otherList.body.total).toBe(0);
  });

  it("accepts customer replies, closes the ticket, then rejects replies", async () => {
    const replied = await customerAgent
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ body: "Adding the transfer reference TRF-12345678." })
      .expect(201);

    expect(replied.body.messages).toHaveLength(2);

    const closed = await customerAgent
      .post(`/api/v1/support/tickets/${ticketId}/close`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .expect(200);

    expect(closed.body.status).toBe("CLOSED");
    expect(closed.body.closedAt).toEqual(expect.any(String));

    await customerAgent
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", customerCsrf)
      .send({ body: "This message must be rejected." })
      .expect(400);
  });

  it("lets support staff manage the queue while customers stay blocked", async () => {
    await customerAgent
      .get("/api/v1/admin/support/tickets")
      .expect(403);

    const summary = await staffAgent
      .get("/api/v1/admin/support/summary")
      .expect(200);

    expect(summary.body.byStatus.CLOSED).toBeGreaterThanOrEqual(1);

    const queue = await staffAgent
      .get("/api/v1/admin/support/tickets?status=CLOSED")
      .expect(200);

    const listed = queue.body.items.find(
      (ticket: { id: string }) => ticket.id === ticketId,
    );

    expect(listed).toBeDefined();
    expect(listed.customerEmail).toBe(customerEmail);

    const updated = await staffAgent
      .patch(`/api/v1/admin/support/tickets/${ticketId}`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", staffCsrf)
      .send({
        status: "IN_PROGRESS",
        priority: "HIGH",
        assignedTo: staffId,
      })
      .expect(200);

    expect(updated.body.status).toBe("IN_PROGRESS");
    expect(updated.body.priority).toBe("HIGH");
    expect(updated.body.assigneeEmail).toBe(agentEmail);

    const reply = await staffAgent
      .post(`/api/v1/admin/support/tickets/${ticketId}/messages`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", staffCsrf)
      .send({ body: "We are reviewing the transfer now." })
      .expect(201);

    expect(
      reply.body.messages.some(
        (message: { authorRole: string }) => message.authorRole === "STAFF",
      ),
    ).toBe(true);

    const internal = await staffAgent
      .post(`/api/v1/admin/support/tickets/${ticketId}/messages`)
      .set("Origin", webOrigin)
      .set("X-CSRF-Token", staffCsrf)
      .send({ body: "Internal note: verify the ledger.", internal: true })
      .expect(201);

    expect(
      internal.body.messages.some(
        (message: { internal: boolean }) => message.internal,
      ),
    ).toBe(true);

    const customerView = await customerAgent
      .get(`/api/v1/support/tickets/${ticketId}`)
      .expect(200);

    expect(
      customerView.body.messages.some(
        (message: { body: string }) =>
          message.body === "We are reviewing the transfer now.",
      ),
    ).toBe(true);
    expect(
      customerView.body.messages.some(
        (message: { body: string }) =>
          message.body.includes("Internal note"),
      ),
    ).toBe(false);
    expect(customerView.body.status).toBe("IN_PROGRESS");

    const notifications = await cleanupPool.query(
      `SELECT type FROM notifications
       WHERE user_id = (SELECT id FROM users WHERE email = $1)
         AND type = 'SUPPORT'`,
      [customerEmail],
    );

    expect(notifications.rowCount).toBeGreaterThan(0);
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import argon2 from "argon2";
import { randomUUID } from "node:crypto";

import { AuditService } from "../audit/audit.service.js";
import { DatabaseService } from "../common/database/database.service.js";
import type {
  ConsentType,
  PrivacyRequestQueryDto,
  RecordConsentDto,
  RetentionCategory,
} from "./dto/privacy.dto.js";

export interface ConsentState {
  consentType: ConsentType;
  documentVersion: string;
  granted: boolean;
  createdAt: Date;
}

export interface PrivacyRequestRow {
  id: string;
  reference: string;
  userId: string;
  userEmail?: string;
  requestType: "EXPORT" | "ERASURE";
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "REJECTED" | "CANCELLED";
  reason: string | null;
  resolutionNote: string | null;
  processedBy: string | null;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RetentionPolicyRow {
  dataCategory: string;
  description: string;
  legalBasis: string;
  retentionDays: number | null;
  action: "DELETE" | "ANONYMIZE" | "RETAIN";
  enabled: boolean;
  lastRunAt: Date | null;
  lastRunDeleted: number | null;
  updatedAt: Date;
}

interface RetentionTarget {
  table: string;
  predicate: string;
}

/**
 * Only fixed, non-financial tables appear here. Financial records
 * (transactions, ledger entries, wallets) are never reachable by the retention
 * runner.
 */
const RETENTION_TARGETS: Partial<
  Record<RetentionCategory, RetentionTarget[]>
> = {
  NOTIFICATIONS: [
    {
      table: "notifications",
      predicate: "created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  SESSION_TOKENS: [
    {
      table: "password_reset_tokens",
      predicate:
        "(used_at IS NOT NULL OR expires_at < NOW()) AND created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
    {
      table: "email_verification_tokens",
      predicate:
        "(used_at IS NOT NULL OR expires_at < NOW()) AND created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  OUTBOX_EVENTS: [
    {
      table: "event_outbox",
      predicate:
        "status = 'PUBLISHED' AND created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  WEBHOOK_DELIVERIES: [
    {
      table: "webhook_deliveries",
      predicate:
        "status IN ('DELIVERED', 'DEAD_LETTER') AND created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  SECURITY_EVENTS: [
    {
      table: "security_events",
      predicate: "created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  AUDIT_LOGS: [
    {
      table: "audit_logs",
      predicate: "created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  RISK_ASSESSMENTS: [
    {
      table: "transaction_risk_assessments",
      predicate: "created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
  PRIVACY_REQUESTS: [
    {
      table: "privacy_requests",
      predicate:
        "status IN ('COMPLETED', 'REJECTED', 'CANCELLED') AND created_at < NOW() - ($1::int * INTERVAL '1 day')",
    },
  ],
};

const REQUEST_COLUMNS = `
  id,
  reference,
  user_id AS "userId",
  request_type AS "requestType",
  status,
  reason,
  resolution_note AS "resolutionNote",
  processed_by AS "processedBy",
  processed_at AS "processedAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

// Queries that join another table (users) must qualify every column.
const REQUEST_COLUMNS_QUALIFIED = `
  r.id,
  r.reference,
  r.user_id AS "userId",
  r.request_type AS "requestType",
  r.status,
  r.reason,
  r.resolution_note AS "resolutionNote",
  r.processed_by AS "processedBy",
  r.processed_at AS "processedAt",
  r.created_at AS "createdAt",
  r.updated_at AS "updatedAt"
`;

const BATCH_SIZE = 5_000;
const MAX_BATCHES_PER_STATEMENT = 20;
const EXPORT_ROW_LIMIT = 10_000;

function reference(): string {
  return `SP-PR-${randomUUID().replace(/-/g, "").slice(0, 9).toUpperCase()}`;
}

function pagination(query: PrivacyRequestQueryDto) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

@Injectable()
export class PrivacyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async featureEnabled(key: string): Promise<boolean> {
    const result = await this.db.query<{ enabled: boolean }>(
      `SELECT enabled FROM feature_flags WHERE key = $1`,
      [key],
    );

    return result.rows[0]?.enabled === true;
  }

  private async recordAccess(input: {
    actorUserId: string | null;
    actorRole: string | null;
    subjectUserId: string;
    resource: string;
    action: "READ" | "EXPORT" | "ERASE" | "ANONYMIZE";
    purpose: string;
    recordCount: number;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.db.query(
      `
        INSERT INTO data_access_logs (
          actor_user_id, actor_role, subject_user_id, resource,
          action, purpose, record_count, metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      `,
      [
        input.actorUserId,
        input.actorRole,
        input.subjectUserId,
        input.resource,
        input.action,
        input.purpose,
        input.recordCount,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  }

  async listConsents(userId: string): Promise<{
    items: ConsentState[];
    historyCount: number;
  }> {
    const [latest, count] = await Promise.all([
      this.db.query<ConsentState>(
        `
          SELECT DISTINCT ON (consent_type)
            consent_type AS "consentType",
            document_version AS "documentVersion",
            granted,
            created_at AS "createdAt"
          FROM consents
          WHERE user_id = $1
          ORDER BY consent_type, created_at DESC
        `,
        [userId],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM consents WHERE user_id = $1`,
        [userId],
      ),
    ]);

    return {
      items: latest.rows,
      historyCount: Number(count.rows[0]?.total ?? "0"),
    };
  }

  async recordConsent(
    userId: string,
    dto: RecordConsentDto,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<ConsentState> {
    const result = await this.db.query<ConsentState>(
      `
        INSERT INTO consents (
          user_id, consent_type, document_version, granted,
          ip_address, user_agent
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING
          consent_type AS "consentType",
          document_version AS "documentVersion",
          granted,
          created_at AS "createdAt"
      `,
      [
        userId,
        dto.consentType,
        dto.documentVersion,
        dto.granted,
        ipAddress,
        userAgent,
      ],
    );

    await this.audit.record({
      actorUserId: userId,
      action: dto.granted ? "CONSENT_GRANTED" : "CONSENT_WITHDRAWN",
      targetType: "USER",
      targetId: userId,
      metadata: {
        consentType: dto.consentType,
        documentVersion: dto.documentVersion,
      },
      ipAddress,
      userAgent,
    });

    return result.rows[0];
  }

  async listOwnRequests(userId: string, query: PrivacyRequestQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters = ["r.user_id = $1"];
    const params: unknown[] = [userId];

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    if (query.type) {
      params.push(query.type);
      filters.push(`r.request_type = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query<PrivacyRequestRow>(
        `
          SELECT ${REQUEST_COLUMNS_QUALIFIED}
          FROM privacy_requests r
          ${where}
          ORDER BY r.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM privacy_requests r ${where}`,
        params,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  private async exportPayload(userId: string, role: string) {
    const [
      user,
      wallets,
      transactions,
      refunds,
      tickets,
      kyc,
      paymentMethods,
      goals,
      consents,
      notifications,
      templates,
    ] = await Promise.all([
      this.db.query<{
        id: string;
        email: string;
        role: string;
        status: string;
        email_verified_at: Date | null;
        created_at: Date;
        last_login_at: Date | null;
      }>(
        `
          SELECT id, email, role, status, email_verified_at, created_at,
                 last_login_at
          FROM users
          WHERE id = $1
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, name, currency, balance::TEXT AS balance, status,
                 created_at, updated_at
          FROM wallets
          WHERE user_id = $1
          ORDER BY created_at ASC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, reference, type, status, amount::TEXT AS amount,
                 fee_amount::TEXT AS "feeAmount", currency,
                 from_wallet_id AS "fromWalletId",
                 to_wallet_id AS "toWalletId", description,
                 created_at
          FROM transactions
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT $2
        `,
        [userId, EXPORT_ROW_LIMIT],
      ),
      this.db.query(
        `
          SELECT id, reference, transaction_id AS "transactionId",
                 amount::TEXT AS amount, currency, reason, status,
                 requested_at, decided_at, processed_at, created_at
          FROM refund_requests
          WHERE customer_user_id = $1
          ORDER BY created_at DESC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, reference, subject, category, priority, status,
                 created_at, updated_at
          FROM support_tickets
          WHERE user_id = $1
          ORDER BY created_at DESC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT status, legal_name AS "legalName", date_of_birth AS "dateOfBirth",
                 country, document_type AS "documentType",
                 document_last4 AS "documentLast4", submitted_at, reviewed_at
          FROM kyc_profiles
          WHERE user_id = $1
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, kind, label, account_last4 AS "accountLast4", currency,
                 status, created_at
          FROM payment_methods
          WHERE user_id = $1
          ORDER BY created_at DESC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, name, target_amount::TEXT AS "targetAmount", currency,
                 status, target_date AS "targetDate", wallet_id AS "walletId",
                 created_at
          FROM savings_goals
          WHERE user_id = $1
          ORDER BY created_at DESC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT consent_type AS "consentType",
                 document_version AS "documentVersion",
                 granted, created_at
          FROM consents
          WHERE user_id = $1
          ORDER BY created_at ASC
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT type, title, body, read_at AS "readAt", created_at
          FROM notifications
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT 500
        `,
        [userId],
      ),
      this.db.query(
        `
          SELECT id, name, from_wallet_id AS "fromWalletId",
                 to_wallet_id AS "toWalletId", amount::TEXT AS amount,
                 description, created_at
          FROM transfer_templates
          WHERE user_id = $1
        `,
        [userId],
      ),
    ]);

    const account = user.rows[0];

    if (!account) {
      throw new NotFoundException("Account not found");
    }

    return {
      formatVersion: "1.0",
      exportedAt: new Date().toISOString(),
      subject: account,
      role,
      wallets: wallets.rows,
      transactions: {
        items: transactions.rows,
        limit: EXPORT_ROW_LIMIT,
        truncated: transactions.rows.length === EXPORT_ROW_LIMIT,
      },
      refunds: refunds.rows,
      supportTickets: tickets.rows,
      kyc: kyc.rows[0] ?? null,
      paymentMethods: paymentMethods.rows,
      savingsGoals: goals.rows,
      consents: consents.rows,
      notifications: notifications.rows,
      transferTemplates: templates.rows,
    };
  }

  async createExport(
    userId: string,
    role: string,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<{ request: PrivacyRequestRow; payload: unknown }> {
    if (!(await this.featureEnabled("privacy.self_service_export"))) {
      throw new ForbiddenException(
        "Self-service data export is currently disabled",
      );
    }

    const inserted = await this.db.query<{ id: string }>(
      `
        INSERT INTO privacy_requests (reference, user_id, request_type, status)
        VALUES ($1, $2, 'EXPORT', 'PENDING')
        RETURNING id
      `,
      [reference(), userId],
    );

    const requestId = inserted.rows[0].id;

    try {
      const payload = await this.exportPayload(userId, role);
      const updated = await this.db.query<PrivacyRequestRow>(
        `
          UPDATE privacy_requests
          SET status = 'COMPLETED', processed_at = NOW(), updated_at = NOW(),
              resolution_note = 'Self-service export generated'
          WHERE id = $1
          RETURNING ${REQUEST_COLUMNS}
        `,
        [requestId],
      );

      const recordCount =
        payload.transactions.items.length +
        payload.wallets.length +
        payload.notifications.length +
        payload.refunds.length;
      await this.recordAccess({
        actorUserId: userId,
        actorRole: role,
        subjectUserId: userId,
        resource: "DATA_EXPORT",
        action: "EXPORT",
        purpose: "Customer self-service data portability request",
        recordCount,
        metadata: { requestReference: updated.rows[0].reference },
      });
      await this.audit.record({
        actorUserId: userId,
        action: "PRIVACY_EXPORT_COMPLETED",
        targetType: "PRIVACY_REQUEST",
        targetId: requestId,
        metadata: {
          reference: updated.rows[0].reference,
          recordCount,
        },
        ipAddress,
        userAgent,
      });

      return { request: updated.rows[0], payload };
    } catch (error) {
      await this.db.query(
        `
          UPDATE privacy_requests
          SET status = 'REJECTED', processed_at = NOW(), updated_at = NOW(),
              resolution_note = 'Export generation failed'
          WHERE id = $1
        `,
        [requestId],
      );
      throw error;
    }
  }

  async createErasure(
    userId: string,
    reason: string,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<PrivacyRequestRow> {
    const pending = await this.db.query(
      `
        SELECT 1 FROM privacy_requests
        WHERE user_id = $1
          AND request_type = 'ERASURE'
          AND status IN ('PENDING', 'PROCESSING')
        LIMIT 1
      `,
      [userId],
    );

    if ((pending.rowCount ?? 0) > 0) {
      throw new ConflictException(
        "An erasure request is already being processed",
      );
    }

    const inserted = await this.db.query<PrivacyRequestRow>(
      `
        INSERT INTO privacy_requests (
          reference, user_id, request_type, status, reason
        )
        VALUES ($1, $2, 'ERASURE', 'PENDING', $3)
        RETURNING ${REQUEST_COLUMNS}
      `,
      [reference(), userId, reason],
    );

    await this.audit.record({
      actorUserId: userId,
      action: "PRIVACY_ERASURE_REQUESTED",
      targetType: "PRIVACY_REQUEST",
      targetId: inserted.rows[0].id,
      metadata: { reference: inserted.rows[0].reference },
      ipAddress,
      userAgent,
    });

    return inserted.rows[0];
  }

  async listAll(query: PrivacyRequestQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    if (query.type) {
      params.push(query.type);
      filters.push(`r.request_type = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query<PrivacyRequestRow>(
        `
          SELECT ${REQUEST_COLUMNS_QUALIFIED}, u.email AS "userEmail"
          FROM privacy_requests r
          JOIN users u ON u.id = r.user_id
          ${where}
          ORDER BY r.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM privacy_requests r ${where}`,
        params,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async decideErasure(
    actorUserId: string,
    actorRole: string,
    requestId: string,
    action: "PROCESS" | "REJECT",
    note: string,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<PrivacyRequestRow & { summary?: Record<string, unknown> }> {
    if (action === "REJECT") {
      const result = await this.db.query<PrivacyRequestRow>(
        `
          UPDATE privacy_requests
          SET status = 'REJECTED', processed_by = $2, processed_at = NOW(),
              resolution_note = $3, updated_at = NOW()
          WHERE id = $1
            AND request_type = 'ERASURE'
            AND status IN ('PENDING', 'PROCESSING')
          RETURNING ${REQUEST_COLUMNS}
        `,
        [requestId, actorUserId, note],
      );

      if (!result.rows[0]) {
        throw new BadRequestException(
          "Only pending erasure requests can be rejected",
        );
      }

      await this.audit.record({
        actorUserId,
        action: "PRIVACY_ERASURE_REJECTED",
        targetType: "PRIVACY_REQUEST",
        targetId: requestId,
        metadata: { note },
        ipAddress,
        userAgent,
      });

      return result.rows[0];
    }

    const summary = await this.db.transaction(async (client) => {
      const locked = await client.query<PrivacyRequestRow>(
        `
          SELECT ${REQUEST_COLUMNS_QUALIFIED}
          FROM privacy_requests r
          WHERE r.id = $1 AND r.request_type = 'ERASURE'
          FOR UPDATE
        `,
        [requestId],
      );

      const request = locked.rows[0];

      if (!request) {
        throw new NotFoundException("Erasure request not found");
      }

      if (request.status !== "PENDING" && request.status !== "PROCESSING") {
        throw new BadRequestException(
          "Only pending erasure requests can be processed",
        );
      }

      const user = await client.query<{
        email: string;
        status: string;
        role: string;
      }>(
        `SELECT email, status, role FROM users WHERE id = $1 FOR UPDATE`,
        [request.userId],
      );

      if (!user.rows[0]) {
        throw new NotFoundException("Account not found");
      }

      if (user.rows[0].email.startsWith("erased+")) {
        throw new ConflictException("This account is already anonymised");
      }

      const balances = await client.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM wallets
          WHERE user_id = $1 AND balance <> 0
        `,
        [request.userId],
      );

      if (Number(balances.rows[0]?.total ?? "0") > 0) {
        throw new BadRequestException(
          "Wallets must have a zero balance before personal data can be erased",
        );
      }

      await client.query(`UPDATE privacy_requests SET status = 'PROCESSING' WHERE id = $1`, [
        requestId,
      ]);

      const financial = await client.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM transactions
          WHERE user_id = $1
        `,
        [request.userId],
      );

      const purged: Record<string, number> = {};

      for (const table of [
        "notifications",
        "mfa_recovery_codes",
        "user_sessions",
        "user_devices",
        "transfer_templates",
        "payment_methods",
        "consents",
        "password_reset_tokens",
        "email_verification_tokens",
      ]) {
        const deleted = await client.query(
          `DELETE FROM ${table} WHERE user_id = $1`,
          [request.userId],
        );
        purged[table] = deleted.rowCount ?? 0;
      }

      const unusableHash = await argon2.hash(randomUUID());
      await client.query(
        `
          UPDATE users
          SET email = $2,
              password_hash = $3,
              status = 'CLOSED',
              mfa_secret_encrypted = NULL,
              mfa_enabled_at = NULL,
              transaction_pin_hash = NULL,
              transaction_pin_set_at = NULL,
              failed_login_count = 0,
              locked_until = NULL,
              updated_at = NOW()
          WHERE id = $1
        `,
        [request.userId, `erased+${request.userId}@invalid.local`, unusableHash],
      );

      const retainedFinancial = Number(financial.rows[0]?.total ?? "0");
      const resolution = retainedFinancial
        ? "Non-financial personal data erased and account closed. Transaction, ledger, refund and KYC records were retained under statutory financial-record obligations."
        : "Non-financial personal data erased and account closed.";

      await client.query(
        `
          UPDATE privacy_requests
          SET status = 'COMPLETED', processed_by = $2, processed_at = NOW(),
              resolution_note = $3, updated_at = NOW()
          WHERE id = $1
        `,
        [requestId, actorUserId, resolution],
      );

      await client.query(
        `
          INSERT INTO data_access_logs (
            actor_user_id, actor_role, subject_user_id, resource,
            action, purpose, record_count, metadata
          )
          VALUES ($1, $2, $3, 'USER_PII', 'ERASE',
                  'Approved data subject erasure request', $4, $5::jsonb)
        `,
        [
          actorUserId,
          actorRole,
          request.userId,
          Object.values(purged).reduce((sum, value) => sum + value, 0),
          JSON.stringify({
            requestReference: request.reference,
            purged,
            retainedFinancialRecords: retainedFinancial,
            kycRetained: true,
          }),
        ],
      );

      return {
        requestId,
        purged,
        retainedFinancialRecords: retainedFinancial,
        kycRetained: true,
      };
    });

    await this.audit.record({
      actorUserId,
      action: "PRIVACY_ERASURE_COMPLETED",
      targetType: "PRIVACY_REQUEST",
      targetId: requestId,
      metadata: { note, retainedFinancialRecords: summary.retainedFinancialRecords },
      ipAddress,
      userAgent,
    });

    const result = await this.db.query<PrivacyRequestRow>(
      `SELECT ${REQUEST_COLUMNS_QUALIFIED} FROM privacy_requests r WHERE r.id = $1`,
      [requestId],
    );

    return { ...result.rows[0], summary };
  }

  async retentionPolicies(): Promise<RetentionPolicyRow[]> {
    const result = await this.db.query<RetentionPolicyRow>(
      `
        SELECT
          data_category AS "dataCategory",
          description,
          legal_basis AS "legalBasis",
          retention_days AS "retentionDays",
          action,
          enabled,
          last_run_at AS "lastRunAt",
          last_run_deleted AS "lastRunDeleted",
          updated_at AS "updatedAt"
        FROM data_retention_policies
        ORDER BY data_category
      `,
    );

    return result.rows;
  }

  async runRetention(
    actorUserId: string,
    execute: boolean,
    categories?: RetentionCategory[],
  ) {
    if (categories && categories.length > 0) {
      const financial = categories.filter(
        (category) => !RETENTION_TARGETS[category],
      );

      if (financial.length > 0) {
        throw new BadRequestException(
          `Categories are retained and cannot be purged: ${financial.join(", ")}`,
        );
      }
    }

    const policies = (await this.retentionPolicies()).filter(
      (policy) =>
        policy.enabled &&
        policy.action === "DELETE" &&
        policy.retentionDays !== null &&
        (!categories || categories.includes(policy.dataCategory as RetentionCategory)),
    );

    const results: Array<Record<string, unknown>> = [];

    for (const policy of policies) {
      const targets = RETENTION_TARGETS[policy.dataCategory as RetentionCategory];

      if (!targets) {
        continue;
      }

      let deleted = 0;
      const details: Array<{ table: string; deleted: number }> = [];

      for (const target of targets) {
        if (!execute) {
          const count = await this.db.query<{ total: string }>(
            `SELECT COUNT(*)::TEXT AS total FROM ${target.table} WHERE ${target.predicate}`,
            [policy.retentionDays],
          );
          const total = Number(count.rows[0]?.total ?? "0");
          deleted += total;
          details.push({ table: target.table, deleted: total });
          continue;
        }

        let tableDeleted = 0;
        let remaining = true;

        for (
          let batch = 0;
          batch < MAX_BATCHES_PER_STATEMENT && remaining;
          batch += 1
        ) {
          const result = await this.db.query(
            `
              WITH victim AS (
                SELECT id FROM ${target.table}
                WHERE ${target.predicate}
                LIMIT $2
              )
              DELETE FROM ${target.table} t
              USING victim
              WHERE t.id = victim.id
            `,
            [policy.retentionDays, BATCH_SIZE],
          );
          const affected = result.rowCount ?? 0;
          tableDeleted += affected;
          remaining = affected === BATCH_SIZE;
        }

        deleted += tableDeleted;
        details.push({ table: target.table, deleted: tableDeleted });
      }

      if (execute) {
        await this.db.query(
          `
            UPDATE data_retention_policies
            SET last_run_at = NOW(), last_run_deleted = $2, updated_at = NOW()
            WHERE data_category = $1
          `,
          [policy.dataCategory, deleted],
        );
      }

      results.push({
        dataCategory: policy.dataCategory,
        retentionDays: policy.retentionDays,
        execute,
        deleted,
        tables: details,
      });
    }

    if (execute) {
      await this.audit.record({
        actorUserId,
        action: "DATA_RETENTION_EXECUTED",
        targetType: "RETENTION_POLICY",
        metadata: { results },
      });
    }

    return { execute, results };
  }

  async accessLogs(query: PrivacyRequestQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT id, actor_user_id AS "actorUserId", actor_role AS "actorRole",
                 subject_user_id AS "subjectUserId", resource, action,
                 purpose, record_count AS "recordCount", metadata, created_at
          FROM data_access_logs
          ORDER BY created_at DESC
          LIMIT $1 OFFSET $2
        `,
        [pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM data_access_logs`,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async summary() {
    const result = await this.db.query<{
      pendingErasure: number;
      pendingExport: number;
      completedLast30Days: number;
      accessEvents24h: number;
    }>(
      `
        SELECT
          COUNT(*) FILTER (
            WHERE request_type = 'ERASURE' AND status IN ('PENDING', 'PROCESSING')
          )::INTEGER AS "pendingErasure",
          COUNT(*) FILTER (
            WHERE request_type = 'EXPORT' AND status IN ('PENDING', 'PROCESSING')
          )::INTEGER AS "pendingExport",
          COUNT(*) FILTER (
            WHERE status = 'COMPLETED' AND processed_at >= NOW() - INTERVAL '30 days'
          )::INTEGER AS "completedLast30Days",
          (SELECT COUNT(*)::INTEGER FROM data_access_logs
           WHERE created_at >= NOW() - INTERVAL '24 hours') AS "accessEvents24h"
        FROM privacy_requests
      `,
    );

    return result.rows[0];
  }
}

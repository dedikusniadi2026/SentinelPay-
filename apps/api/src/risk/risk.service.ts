import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";

import { AuditService } from "../audit/audit.service.js";
import { ROLE_LEVEL } from "../auth/permissions.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { toCsv } from "../common/csv/csv.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  formatMinorUnits,
  parseMinorUnits,
} from "../common/money/money.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { SecurityService } from "../security/security.service.js";
import type {
  AddCaseNoteDto,
  ComplianceExportQueryDto,
  CreateCaseDto,
  EscalateCaseDto,
  ReviewAlertDto,
  ReviewKycDto,
  RiskAssessmentQueryDto,
  RiskListQueryDto,
  SubmitKycDto,
  UpdateCaseDto,
} from "./dto/risk.dto.js";

interface RiskSettings {
  highValueIdr: bigint;
  highValueUsd: bigint;
  velocityWindowMinutes: number;
  velocityMaxTransactions: number;
}

interface MovementInput {
  transactionId: string;
  userId: string;
  type: "TRANSFER" | "WITHDRAWAL";
  amount: string;
  currency: "IDR" | "USD";
  fromWalletId?: string | null;
  toWalletId?: string | null;
}

const DEFAULT_SETTINGS: RiskSettings = {
  highValueIdr: 1_000_000_000n,
  highValueUsd: 1_000_00n,
  velocityWindowMinutes: 10,
  velocityMaxTransactions: 5,
};

const KYC_SUBMITTABLE = new Set([
  "NOT_STARTED",
  "REJECTED",
  "EXPIRED",
]);

const PRIORITY_RANK: Record<string, number> = {
  LOW: 0,
  NORMAL: 1,
  HIGH: 2,
  URGENT: 3,
};

function slaHoursFor(priority: string): number {
  switch (priority) {
    case "URGENT":
      return 4;
    case "HIGH":
      return 24;
    case "NORMAL":
      return 72;
    default:
      return 168;
  }
}

function reference(prefix: "AML" | "CMP"): string {
  return `${prefix}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)
    .toUpperCase()}`;
}

function pagination(query: RiskListQueryDto) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  return { page, pageSize, offset: (page - 1) * pageSize };
}

@Injectable()
export class RiskService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly security: SecurityService,
    private readonly notifications: NotificationsService,
  ) {}

  private async settings(): Promise<RiskSettings> {
    const result = await this.db.query<{
      key: string;
      value: unknown;
    }>(`SELECT key, value FROM system_settings`);

    const values = new Map(
      result.rows.map((row) => [row.key, row.value]),
    );

    try {
      return {
        highValueIdr: parseMinorUnits(
          String(
            values.get("risk.high_value_threshold_idr") ??
              "10000000.00",
          ),
        ),
        highValueUsd: parseMinorUnits(
          String(
            values.get("risk.high_value_threshold_usd") ?? "1000.00",
          ),
        ),
        velocityWindowMinutes: Math.max(
          1,
          Number(values.get("risk.velocity_window_minutes") ?? 10),
        ),
        velocityMaxTransactions: Math.max(
          1,
          Number(
            values.get("risk.velocity_max_transactions") ?? 5,
          ),
        ),
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  async assessMovement(
    client: PoolClient,
    input: MovementInput,
  ) {
    const settings = await this.settings();
    const amountMinor = parseMinorUnits(input.amount);
    const threshold =
      input.currency === "IDR"
        ? settings.highValueIdr
        : settings.highValueUsd;
    const signals: Array<{
      code: string;
      weight: number;
      detail: string;
    }> = [];

    if (amountMinor >= threshold) {
      signals.push({
        code: "HIGH_VALUE",
        weight: 30,
        detail: `Amount is at or above the ${formatMinorUnits(threshold)} ${input.currency} high-value threshold`,
      });
    }

    const velocity = await client.query<{ total: string }>(
      `
        SELECT COUNT(*)::TEXT AS total
        FROM transactions
        WHERE user_id = $1
          AND type IN ('TRANSFER', 'WITHDRAWAL')
          AND status IN ('PENDING', 'COMPLETED')
          AND created_at >= NOW() - ($2 || ' minutes')::INTERVAL
      `,
      [input.userId, String(settings.velocityWindowMinutes)],
    );
    const velocityCount = Number(velocity.rows[0]?.total ?? "0");

    if (velocityCount >= settings.velocityMaxTransactions) {
      signals.push({
        code: "VELOCITY",
        weight: 25,
        detail: `${velocityCount} outgoing transactions in the last ${settings.velocityWindowMinutes} minutes`,
      });
    }

    if (input.type === "TRANSFER" && input.toWalletId) {
      const beneficiary = await client.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM transactions
          WHERE user_id = $1
            AND type = 'TRANSFER'
            AND to_wallet_id = $2
            AND status = 'COMPLETED'
        `,
        [input.userId, input.toWalletId],
      );

      if (Number(beneficiary.rows[0]?.total ?? "0") <= 1) {
        signals.push({
          code: "NEW_BENEFICIARY",
          weight: 10,
          detail: "First transfer to this destination wallet",
        });
      }
    }

    const failedLogins = await client.query<{ total: string }>(
      `
        SELECT COUNT(*)::TEXT AS total
        FROM security_events
        WHERE user_id = $1
          AND event_type IN ('LOGIN_FAILED', 'ACCOUNT_LOCKED')
          AND created_at >= NOW() - INTERVAL '24 hours'
      `,
      [input.userId],
    );

    if (Number(failedLogins.rows[0]?.total ?? "0") >= 3) {
      signals.push({
        code: "RECENT_FAILED_LOGINS",
        weight: 15,
        detail: "Three or more failed sign-ins in the last 24 hours",
      });
    }

    const newDevices = await client.query<{ total: string }>(
      `
        SELECT COUNT(*)::TEXT AS total
        FROM user_devices
        WHERE user_id = $1
          AND first_seen_at >= NOW() - INTERVAL '24 hours'
      `,
      [input.userId],
    );

    if (Number(newDevices.rows[0]?.total ?? "0") > 0) {
      signals.push({
        code: "NEW_DEVICE",
        weight: 10,
        detail: "A new device signed in within the last 24 hours",
      });
    }

    const flaggedHistory = await client.query<{ total: string }>(
      `
        SELECT COUNT(*)::TEXT AS total
        FROM transactions
        WHERE user_id = $1
          AND review_status = 'FLAGGED'
          AND created_at >= NOW() - INTERVAL '30 days'
      `,
      [input.userId],
    );

    if (Number(flaggedHistory.rows[0]?.total ?? "0") > 0) {
      signals.push({
        code: "FLAGGED_HISTORY",
        weight: 15,
        detail: "Previous transfer flagged for review in the last 30 days",
      });
    }

    const baseline = await client.query<{
      total: string;
      average: string;
      deviation: string;
    }>(
      `
        SELECT
          COUNT(*)::TEXT AS "total",
          COALESCE(AVG(amount), 0)::TEXT AS "average",
          COALESCE(STDDEV_SAMP(amount), 0)::TEXT AS "deviation"
        FROM transactions
        WHERE user_id = $1
          AND type IN ('TRANSFER', 'WITHDRAWAL')
          AND status = 'COMPLETED'
          AND created_at >= NOW() - INTERVAL '90 days'
      `,
      [input.userId],
    );

    const baselineCount = Number(baseline.rows[0]?.total ?? "0");
    const baselineMean = Number(baseline.rows[0]?.average ?? "0");
    const baselineDeviation = Number(baseline.rows[0]?.deviation ?? "0");
    const amountValue = Number(amountMinor);

    if (baselineCount >= 5 && baselineDeviation > 0) {
      const deviationMultiple =
        (amountValue - baselineMean) / baselineDeviation;

      if (deviationMultiple >= 3) {
        signals.push({
          code: "AMOUNT_ANOMALY",
          weight: 20,
          detail:
            `Amount is ${deviationMultiple.toFixed(1)} standard deviations ` +
            `above the 90-day average of ${formatMinorUnits(
              BigInt(Math.round(baselineMean)),
            )} ${input.currency}`,
        });
      }
    }

    if (input.type === "TRANSFER") {
      const beneficiaries = await client.query<{ total: string }>(
        `
          SELECT COUNT(DISTINCT to_wallet_id)::TEXT AS "total"
          FROM transactions
          WHERE user_id = $1
            AND type = 'TRANSFER'
            AND status IN ('PENDING', 'COMPLETED')
            AND to_wallet_id IS NOT NULL
            AND created_at >= NOW() - INTERVAL '24 hours'
        `,
        [input.userId],
      );
      const beneficiaryCount = Number(beneficiaries.rows[0]?.total ?? "0");

      if (beneficiaryCount >= 3) {
        signals.push({
          code: "BENEFICIARY_BURST",
          weight: 15,
          detail: `${beneficiaryCount} distinct beneficiaries in the last 24 hours`,
        });
      }
    }

    const sharedDevices = await client.query<{ total: string }>(
      `
        SELECT COUNT(DISTINCT other.user_id)::TEXT AS "total"
        FROM user_devices mine
        INNER JOIN user_devices other
          ON other.device_hash = mine.device_hash
         AND other.user_id <> mine.user_id
        WHERE mine.user_id = $1
          AND mine.revoked_at IS NULL
          AND other.revoked_at IS NULL
      `,
      [input.userId],
    );

    if (Number(sharedDevices.rows[0]?.total ?? "0") > 0) {
      signals.push({
        code: "SHARED_DEVICE",
        weight: 20,
        detail: "A registered device is also linked to another account",
      });
    }

    const score = Math.min(
      100,
      signals.reduce((total, signal) => total + signal.weight, 0),
    );
    const level = score >= 70 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW";
    const decision = level === "HIGH" ? "PENDING" : "CLEARED";

    await client.query(
      `
        INSERT INTO transaction_risk_assessments (
          transaction_id, user_id, score, level, signals,
          model_version, decision
        )
        VALUES ($1, $2, $3, $4, $5::jsonb, 'rules-v1', $6)
        ON CONFLICT (transaction_id) DO NOTHING
      `,
      [
        input.transactionId,
        input.userId,
        score,
        level,
        JSON.stringify(signals),
        decision,
      ],
    );

    if (level === "HIGH") {
      await client.query(
        `
          UPDATE transactions
          SET review_status = 'FLAGGED'
          WHERE id = $1 AND review_status = 'UNREVIEWED'
        `,
        [input.transactionId],
      );

      const alertReference = reference("AML");
      const severity = score >= 90 ? "CRITICAL" : "HIGH";

      await client.query(
        `
          INSERT INTO aml_alerts (
            reference, transaction_id, user_id, rule_code,
            severity, risk_score, details
          )
          VALUES ($1, $2, $3, 'RISK_SCORE_HIGH', $4, $5, $6::jsonb)
        `,
        [
          alertReference,
          input.transactionId,
          input.userId,
          severity,
          score,
          JSON.stringify({
            signals,
            amount: input.amount,
            currency: input.currency,
            type: input.type,
          }),
        ],
      );

      if (score >= 90) {
        const createdCase = await client.query<{ id: string }>(
          `
            INSERT INTO compliance_cases (
              reference, user_id, case_type, priority, summary,
              created_by, sla_due_at
            )
            VALUES ($1, $2, 'AML', 'URGENT', $3, NULL, NOW() + INTERVAL '4 hours')
            RETURNING id
          `,
          [
            reference("CMP"),
            input.userId,
            `Automated risk score ${score} on transaction ${input.transactionId}`,
          ],
        );

        await client.query(
          `
            INSERT INTO compliance_case_events (
              case_id, event_type, detail
            )
            VALUES ($1, 'CREATED', $2::jsonb)
          `,
          [
            createdCase.rows[0].id,
            JSON.stringify({
              source: "risk-engine",
              score,
              transactionId: input.transactionId,
            }),
          ],
        );
      }
    }

    return {
      score,
      level,
      decision,
      assessmentVersion: "rules-v1",
      signals,
    };
  }

  async getKyc(userId: string) {
    const result = await this.db.query(
      `
        SELECT
          user_id AS "userId",
          status,
          legal_name AS "legalName",
          date_of_birth AS "dateOfBirth",
          country,
          document_type AS "documentType",
          document_last4 AS "documentLast4",
          submitted_at AS "submittedAt",
          reviewed_at AS "reviewedAt",
          rejection_reason AS "rejectionReason"
        FROM kyc_profiles
        WHERE user_id = $1
      `,
      [userId],
    );

    return (
      result.rows[0] ?? {
        userId,
        status: "NOT_STARTED",
        legalName: null,
        dateOfBirth: null,
        country: null,
        documentType: null,
        documentLast4: null,
        submittedAt: null,
        reviewedAt: null,
        rejectionReason: null,
      }
    );
  }

  async submitKyc(userId: string, dto: SubmitKycDto) {
    const existing = await this.getKyc(userId);

    if (existing.status === "PENDING") {
      throw new ConflictException("KYC is already pending review");
    }

    if (existing.status === "APPROVED") {
      throw new ConflictException("KYC is already approved");
    }

    if (!KYC_SUBMITTABLE.has(existing.status)) {
      throw new ConflictException(
        `KYC cannot be submitted from status ${existing.status}`,
      );
    }

    const birthDate = new Date(`${dto.dateOfBirth}T00:00:00.000Z`);

    if (Number.isNaN(birthDate.getTime())) {
      throw new BadRequestException("dateOfBirth is invalid");
    }

    const age =
      (Date.now() - birthDate.getTime()) / (365.25 * 86_400_000);

    if (age < 18) {
      throw new BadRequestException(
        "Customers must be at least 18 years old",
      );
    }

    await this.db.query(
      `
        INSERT INTO kyc_profiles (
          user_id, status, legal_name, date_of_birth, country,
          document_type, document_last4, submitted_at,
          rejection_reason, reviewed_by, reviewed_at, updated_at
        )
        VALUES (
          $1, 'PENDING', $2, $3::date, $4, $5, $6, NOW(),
          NULL, NULL, NULL, NOW()
        )
        ON CONFLICT (user_id) DO UPDATE SET
          status = 'PENDING',
          legal_name = EXCLUDED.legal_name,
          date_of_birth = EXCLUDED.date_of_birth,
          country = EXCLUDED.country,
          document_type = EXCLUDED.document_type,
          document_last4 = EXCLUDED.document_last4,
          submitted_at = NOW(),
          rejection_reason = NULL,
          reviewed_by = NULL,
          reviewed_at = NULL,
          updated_at = NOW()
      `,
      [
        userId,
        dto.legalName.trim(),
        dto.dateOfBirth,
        dto.country.toUpperCase(),
        dto.documentType,
        dto.documentLast4,
      ],
    );

    await this.notifications.notify(
      userId,
      "KYC",
      "Identity verification submitted",
      "Your details were submitted for manual review. You will be notified when a decision is recorded.",
    );

    return this.getKyc(userId);
  }

  async listKyc(query: RiskListQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`k.status = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(u.email ILIKE $${params.length} OR k.legal_name ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            k.user_id AS "userId",
            u.email,
            k.status,
            k.legal_name AS "legalName",
            k.date_of_birth AS "dateOfBirth",
            k.country,
            k.document_type AS "documentType",
            k.document_last4 AS "documentLast4",
            k.submitted_at AS "submittedAt",
            k.reviewed_at AS "reviewedAt",
            k.rejection_reason AS "rejectionReason",
            reviewer.email AS "reviewedByEmail"
          FROM kyc_profiles k
          INNER JOIN users u ON u.id = k.user_id
          LEFT JOIN users reviewer ON reviewer.id = k.reviewed_by
          ${where}
          ORDER BY k.submitted_at DESC NULLS LAST, k.updated_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM kyc_profiles k
          INNER JOIN users u ON u.id = k.user_id
          ${where}
        `,
        countParams,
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

  async reviewKyc(
    reviewer: AuthenticatedUser,
    userId: string,
    dto: ReviewKycDto,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    if (reviewer.id === userId) {
      throw new ForbiddenException(
        "You cannot review your own KYC submission",
      );
    }

    if (dto.decision === "REJECTED" && !dto.reason?.trim()) {
      throw new BadRequestException(
        "A rejection reason is required",
      );
    }

    const current = await this.getKyc(userId);

    if (current.status !== "PENDING") {
      throw new ConflictException(
        `KYC cannot be reviewed from status ${current.status}`,
      );
    }

    const result = await this.db.query(
      `
        UPDATE kyc_profiles
        SET status = $1,
            reviewed_by = $2,
            reviewed_at = NOW(),
            rejection_reason = $3,
            updated_at = NOW()
        WHERE user_id = $4 AND status = 'PENDING'
        RETURNING user_id
      `,
      [
        dto.decision,
        reviewer.id,
        dto.decision === "REJECTED" ? dto.reason?.trim() : null,
        userId,
      ],
    );

    if ((result.rowCount ?? 0) === 0) {
      throw new ConflictException("KYC submission changed; retry");
    }

    await this.audit.record({
      actorUserId: reviewer.id,
      action: `KYC_${dto.decision}`,
      targetType: "USER",
      targetId: userId,
      metadata: { reason: dto.reason ?? null },
      ipAddress,
      userAgent,
    });

    await this.notifications.notify(
      userId,
      "KYC",
      dto.decision === "APPROVED"
        ? "Identity verification approved"
        : "Identity verification rejected",
      dto.decision === "APPROVED"
        ? "Your identity review was approved."
        : `Your identity review was rejected: ${dto.reason}`,
    );

    return this.getKyc(userId);
  }

  async summary() {
    const result = await this.db.query<{
      pending_kyc: string;
      open_alerts: string;
      critical_alerts: string;
      open_cases: string;
      escalated_cases: string;
      overdue_cases: string;
      frozen_accounts: string;
      high_risk_transactions: string;
    }>(`
      SELECT
        (SELECT COUNT(*)::TEXT FROM kyc_profiles WHERE status = 'PENDING') AS pending_kyc,
        (SELECT COUNT(*)::TEXT FROM aml_alerts WHERE status IN ('OPEN', 'INVESTIGATING')) AS open_alerts,
        (SELECT COUNT(*)::TEXT FROM aml_alerts WHERE severity = 'CRITICAL' AND status IN ('OPEN', 'INVESTIGATING')) AS critical_alerts,
        (SELECT COUNT(*)::TEXT FROM compliance_cases WHERE status IN ('OPEN', 'INVESTIGATING')) AS open_cases,
        (SELECT COUNT(*)::TEXT FROM compliance_cases WHERE escalation_level > 0 AND status IN ('OPEN', 'INVESTIGATING')) AS escalated_cases,
        (SELECT COUNT(*)::TEXT FROM compliance_cases WHERE sla_due_at < NOW() AND status IN ('OPEN', 'INVESTIGATING')) AS overdue_cases,
        (SELECT COUNT(*)::TEXT FROM users WHERE status = 'SUSPENDED') AS frozen_accounts,
        (SELECT COUNT(*)::TEXT FROM transaction_risk_assessments WHERE level = 'HIGH') AS high_risk_transactions
    `);

    const row = result.rows[0];

    return {
      pendingKyc: Number(row.pending_kyc),
      openAlerts: Number(row.open_alerts),
      criticalAlerts: Number(row.critical_alerts),
      openCases: Number(row.open_cases),
      escalatedCases: Number(row.escalated_cases),
      overdueCases: Number(row.overdue_cases),
      frozenAccounts: Number(row.frozen_accounts),
      highRiskTransactions: Number(row.high_risk_transactions),
    };
  }

  async listAlerts(query: RiskListQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`a.status = $${params.length}`);
    }

    if (query.severity) {
      params.push(query.severity);
      filters.push(`a.severity = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(a.reference ILIKE $${params.length} OR u.email ILIKE $${params.length} OR a.rule_code ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            a.id,
            a.reference,
            a.rule_code AS "ruleCode",
            a.severity,
            a.status,
            a.risk_score AS "riskScore",
            a.details,
            a.created_at AS "createdAt",
            a.resolved_at AS "resolvedAt",
            a.resolution_note AS "resolutionNote",
            u.email,
            a.user_id AS "userId",
            a.transaction_id AS "transactionId",
            t.reference AS "transactionReference",
            assignee.email AS "assignedToEmail"
          FROM aml_alerts a
          INNER JOIN users u ON u.id = a.user_id
          LEFT JOIN transactions t ON t.id = a.transaction_id
          LEFT JOIN users assignee ON assignee.id = a.assigned_to
          ${where}
          ORDER BY
            CASE a.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
            a.created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM aml_alerts a
          INNER JOIN users u ON u.id = a.user_id
          ${where}
        `,
        countParams,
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

  async reviewAlert(
    reviewer: AuthenticatedUser,
    alertId: string,
    dto: ReviewAlertDto,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    const alert = await this.db.query<{
      user_id: string;
      reference: string;
    }>(
      `SELECT user_id, reference FROM aml_alerts WHERE id = $1`,
      [alertId],
    );

    if (!alert.rows[0]) {
      throw new NotFoundException("Alert not found");
    }

    const resolved =
      dto.status === "RESOLVED" || dto.status === "DISMISSED";

    await this.db.query(
      `
        UPDATE aml_alerts
        SET status = $1,
            assigned_to = COALESCE($2, assigned_to),
            resolution_note = $3,
            resolved_at = CASE WHEN $4 THEN NOW() ELSE NULL END
        WHERE id = $5
      `,
      [
        dto.status,
        dto.assignedTo ?? null,
        dto.resolutionNote?.trim() || null,
        resolved,
        alertId,
      ],
    );

    await this.audit.record({
      actorUserId: reviewer.id,
      action: "AML_ALERT_REVIEWED",
      targetType: "AML_ALERT",
      targetId: alertId,
      metadata: {
        status: dto.status,
        assignedTo: dto.assignedTo ?? null,
        reference: alert.rows[0].reference,
      },
      ipAddress,
      userAgent,
    });

    return { id: alertId, status: dto.status };
  }

  async listAssessments(query: RiskAssessmentQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.level) {
      params.push(query.level);
      filters.push(`a.level = $${params.length}`);
    }

    if (query.decision) {
      params.push(query.decision);
      filters.push(`a.decision = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            a.id,
            a.transaction_id AS "transactionId",
            a.user_id AS "userId",
            u.email AS "userEmail",
            a.score,
            a.level,
            a.decision,
            a.model_version AS "assessmentVersion",
            a.signals,
            a.created_at AS "createdAt",
            t.reference AS "transactionReference",
            t.type AS "transactionType",
            t.amount::TEXT AS "amount",
            t.currency
          FROM transaction_risk_assessments a
          INNER JOIN transactions t ON t.id = a.transaction_id
          INNER JOIN users u ON u.id = a.user_id
          ${where}
          ORDER BY a.created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS "total"
          FROM transaction_risk_assessments a
          ${where}
        `,
        countParams,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      ruleSet: "rules-v1",
    };
  }

  async getAssessment(transactionId: string) {
    const result = await this.db.query<{
      id: string;
      transactionId: string;
      userId: string;
      userEmail: string;
      score: number;
      level: string;
      decision: string;
      assessmentVersion: string;
      signals: Array<{ code: string; weight: number; detail: string }>;
      createdAt: string;
      transactionReference: string;
      transactionType: string;
      transactionStatus: string;
      amount: string;
      currency: string;
    }>(
      `
        SELECT
          a.id,
          a.transaction_id AS "transactionId",
          a.user_id AS "userId",
          u.email AS "userEmail",
          a.score,
          a.level,
          a.decision,
          a.model_version AS "assessmentVersion",
          a.signals,
          a.created_at AS "createdAt",
          t.reference AS "transactionReference",
          t.type AS "transactionType",
          t.status AS "transactionStatus",
          t.amount::TEXT AS "amount",
          t.currency
        FROM transaction_risk_assessments a
        INNER JOIN transactions t ON t.id = a.transaction_id
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.transaction_id = $1
      `,
      [transactionId],
    );

    const assessment = result.rows[0];

    if (!assessment) {
      throw new NotFoundException("Risk assessment not found");
    }

    const signals = Array.isArray(assessment.signals)
      ? assessment.signals
      : [];

    return {
      ...assessment,
      signals,
      explanation: {
        ruleSet: assessment.assessmentVersion,
        decision: assessment.decision,
        totalWeight: signals.reduce(
          (total, signal) => total + Number(signal.weight ?? 0),
          0,
        ),
        cappedAt: 100,
        findings: signals.map((signal) => ({
          code: signal.code,
          weight: signal.weight,
          detail: signal.detail,
        })),
        note:
          "Deterministic rule evaluation. No machine-learning model is used " +
          "and no signal is based on protected personal attributes.",
      },
    };
  }

  async listCases(query: RiskListQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`c.status = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(c.reference ILIKE $${params.length} OR u.email ILIKE $${params.length} OR c.summary ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            c.id,
            c.reference,
            c.case_type AS "caseType",
            c.status,
            c.priority,
            c.summary,
            c.created_at AS "createdAt",
            c.updated_at AS "updatedAt",
            c.closed_at AS "closedAt",
            c.escalation_level AS "escalationLevel",
            c.escalation_reason AS "escalationReason",
            c.escalated_at AS "escalatedAt",
            c.sla_due_at AS "slaDueAt",
            (
              c.sla_due_at IS NOT NULL
              AND c.sla_due_at < NOW()
              AND c.status IN ('OPEN', 'INVESTIGATING')
            ) AS "slaOverdue",
            u.email,
            c.user_id AS "userId",
            assignee.email AS "assignedToEmail",
            creator.email AS "createdByEmail"
          FROM compliance_cases c
          INNER JOIN users u ON u.id = c.user_id
          LEFT JOIN users assignee ON assignee.id = c.assigned_to
          LEFT JOIN users creator ON creator.id = c.created_by
          ${where}
          ORDER BY
            CASE c.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,
            c.escalation_level DESC,
            c.created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM compliance_cases c
          INNER JOIN users u ON u.id = c.user_id
          ${where}
        `,
        countParams,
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

  async getCase(caseId: string) {
    const caseResult = await this.db.query(
      `
        SELECT
          c.id,
          c.reference,
          c.case_type AS "caseType",
          c.status,
          c.priority,
          c.summary,
          c.created_at AS "createdAt",
          c.updated_at AS "updatedAt",
          c.closed_at AS "closedAt",
          c.escalation_level AS "escalationLevel",
          c.escalation_reason AS "escalationReason",
          c.escalated_at AS "escalatedAt",
          c.sla_due_at AS "slaDueAt",
          (
            c.sla_due_at IS NOT NULL
            AND c.sla_due_at < NOW()
            AND c.status IN ('OPEN', 'INVESTIGATING')
          ) AS "slaOverdue",
          u.email,
          c.user_id AS "userId",
          assignee.email AS "assignedToEmail",
          creator.email AS "createdByEmail",
          escalator.email AS "escalatedByEmail"
        FROM compliance_cases c
        INNER JOIN users u ON u.id = c.user_id
        LEFT JOIN users assignee ON assignee.id = c.assigned_to
        LEFT JOIN users creator ON creator.id = c.created_by
        LEFT JOIN users escalator ON escalator.id = c.escalated_by
        WHERE c.id = $1
      `,
      [caseId],
    );

    if (!caseResult.rows[0]) {
      throw new NotFoundException("Case not found");
    }

    const notes = await this.db.query(
      `
        SELECT
          n.id,
          n.body,
          n.created_at AS "createdAt",
          u.email AS "authorEmail"
        FROM compliance_case_notes n
        LEFT JOIN users u ON u.id = n.author_user_id
        WHERE n.case_id = $1
        ORDER BY n.created_at ASC
      `,
      [caseId],
    );

    const events = await this.db.query(
      `
        SELECT
          e.id,
          e.event_type AS "eventType",
          e.from_status AS "fromStatus",
          e.to_status AS "toStatus",
          e.from_priority AS "fromPriority",
          e.to_priority AS "toPriority",
          e.detail,
          e.created_at AS "createdAt",
          u.email AS "actorEmail"
        FROM compliance_case_events e
        LEFT JOIN users u ON u.id = e.actor_user_id
        WHERE e.case_id = $1
        ORDER BY e.created_at ASC
      `,
      [caseId],
    );

    const escalations = await this.db.query(
      `
        SELECT
          e.id,
          e.from_priority AS "fromPriority",
          e.to_priority AS "toPriority",
          e.escalation_level AS "escalationLevel",
          e.reason,
          e.created_at AS "createdAt",
          u.email AS "escalatedByEmail"
        FROM compliance_case_escalations e
        LEFT JOIN users u ON u.id = e.escalated_by
        WHERE e.case_id = $1
        ORDER BY e.created_at ASC
      `,
      [caseId],
    );

    return {
      ...caseResult.rows[0],
      notes: notes.rows,
      events: events.rows,
      escalations: escalations.rows,
    };
  }

  async createCase(
    creator: AuthenticatedUser,
    dto: CreateCaseDto,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    const user = await this.db.query(`SELECT 1 FROM users WHERE id = $1`, [
      dto.userId,
    ]);

    if (!user.rows[0]) {
      throw new NotFoundException("Customer not found");
    }

    const caseReference = reference("CMP");

    const result = await this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO compliance_cases (
            reference, user_id, case_type, priority, summary,
            assigned_to, created_by, sla_due_at
          )
          VALUES (
            $1, $2, $3, $4::varchar, $5, $6, $7,
            NOW() + (
              CASE $4::varchar
                WHEN 'URGENT' THEN INTERVAL '4 hours'
                WHEN 'HIGH' THEN INTERVAL '24 hours'
                WHEN 'NORMAL' THEN INTERVAL '72 hours'
                ELSE INTERVAL '7 days'
              END
            )
          )
          RETURNING id
        `,
        [
          caseReference,
          dto.userId,
          dto.caseType,
          dto.priority,
          dto.summary.trim(),
          dto.assignedTo ?? null,
          creator.id,
        ],
      );

      await client.query(
        `
          INSERT INTO compliance_case_events (
            case_id, event_type, actor_user_id, detail
          )
          VALUES ($1, 'CREATED', $2, $3::jsonb)
        `,
        [
          inserted.rows[0].id,
          creator.id,
          JSON.stringify({
            caseType: dto.caseType,
            priority: dto.priority,
          }),
        ],
      );

      return inserted.rows[0];
    });

    await this.audit.record({
      actorUserId: creator.id,
      action: "COMPLIANCE_CASE_CREATED",
      targetType: "COMPLIANCE_CASE",
      targetId: result.id,
      metadata: { reference: caseReference, caseType: dto.caseType },
      ipAddress,
      userAgent,
    });

    return this.getCase(result.id);
  }

  async updateCase(
    actor: AuthenticatedUser,
    caseId: string,
    dto: UpdateCaseDto,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    await this.db.transaction(async (client) => {
      const current = await client.query<{
        status: string;
        priority: string;
        assigned_to: string | null;
      }>(
        `
          SELECT status, priority, assigned_to
          FROM compliance_cases
          WHERE id = $1
          FOR UPDATE
        `,
        [caseId],
      );

      if (!current.rows[0]) {
        throw new NotFoundException("Case not found");
      }

      const before = current.rows[0];
      const closing = dto.status === "RESOLVED" || dto.status === "CLOSED";
      const statusChanged =
        dto.status !== undefined && dto.status !== before.status;
      const assignedChanged =
        dto.assignedTo !== undefined && dto.assignedTo !== before.assigned_to;

      await client.query(
        `
          UPDATE compliance_cases
          SET status = COALESCE($1, status),
              priority = COALESCE($2, priority),
              assigned_to = COALESCE($3, assigned_to),
              closed_at = CASE WHEN $4 THEN NOW() ELSE closed_at END,
              updated_at = NOW()
          WHERE id = $5
        `,
        [
          dto.status ?? null,
          dto.priority ?? null,
          dto.assignedTo ?? null,
          closing,
          caseId,
        ],
      );

      const eventType = statusChanged
        ? "STATUS_CHANGED"
        : assignedChanged
          ? "ASSIGNED"
          : "UPDATED";

      await client.query(
        `
          INSERT INTO compliance_case_events (
            case_id, event_type, actor_user_id,
            from_status, to_status, from_priority, to_priority, detail
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
        `,
        [
          caseId,
          eventType,
          actor.id,
          before.status,
          dto.status ?? before.status,
          before.priority,
          dto.priority ?? before.priority,
          JSON.stringify({
            assignedTo: dto.assignedTo ?? before.assigned_to,
          }),
        ],
      );
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "COMPLIANCE_CASE_UPDATED",
      targetType: "COMPLIANCE_CASE",
      targetId: caseId,
      metadata: { ...dto },
      ipAddress,
      userAgent,
    });

    return this.getCase(caseId);
  }

  async escalateCase(
    actor: AuthenticatedUser,
    caseId: string,
    dto: EscalateCaseDto,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    const outcome = await this.db.transaction(async (client) => {
      const current = await client.query<{
        status: string;
        priority: string;
        escalation_level: number;
      }>(
        `
          SELECT status, priority, escalation_level
          FROM compliance_cases
          WHERE id = $1
          FOR UPDATE
        `,
        [caseId],
      );

      const existing = current.rows[0];

      if (!existing) {
        throw new NotFoundException("Case not found");
      }

      if (existing.status === "RESOLVED" || existing.status === "CLOSED") {
        throw new BadRequestException("Resolved or closed cases cannot be escalated");
      }

      const nextLevel = Math.min(3, existing.escalation_level + 1);
      const nextPriority =
        PRIORITY_RANK[dto.priority] > PRIORITY_RANK[existing.priority]
          ? dto.priority
          : existing.priority;
      const slaHours = dto.slaHours ?? slaHoursFor(nextPriority);

      await client.query(
        `
          UPDATE compliance_cases
          SET escalation_level = $2,
              escalation_reason = $3,
              escalated_by = $4,
              escalated_at = NOW(),
              priority = $5,
              sla_due_at = NOW() + make_interval(hours => $6),
              updated_at = NOW()
          WHERE id = $1
        `,
        [caseId, nextLevel, dto.reason.trim(), actor.id, nextPriority, slaHours],
      );

      await client.query(
        `
          INSERT INTO compliance_case_escalations (
            case_id, from_priority, to_priority, escalation_level,
            reason, escalated_by
          )
          VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          caseId,
          existing.priority,
          nextPriority,
          nextLevel,
          dto.reason.trim(),
          actor.id,
        ],
      );

      await client.query(
        `
          INSERT INTO compliance_case_events (
            case_id, event_type, actor_user_id,
            from_status, to_status, from_priority, to_priority, detail
          )
          VALUES ($1, 'ESCALATED', $2, $3, $3, $4, $5, $6::jsonb)
        `,
        [
          caseId,
          actor.id,
          existing.status,
          existing.priority,
          nextPriority,
          JSON.stringify({
            reason: dto.reason.trim(),
            escalationLevel: nextLevel,
            slaHours,
          }),
        ],
      );

      return { level: nextLevel, priority: nextPriority, slaHours };
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "COMPLIANCE_CASE_ESCALATED",
      targetType: "COMPLIANCE_CASE",
      targetId: caseId,
      metadata: outcome,
      ipAddress,
      userAgent,
    });

    return this.getCase(caseId);
  }

  async addCaseNote(actor: AuthenticatedUser, caseId: string, dto: AddCaseNoteDto) {
    const existing = await this.db.query(
      `SELECT 1 FROM compliance_cases WHERE id = $1`,
      [caseId],
    );

    if (!existing.rows[0]) {
      throw new NotFoundException("Case not found");
    }

    await this.db.transaction(async (client) => {
      await client.query(
        `
          INSERT INTO compliance_case_notes (case_id, author_user_id, body)
          VALUES ($1, $2, $3)
        `,
        [caseId, actor.id, dto.body.trim()],
      );

      await client.query(
        `
          INSERT INTO compliance_case_events (
            case_id, event_type, actor_user_id, detail
          )
          VALUES ($1, 'NOTE', $2, '{}'::jsonb)
        `,
        [caseId, actor.id],
      );
    });

    return this.getCase(caseId);
  }

  async freezeAccount(
    actor: AuthenticatedUser,
    targetUserId: string,
    reason: string,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    if (actor.id === targetUserId) {
      throw new ForbiddenException("You cannot freeze your own account");
    }

    const target = await this.db.query<{ role: keyof typeof ROLE_LEVEL }>(
      `SELECT role FROM users WHERE id = $1`,
      [targetUserId],
    );

    if (!target.rows[0]) {
      throw new NotFoundException("Customer not found");
    }

    if (
      ROLE_LEVEL[target.rows[0].role] >= ROLE_LEVEL[actor.role]
    ) {
      throw new ForbiddenException(
        "You cannot freeze an account at or above your role level",
      );
    }

    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE users SET status = 'SUSPENDED', updated_at = NOW() WHERE id = $1`,
        [targetUserId],
      );
      await client.query(
        `
          UPDATE wallets
          SET status = 'FROZEN', frozen_at = NOW(), frozen_by = $1, updated_at = NOW()
          WHERE user_id = $2 AND status = 'ACTIVE'
        `,
        [actor.id, targetUserId],
      );
    });

    await this.security.revokeAllSessions(targetUserId);
    await this.audit.record({
      actorUserId: actor.id,
      action: "ACCOUNT_FROZEN",
      targetType: "USER",
      targetId: targetUserId,
      metadata: { reason: reason.trim() },
      ipAddress,
      userAgent,
    });
    await this.notifications.notify(
      targetUserId,
      "SECURITY",
      "Account frozen",
      "Your account and wallets were frozen for a compliance review. Contact support for details.",
    );

    return { userId: targetUserId, status: "SUSPENDED" };
  }

  async unfreezeAccount(
    actor: AuthenticatedUser,
    targetUserId: string,
    reason: string,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    if (actor.id === targetUserId) {
      throw new ForbiddenException("You cannot unfreeze your own account");
    }

    const target = await this.db.query<{ role: keyof typeof ROLE_LEVEL }>(
      `SELECT role FROM users WHERE id = $1`,
      [targetUserId],
    );

    if (!target.rows[0]) {
      throw new NotFoundException("Customer not found");
    }

    if (
      ROLE_LEVEL[target.rows[0].role] >= ROLE_LEVEL[actor.role]
    ) {
      throw new ForbiddenException(
        "You cannot unfreeze an account at or above your role level",
      );
    }

    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE users SET status = 'ACTIVE', updated_at = NOW() WHERE id = $1`,
        [targetUserId],
      );
      await client.query(
        `
          UPDATE wallets
          SET status = 'ACTIVE', frozen_at = NULL, frozen_by = NULL, updated_at = NOW()
          WHERE user_id = $1 AND status = 'FROZEN'
        `,
        [targetUserId],
      );
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "ACCOUNT_UNFROZEN",
      targetType: "USER",
      targetId: targetUserId,
      metadata: { reason: reason.trim() },
      ipAddress,
      userAgent,
    });
    await this.notifications.notify(
      targetUserId,
      "SECURITY",
      "Account unfrozen",
      "Your account and wallets are active again.",
    );

    return { userId: targetUserId, status: "ACTIVE" };
  }

  async exportCompliance(
    query: ComplianceExportQueryDto,
  ): Promise<{ fileName: string; csv: string }> {
    if (query.type === "KYC") {
      const result = await this.db.query<{
        email: string;
        status: string;
        legal_name: string | null;
        country: string | null;
        submitted_at: Date | null;
        reviewed_at: Date | null;
      }>(
        `
          SELECT u.email, k.status, k.legal_name, k.country,
                 k.submitted_at, k.reviewed_at
          FROM kyc_profiles k
          INNER JOIN users u ON u.id = k.user_id
          ORDER BY k.submitted_at DESC NULLS LAST
          LIMIT 5000
        `,
      );

      return {
        fileName: `sentinelpay-kyc_${new Date().toISOString().slice(0, 10)}.csv`,
        csv: toCsv(
          ["Email", "Status", "Legal name", "Country", "Submitted", "Reviewed"],
          result.rows.map((row) => [
            row.email,
            row.status,
            row.legal_name,
            row.country,
            row.submitted_at?.toISOString() ?? "",
            row.reviewed_at?.toISOString() ?? "",
          ]),
        ),
      };
    }

    const result = await this.db.query<{
      reference: string;
      email: string;
      rule_code: string;
      severity: string;
      status: string;
      risk_score: number;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      `
        SELECT a.reference, u.email, a.rule_code, a.severity,
               a.status, a.risk_score, a.created_at, a.resolved_at
        FROM aml_alerts a
        INNER JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC
        LIMIT 5000
      `,
    );

    return {
      fileName: `sentinelpay-aml-alerts_${new Date().toISOString().slice(0, 10)}.csv`,
      csv: toCsv(
        ["Reference", "Customer", "Rule", "Severity", "Status", "Score", "Created", "Resolved"],
        result.rows.map((row) => [
          row.reference,
          row.email,
          row.rule_code,
          row.severity,
          row.status,
          row.risk_score,
          row.created_at.toISOString(),
          row.resolved_at?.toISOString() ?? "",
        ]),
      ),
    };
  }
}

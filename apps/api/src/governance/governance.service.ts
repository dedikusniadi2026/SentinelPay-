import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AuditService } from "../audit/audit.service.js";
import {
  ROLE_LEVEL,
  permissionsForRole,
  type Permission,
} from "../auth/permissions.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  type AccessReviewDecisionDto,
  type ChangeDecisionDto,
  type CreateAccessReviewDto,
  type CreateChangeRequestDto,
  type CreateIncidentDto,
  type CreateRiskDto,
  type GovernanceQueryDto,
  type UpdateIncidentDto,
  type UpdateRiskDto,
} from "./dto/governance.dto.js";

const PRIVILEGED_ACTIONS = [
  "USER_ROLE_UPDATED",
  "USER_STATUS_UPDATED",
  "REFUND_APPROVED",
  "REFUND_PROCESSED",
  "REFUND_DELEGATION_CREATED",
  "REFUND_DELEGATION_REVOKED",
  "PRIVACY_ERASURE_PROCESSED",
  "DATA_RETENTION_EXECUTED",
  "WEBHOOK_ENDPOINT_CREATED",
  "WEBHOOK_SECRET_ROTATED",
  "FEATURE_FLAG_UPDATED",
  "RELEASE_STATUS_UPDATED",
  "ACCESS_REVIEW_COMPLETED",
  "CHANGE_REQUEST_APPROVED",
];

function reference(prefix: string): string {
  return `${prefix}-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}

function pagination(query: GovernanceQueryDto) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function scoreBand(score: number): "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" {
  if (score >= 16) return "CRITICAL";
  if (score >= 10) return "HIGH";
  if (score >= 5) return "MEDIUM";
  return "LOW";
}

@Injectable()
export class GovernanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async summary() {
    const [risks, reviews, changes, controls, incidents, privileged] =
      await Promise.all([
        this.db.query(
          `
            SELECT
              COUNT(*) FILTER (
                WHERE status IN ('OPEN', 'MITIGATING')
              )::INTEGER AS "open",
              COUNT(*) FILTER (
                WHERE status IN ('OPEN', 'MITIGATING')
                  AND likelihood * impact >= 16
              )::INTEGER AS "critical",
              COUNT(*) FILTER (
                WHERE status IN ('OPEN', 'MITIGATING')
                  AND likelihood * impact BETWEEN 10 AND 15
              )::INTEGER AS "high",
              COUNT(*) FILTER (
                WHERE review_due_at IS NOT NULL AND review_due_at < NOW()
                  AND status <> 'CLOSED'
              )::INTEGER AS "overdue"
            FROM risk_register
          `,
        ),
        this.db.query(
          `
            SELECT
              COUNT(*) FILTER (
                WHERE status IN ('DRAFT', 'IN_PROGRESS')
              )::INTEGER AS "open",
              COUNT(*) FILTER (
                WHERE status IN ('DRAFT', 'IN_PROGRESS')
                  AND due_at IS NOT NULL AND due_at < NOW()
              )::INTEGER AS "overdue",
              (
                SELECT COUNT(*)::INTEGER FROM access_review_items
                WHERE decision = 'PENDING'
              ) AS "pendingItems"
            FROM access_reviews
          `,
        ),
        this.db.query(
          `
            SELECT
              COUNT(*) FILTER (
                WHERE status = 'SUBMITTED'
              )::INTEGER AS "awaitingApproval",
              COUNT(*) FILTER (
                WHERE status = 'APPROVED'
              )::INTEGER AS "approved",
              COUNT(*) FILTER (
                WHERE change_type = 'EMERGENCY'
                  AND status NOT IN ('IMPLEMENTED', 'ROLLED_BACK', 'CANCELLED')
              )::INTEGER AS "emergencyOpen"
            FROM change_requests
          `,
        ),
        this.db.query(
          `
            SELECT
              COUNT(*) FILTER (
                WHERE implementation_status = 'IMPLEMENTED'
              )::INTEGER AS "implemented",
              COUNT(*) FILTER (
                WHERE implementation_status = 'PARTIAL'
              )::INTEGER AS "partial",
              COUNT(*) FILTER (
                WHERE implementation_status = 'PLANNED'
              )::INTEGER AS "planned",
              COUNT(*) FILTER (
                WHERE next_review_at IS NOT NULL AND next_review_at < NOW()
              )::INTEGER AS "overdueReview"
            FROM security_controls
          `,
        ),
        this.db.query(
          `
            SELECT
              COUNT(*) FILTER (
                WHERE status IN ('OPEN', 'INVESTIGATING', 'CONTAINED')
              )::INTEGER AS "open",
              COUNT(*) FILTER (
                WHERE status IN ('OPEN', 'INVESTIGATING')
                  AND severity IN ('SEV1', 'SEV2')
              )::INTEGER AS "criticalOpen"
            FROM security_incidents
          `,
        ),
        this.db.query(
          `
            SELECT COUNT(*)::INTEGER AS "last7Days"
            FROM audit_logs
            WHERE action = ANY($1::varchar[])
              AND created_at >= NOW() - INTERVAL '7 days'
          `,
          [PRIVILEGED_ACTIONS],
        ),
      ]);

    return {
      generatedAt: new Date().toISOString(),
      riskRegister: risks.rows[0],
      accessReviews: reviews.rows[0],
      changeRequests: changes.rows[0],
      securityControls: controls.rows[0],
      securityIncidents: incidents.rows[0],
      privilegedActionsLast7Days: privileged.rows[0].last7Days,
    };
  }

  async listRisks(query: GovernanceQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            r.id, r.reference, r.title, r.description, r.category,
            r.likelihood, r.impact, (r.likelihood * r.impact)::INTEGER
              AS "inherentScore",
            r.status, r.owner_user_id AS "ownerUserId", u.email AS "ownerEmail",
            r.mitigation_plan AS "mitigationPlan", r.target_date AS "targetDate",
            r.review_due_at AS "reviewDueAt", r.created_at AS "createdAt",
            r.updated_at AS "updatedAt"
          FROM risk_register r
          LEFT JOIN users u ON u.id = r.owner_user_id
          ${where}
          ORDER BY r.likelihood * r.impact DESC, r.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM risk_register r ${where}`,
        params,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows.map((row: Record<string, unknown>) => ({
        ...row,
        severity: scoreBand(Number(row.inherentScore)),
      })),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async createRisk(actorUserId: string, dto: CreateRiskDto) {
    const result = await this.db.query<{ id: string; reference: string }>(
      `
        INSERT INTO risk_register (
          reference, title, description, category, likelihood, impact,
          mitigation_plan, target_date, owner_user_id, created_by,
          review_due_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, NOW() + INTERVAL '90 days')
        RETURNING id, reference
      `,
      [
        reference("RSK"),
        dto.title.trim(),
        dto.description.trim(),
        dto.category,
        dto.likelihood,
        dto.impact,
        dto.mitigationPlan?.trim() ?? null,
        dto.targetDate ?? null,
        dto.ownerUserId ?? actorUserId,
      ],
    );

    await this.audit.record({
      actorUserId,
      action: "RISK_REGISTERED",
      targetType: "RISK_REGISTER",
      targetId: result.rows[0].id,
      metadata: {
        reference: result.rows[0].reference,
        category: dto.category,
        score: dto.likelihood * dto.impact,
      },
    });

    return this.getRisk(result.rows[0].id);
  }

  async getRisk(riskId: string) {
    const result = await this.db.query(
      `
        SELECT
          r.id, r.reference, r.title, r.description, r.category,
          r.likelihood, r.impact, (r.likelihood * r.impact)::INTEGER
            AS "inherentScore",
          r.status, r.owner_user_id AS "ownerUserId", u.email AS "ownerEmail",
          r.mitigation_plan AS "mitigationPlan", r.target_date AS "targetDate",
          r.review_due_at AS "reviewDueAt", r.created_at AS "createdAt",
          r.updated_at AS "updatedAt"
        FROM risk_register r
        LEFT JOIN users u ON u.id = r.owner_user_id
        WHERE r.id = $1
      `,
      [riskId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Risk register entry not found");
    }

    return {
      ...result.rows[0],
      severity: scoreBand(Number(result.rows[0].inherentScore)),
    };
  }

  async updateRisk(
    actorUserId: string,
    riskId: string,
    dto: UpdateRiskDto,
  ) {
    const result = await this.db.query(
      `
        UPDATE risk_register
        SET
          status = COALESCE($2, status),
          likelihood = COALESCE($3, likelihood),
          impact = COALESCE($4, impact),
          mitigation_plan = COALESCE($5, mitigation_plan),
          target_date = COALESCE($6::date, target_date),
          updated_at = NOW()
        WHERE id = $1
        RETURNING id
      `,
      [
        riskId,
        dto.status ?? null,
        dto.likelihood ?? null,
        dto.impact ?? null,
        dto.mitigationPlan?.trim() ?? null,
        dto.targetDate ?? null,
      ],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Risk register entry not found");
    }

    await this.audit.record({
      actorUserId,
      action: "RISK_UPDATED",
      targetType: "RISK_REGISTER",
      targetId: riskId,
      metadata: { fields: Object.keys(dto) },
    });

    return this.getRisk(riskId);
  }

  async listAccessReviews(query: GovernanceQueryDto) {
    const { page, pageSize, offset } = pagination(query);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            r.id, r.reference, r.scope, r.status, r.due_at AS "dueAt",
            r.created_by AS "createdBy", c.email AS "createdByEmail",
            r.started_at AS "startedAt", r.completed_at AS "completedAt",
            r.created_at AS "createdAt",
            COUNT(i.id)::INTEGER AS "itemCount",
            COUNT(i.id) FILTER (WHERE i.decision = 'PENDING')::INTEGER
              AS "pendingCount",
            COUNT(i.id) FILTER (WHERE i.decision = 'REVOKED')::INTEGER
              AS "revokedCount"
          FROM access_reviews r
          LEFT JOIN access_review_items i ON i.review_id = r.id
          LEFT JOIN users c ON c.id = r.created_by
          GROUP BY r.id, c.email
          ORDER BY r.created_at DESC
          LIMIT $1 OFFSET $2
        `,
        [pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM access_reviews`,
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

  async createAccessReview(
    actorUserId: string,
    dto: CreateAccessReviewDto,
  ) {
    const reviewId = await this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string; reference: string }>(
        `
          INSERT INTO access_reviews (
            reference, scope, status, due_at, created_by, started_at
          )
          VALUES ($1, $2, 'IN_PROGRESS', $3, $4, NOW())
          RETURNING id, reference
        `,
        [reference("ACR"), dto.scope.trim(), dto.dueAt ?? null, actorUserId],
      );

      const users = await client.query<{ id: string; email: string; role: string }>(
        `
          SELECT id, email, role FROM users
          WHERE role <> 'CUSTOMER' AND status = 'ACTIVE'
          ORDER BY role, email
        `,
      );

      for (const user of users.rows) {
        const permissions: Permission[] = permissionsForRole(
          user.role as Parameters<typeof permissionsForRole>[0],
        );

        await client.query(
          `
            INSERT INTO access_review_items (
              review_id, user_id, user_email, role, permission_snapshot
            )
            VALUES ($1, $2, $3, $4, $5::jsonb)
            ON CONFLICT (review_id, user_id) DO NOTHING
          `,
          [
            inserted.rows[0].id,
            user.id,
            user.email,
            user.role,
            JSON.stringify(permissions),
          ],
        );
      }

      return inserted.rows[0];
    });

    await this.audit.record({
      actorUserId,
      action: "ACCESS_REVIEW_STARTED",
      targetType: "ACCESS_REVIEW",
      targetId: reviewId.id,
      metadata: { reference: reviewId.reference, scope: dto.scope },
    });

    return this.getAccessReview(reviewId.id);
  }

  async getAccessReview(reviewId: string) {
    const review = await this.db.query(
      `
        SELECT
          r.id, r.reference, r.scope, r.status, r.due_at AS "dueAt",
          r.created_by AS "createdBy", r.started_at AS "startedAt",
          r.completed_at AS "completedAt", r.created_at AS "createdAt"
        FROM access_reviews r
        WHERE r.id = $1
      `,
      [reviewId],
    );

    if (!review.rows[0]) {
      throw new NotFoundException("Access review not found");
    }

    const items = await this.db.query(
      `
        SELECT
          i.id, i.user_id AS "userId", i.user_email AS "userEmail",
          i.role, i.permission_snapshot AS "permissionSnapshot",
          i.decision, i.decided_by AS "decidedBy", d.email AS "decidedByEmail",
          i.decided_at AS "decidedAt", i.note
        FROM access_review_items i
        LEFT JOIN users d ON d.id = i.decided_by
        WHERE i.review_id = $1
        ORDER BY i.role, i.user_email
      `,
      [reviewId],
    );

    return { ...review.rows[0], items: items.rows };
  }

  async decideAccessReviewItem(
    actorUserId: string,
    actorRole: string,
    reviewId: string,
    itemId: string,
    dto: AccessReviewDecisionDto,
  ) {
    await this.db.transaction(async (client) => {
      const item = await client.query<{
        userId: string;
        userEmail: string;
        role: string;
        decision: string;
        reviewStatus: string;
      }>(
        `
          SELECT
            i.user_id AS "userId",
            i.user_email AS "userEmail",
            i.role,
            i.decision,
            r.status AS "reviewStatus"
          FROM access_review_items i
          JOIN access_reviews r ON r.id = i.review_id
          WHERE i.id = $1 AND i.review_id = $2
          FOR UPDATE
        `,
        [itemId, reviewId],
      );

      const row = item.rows[0];

      if (!row) {
        throw new NotFoundException("Access review item not found");
      }

      if (row.reviewStatus !== "IN_PROGRESS") {
        throw new BadRequestException(
          "Only in-progress access reviews can be updated",
        );
      }

      if (row.userId === actorUserId) {
        throw new ForbiddenException(
          "Reviewers cannot decide on their own access",
        );
      }

      const actorLevel = ROLE_LEVEL[actorRole as keyof typeof ROLE_LEVEL] ?? 0;
      const targetLevel =
        ROLE_LEVEL[row.role as keyof typeof ROLE_LEVEL] ?? 0;

      if (targetLevel > actorLevel) {
        throw new ForbiddenException(
          "Reviewers cannot revoke access for a higher-privileged role",
        );
      }

      if (row.decision !== "PENDING") {
        throw new ConflictException(
          "This access review item already has a decision",
        );
      }

      await client.query(
        `
          UPDATE access_review_items
          SET decision = $2, decided_by = $3, decided_at = NOW(), note = $4
          WHERE id = $1
        `,
        [itemId, dto.decision, actorUserId, dto.note.trim()],
      );

      if (dto.decision === "REVOKED") {
        await client.query(
          `UPDATE users SET status = 'SUSPENDED', updated_at = NOW() WHERE id = $1`,
          [row.userId],
        );
        await client.query(
          `
            UPDATE user_sessions
            SET revoked_at = NOW()
            WHERE user_id = $1 AND revoked_at IS NULL
          `,
          [row.userId],
        );
      }
    });

    const item = await this.db.query(
      `
        SELECT i.user_email AS "userEmail", i.role, i.decision, i.note,
               i.decided_at AS "decidedAt"
        FROM access_review_items i
        WHERE i.id = $1
      `,
      [itemId],
    );

    await this.audit.record({
      actorUserId,
      action: "ACCESS_REVIEW_ITEM_DECIDED",
      targetType: "ACCESS_REVIEW_ITEM",
      targetId: itemId,
      metadata: {
        reviewId,
        userEmail: item.rows[0]?.userEmail,
        decision: dto.decision,
      },
    });

    return item.rows[0];
  }

  async completeAccessReview(actorUserId: string, reviewId: string) {
    const pending = await this.db.query<{ total: string }>(
      `
        SELECT COUNT(*)::TEXT AS total FROM access_review_items
        WHERE review_id = $1 AND decision = 'PENDING'
      `,
      [reviewId],
    );

    if (Number(pending.rows[0]?.total ?? "0") > 0) {
      throw new BadRequestException(
        "Every access review item must be decided before completion",
      );
    }

    const result = await this.db.query(
      `
        UPDATE access_reviews
        SET status = 'COMPLETED', completed_at = NOW()
        WHERE id = $1 AND status = 'IN_PROGRESS'
        RETURNING id
      `,
      [reviewId],
    );

    if (!result.rows[0]) {
      throw new BadRequestException("Access review is not in progress");
    }

    await this.audit.record({
      actorUserId,
      action: "ACCESS_REVIEW_COMPLETED",
      targetType: "ACCESS_REVIEW",
      targetId: reviewId,
    });

    return this.getAccessReview(reviewId);
  }

  async listChangeRequests(query: GovernanceQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`c.status = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            c.id, c.reference, c.title, c.description,
            c.change_type AS "changeType", c.risk_level AS "riskLevel",
            c.status, c.requested_by AS "requestedBy", r.email AS "requesterEmail",
            c.approved_by AS "approvedBy", a.email AS "approverEmail",
            c.approval_note AS "approvalNote", c.planned_at AS "plannedAt",
            c.implemented_at AS "implementedAt", c.release_id AS "releaseId",
            c.created_at AS "createdAt", c.updated_at AS "updatedAt"
          FROM change_requests c
          JOIN users r ON r.id = c.requested_by
          LEFT JOIN users a ON a.id = c.approved_by
          ${where}
          ORDER BY c.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM change_requests c ${where}`,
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

  async createChangeRequest(
    actorUserId: string,
    dto: CreateChangeRequestDto,
  ) {
    const result = await this.db.query<{ id: string; reference: string }>(
      `
        INSERT INTO change_requests (
          reference, title, description, change_type, risk_level, status,
          requested_by, planned_at, release_id
        )
        VALUES ($1, $2, $3, $4, $5, 'SUBMITTED', $6, $7, $8)
        RETURNING id, reference
      `,
      [
        reference("CHG"),
        dto.title.trim(),
        dto.description.trim(),
        dto.changeType,
        dto.riskLevel,
        actorUserId,
        dto.plannedAt ?? null,
        dto.releaseId ?? null,
      ],
    );

    await this.audit.record({
      actorUserId,
      action: "CHANGE_REQUEST_CREATED",
      targetType: "CHANGE_REQUEST",
      targetId: result.rows[0].id,
      metadata: {
        reference: result.rows[0].reference,
        changeType: dto.changeType,
        riskLevel: dto.riskLevel,
      },
    });

    return this.getChangeRequest(result.rows[0].id);
  }

  async getChangeRequest(changeId: string) {
    const result = await this.db.query(
      `
        SELECT
          c.id, c.reference, c.title, c.description,
          c.change_type AS "changeType", c.risk_level AS "riskLevel",
          c.status, c.requested_by AS "requestedBy", r.email AS "requesterEmail",
          c.approved_by AS "approvedBy", a.email AS "approverEmail",
          c.approval_note AS "approvalNote", c.planned_at AS "plannedAt",
          c.implemented_at AS "implementedAt", c.release_id AS "releaseId",
          c.created_at AS "createdAt", c.updated_at AS "updatedAt"
        FROM change_requests c
        JOIN users r ON r.id = c.requested_by
        LEFT JOIN users a ON a.id = c.approved_by
        WHERE c.id = $1
      `,
      [changeId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Change request not found");
    }

    return result.rows[0];
  }

  async decideChangeRequest(
    actorUserId: string,
    changeId: string,
    dto: ChangeDecisionDto,
  ) {
    const result = await this.db.query<{ requestedBy: string }>(
      `
        UPDATE change_requests
        SET status = $2, approved_by = $3, approval_note = $4, updated_at = NOW()
        WHERE id = $1
          AND status = 'SUBMITTED'
          AND requested_by <> $3
        RETURNING requested_by AS "requestedBy"
      `,
      [changeId, dto.decision, actorUserId, dto.note.trim()],
    );

    if (!result.rows[0]) {
      const existing = await this.getChangeRequest(changeId);

      if (existing.requestedBy === actorUserId) {
        throw new ForbiddenException(
          "Change requesters cannot approve their own change",
        );
      }

      throw new BadRequestException(
        "Only submitted change requests can be decided",
      );
    }

    await this.audit.record({
      actorUserId,
      action:
        dto.decision === "APPROVED"
          ? "CHANGE_REQUEST_APPROVED"
          : "CHANGE_REQUEST_REJECTED",
      targetType: "CHANGE_REQUEST",
      targetId: changeId,
      metadata: { decision: dto.decision, note: dto.note.trim() },
    });

    return this.getChangeRequest(changeId);
  }

  async implementChangeRequest(
    actorUserId: string,
    changeId: string,
  ) {
    const result = await this.db.query(
      `
        UPDATE change_requests
        SET status = 'IMPLEMENTED', implemented_at = NOW(), updated_at = NOW()
        WHERE id = $1
          AND status = 'APPROVED'
          AND requested_by <> $2
        RETURNING id
      `,
      [changeId, actorUserId],
    );

    if (!result.rows[0]) {
      throw new BadRequestException(
        "Only approved change requests can be implemented by a different operator",
      );
    }

    await this.audit.record({
      actorUserId,
      action: "CHANGE_REQUEST_IMPLEMENTED",
      targetType: "CHANGE_REQUEST",
      targetId: changeId,
    });

    return this.getChangeRequest(changeId);
  }

  async listControls() {
    const result = await this.db.query(
      `
        SELECT
          control_code AS "controlCode", control_name AS "controlName",
          domain, description,
          implementation_status AS "implementationStatus",
          evidence_reference AS "evidenceReference",
          last_verified_at AS "lastVerifiedAt",
          next_review_at AS "nextReviewAt", updated_at AS "updatedAt"
        FROM security_controls
        ORDER BY domain, control_code
      `,
    );

    return { items: result.rows };
  }

  async listIncidents(query: GovernanceQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`i.status = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            i.id, i.reference, i.title, i.severity, i.status, i.summary,
            i.root_cause AS "rootCause",
            i.corrective_actions AS "correctiveActions",
            i.detected_at AS "detectedAt", i.contained_at AS "containedAt",
            i.resolved_at AS "resolvedAt", i.reported_by AS "reportedBy",
            u.email AS "reportedByEmail", i.created_at AS "createdAt",
            i.updated_at AS "updatedAt"
          FROM security_incidents i
          LEFT JOIN users u ON u.id = i.reported_by
          ${where}
          ORDER BY i.detected_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM security_incidents i ${where}`,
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

  async createIncident(actorUserId: string, dto: CreateIncidentDto) {
    const result = await this.db.query<{ id: string; reference: string }>(
      `
        INSERT INTO security_incidents (
          reference, title, severity, status, summary, detected_at, reported_by
        )
        VALUES ($1, $2, $3, 'OPEN', $4, COALESCE($5::timestamptz, NOW()), $6)
        RETURNING id, reference
      `,
      [
        reference("INC"),
        dto.title.trim(),
        dto.severity,
        dto.summary.trim(),
        dto.detectedAt ?? null,
        actorUserId,
      ],
    );

    await this.audit.record({
      actorUserId,
      action: "SECURITY_INCIDENT_OPENED",
      targetType: "SECURITY_INCIDENT",
      targetId: result.rows[0].id,
      metadata: { reference: result.rows[0].reference, severity: dto.severity },
    });

    return this.getIncident(result.rows[0].id);
  }

  async getIncident(incidentId: string) {
    const result = await this.db.query(
      `
        SELECT
          i.id, i.reference, i.title, i.severity, i.status, i.summary,
          i.root_cause AS "rootCause",
          i.corrective_actions AS "correctiveActions",
          i.detected_at AS "detectedAt", i.contained_at AS "containedAt",
          i.resolved_at AS "resolvedAt", i.reported_by AS "reportedBy",
          i.created_at AS "createdAt", i.updated_at AS "updatedAt"
        FROM security_incidents i
        WHERE i.id = $1
      `,
      [incidentId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Security incident not found");
    }

    return result.rows[0];
  }

  async updateIncident(
    actorUserId: string,
    incidentId: string,
    dto: UpdateIncidentDto,
  ) {
    const current = await this.getIncident(incidentId);

    if (
      (dto.status === "RESOLVED" || dto.status === "CLOSED") &&
      !dto.rootCause &&
      !current.rootCause
    ) {
      throw new BadRequestException(
        "A root cause is required before resolving an incident",
      );
    }

    await this.db.query(
      `
        UPDATE security_incidents
        SET
          status = COALESCE($2, status),
          root_cause = COALESCE($3, root_cause),
          corrective_actions = COALESCE($4, corrective_actions),
          contained_at = CASE
            WHEN $2 IN ('CONTAINED', 'RESOLVED', 'CLOSED')
              THEN COALESCE(contained_at, NOW())
            ELSE contained_at
          END,
          resolved_at = CASE
            WHEN $2 IN ('RESOLVED', 'CLOSED') THEN COALESCE(resolved_at, NOW())
            ELSE resolved_at
          END,
          updated_at = NOW()
        WHERE id = $1
      `,
      [
        incidentId,
        dto.status ?? null,
        dto.rootCause?.trim() ?? null,
        dto.correctiveActions?.trim() ?? null,
      ],
    );

    await this.audit.record({
      actorUserId,
      action: "SECURITY_INCIDENT_UPDATED",
      targetType: "SECURITY_INCIDENT",
      targetId: incidentId,
      metadata: { status: dto.status ?? null },
    });

    return this.getIncident(incidentId);
  }

  async privilegedActivity(query: GovernanceQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 7 * 86_400_000);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            a.id, a.actor_user_id AS "actorUserId", u.email AS "actorEmail",
            u.role AS "actorRole", a.action, a.target_type AS "targetType",
            a.target_id AS "targetId", a.ip_address AS "ipAddress",
            a.created_at AS "createdAt"
          FROM audit_logs a
          LEFT JOIN users u ON u.id = a.actor_user_id
          WHERE a.created_at >= $1 AND a.created_at < $2
            AND a.action = ANY($3::varchar[])
          ORDER BY a.created_at DESC
          LIMIT $4 OFFSET $5
        `,
        [from, to, PRIVILEGED_ACTIONS, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total FROM audit_logs a
          WHERE a.created_at >= $1 AND a.created_at < $2
            AND a.action = ANY($3::varchar[])
        `,
        [from, to, PRIVILEGED_ACTIONS],
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      range: { from: from.toISOString(), to: to.toISOString() },
    };
  }
}

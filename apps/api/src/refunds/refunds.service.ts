import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import { parseMinorUnits } from "../common/money/money.js";
import { EVENT_TYPES, OutboxService } from "../events/outbox.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { TransactionsService } from "../transactions/transactions.service.js";
import type {
  CreateRefundDelegationDto,
  CreateRefundDto,
  RefundDecisionDto,
  RefundListQueryDto,
  RefundStatus,
} from "./dto/refund.dto.js";

export interface RefundRow {
  id: string;
  reference: string;
  transactionId: string;
  transactionReference: string;
  customerUserId: string;
  customerEmail: string;
  amount: string;
  currency: string;
  reason: string;
  status: RefundStatus;
  requestedBy: string;
  requesterEmail: string;
  requestedAt: Date;
  requiredApprovals: number;
  approvalsReceived: number;
  expiresAt: Date | null;
  decidedBy: string | null;
  deciderEmail: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  processedBy: string | null;
  processorEmail: string | null;
  processedAt: Date | null;
  resultingTransactionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const REFUND_COLUMNS = `
  r.id,
  r.reference,
  r.transaction_id AS "transactionId",
  t.reference AS "transactionReference",
  r.customer_user_id AS "customerUserId",
  c.email AS "customerEmail",
  r.amount::TEXT AS amount,
  r.currency,
  r.reason,
  r.status,
  r.requested_by AS "requestedBy",
  req.email AS "requesterEmail",
  r.requested_at AS "requestedAt",
  r.required_approvals AS "requiredApprovals",
  r.approvals_received AS "approvalsReceived",
  r.expires_at AS "expiresAt",
  r.decided_by AS "decidedBy",
  dec.email AS "deciderEmail",
  r.decided_at AS "decidedAt",
  r.decision_note AS "decisionNote",
  r.processed_by AS "processedBy",
  proc.email AS "processorEmail",
  r.processed_at AS "processedAt",
  r.resulting_transaction_id AS "resultingTransactionId",
  r.created_at AS "createdAt",
  r.updated_at AS "updatedAt"
`;

const REFUND_JOINS = `
  FROM refund_requests r
  JOIN transactions t ON t.id = r.transaction_id
  JOIN users c ON c.id = r.customer_user_id
  JOIN users req ON req.id = r.requested_by
  LEFT JOIN users dec ON dec.id = r.decided_by
  LEFT JOIN users proc ON proc.id = r.processed_by
`;

function reference(): string {
  return `SP-RF-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}

function pagination(query: RefundListQueryDto) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  return { page, pageSize, offset: (page - 1) * pageSize };
}

interface ApprovalPolicy {
  requiredApprovals: number;
  expiryHours: number;
}

interface RefundDecisionRow extends QueryResultRow {
  requestedBy: string;
  customerUserId: string;
  status: RefundStatus;
  reference: string;
  transactionId: string;
  amount: string;
  currency: string;
  requiredApprovals: number;
  approvalsReceived: number;
  expiresAt: Date | null;
}

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly transactions: TransactionsService,
    private readonly outbox: OutboxService,
  ) {}

  private async approvalPolicy(
    client: PoolClient,
    currency: string,
    amount: string,
  ): Promise<ApprovalPolicy> {
    const settings = await client.query<{ key: string; value: unknown }>(
      `
        SELECT key, value FROM system_settings
        WHERE key IN (
          'refund.dual_approval_threshold_idr',
          'refund.dual_approval_threshold_usd',
          'refund.expiry_hours'
        )
      `,
    );

    const values = new Map(
      settings.rows.map((row) => [row.key, row.value]),
    );
    const threshold =
      currency === "USD"
        ? String(
            values.get("refund.dual_approval_threshold_usd") ?? "1000.00",
          )
        : String(
            values.get("refund.dual_approval_threshold_idr") ??
              "10000000.00",
          );
    const expiryHours = Math.max(
      1,
      Number(values.get("refund.expiry_hours") ?? 72),
    );

    return {
      requiredApprovals:
        parseMinorUnits(amount) >= parseMinorUnits(threshold) ? 2 : 1,
      expiryHours,
    };
  }

  async requestRefund(
    actorUserId: string,
    dto: CreateRefundDto,
  ): Promise<RefundRow> {
    const refundId = await this.db.transaction(async (client) => {
      const transaction = await client.query<{
        id: string;
        userId: string;
        reference: string;
        amount: string;
        currency: string;
        status: string;
        type: string;
      }>(
        `
          SELECT
            id,
            user_id AS "userId",
            reference,
            amount::TEXT AS amount,
            currency,
            status,
            type
          FROM transactions
          WHERE id = $1
          FOR UPDATE
        `,
        [dto.transactionId],
      );

      const original = transaction.rows[0];

      if (!original) {
        throw new NotFoundException("Transaction not found");
      }

      if (original.type !== "TRANSFER" && original.type !== "WITHDRAWAL") {
        throw new BadRequestException(
          "Only outgoing transfers and withdrawals can be refunded",
        );
      }

      if (original.status !== "COMPLETED") {
        throw new BadRequestException(
          "Only COMPLETED transactions can be refunded",
        );
      }

      const live = await client.query(
        `
          SELECT 1
          FROM refund_requests
          WHERE transaction_id = $1
            AND status IN (
              'REQUESTED', 'AWAITING_SECOND_APPROVAL', 'APPROVED',
              'PROCESSING', 'PROCESSED'
            )
          LIMIT 1
        `,
        [dto.transactionId],
      );

      if ((live.rowCount ?? 0) > 0) {
        throw new ConflictException(
          "A refund request already exists for this transaction",
        );
      }

      const policy = await this.approvalPolicy(
        client,
        original.currency,
        original.amount,
      );
      const refundReference = reference();
      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO refund_requests (
            reference, transaction_id, customer_user_id, amount, currency,
            reason, requested_by, required_approvals, expires_at
          )
          VALUES (
            $1, $2, $3, $4::numeric, $5, $6, $7, $8,
            NOW() + ($9::int * INTERVAL '1 hour')
          )
          RETURNING id
        `,
        [
          refundReference,
          original.id,
          original.userId,
          original.amount,
          original.currency,
          dto.reason.trim(),
          actorUserId,
          policy.requiredApprovals,
          policy.expiryHours,
        ],
      );

      const newRefundId = inserted.rows[0].id;

      await this.outbox.enqueue(client, {
        eventType: EVENT_TYPES.REFUND_REQUESTED,
        aggregateType: "REFUND",
        aggregateId: newRefundId,
        payload: {
          refundId: newRefundId,
          reference: refundReference,
          transactionId: original.id,
          transactionReference: original.reference,
          amount: original.amount,
          currency: original.currency,
          status: "REQUESTED",
          requiredApprovals: policy.requiredApprovals,
          occurredAt: new Date().toISOString(),
        },
      });

      return newRefundId;
    });

    const refund = await this.getForStaff(refundId);

    await this.notifications.notify(
      refund.customerUserId,
      "REFUND",
      "Refund request opened",
      `A refund for ${refund.transactionReference} is under review (${refund.reference}).`,
    );

    return refund;
  }

  async decide(
    actorUserId: string,
    refundId: string,
    dto: RefundDecisionDto,
  ): Promise<RefundRow> {
    const outcome = await this.db.transaction(async (client) => {
      const result = await client.query<RefundDecisionRow>(
        `
          SELECT
            requested_by AS "requestedBy",
            customer_user_id AS "customerUserId",
            status,
            reference,
            transaction_id AS "transactionId",
            amount::TEXT AS amount,
            currency,
            required_approvals AS "requiredApprovals",
            approvals_received AS "approvalsReceived",
            expires_at AS "expiresAt"
          FROM refund_requests
          WHERE id = $1
          FOR UPDATE
        `,
        [refundId],
      );

      const refund = result.rows[0];

      if (!refund) {
        throw new NotFoundException("Refund request not found");
      }

      if (
        refund.status !== "REQUESTED" &&
        refund.status !== "AWAITING_SECOND_APPROVAL"
      ) {
        throw new BadRequestException(
          "Only refunds awaiting approval can be approved or rejected",
        );
      }

      if (refund.expiresAt && refund.expiresAt.getTime() <= Date.now()) {
        throw new ConflictException(
          "This refund approval window has expired",
        );
      }

      if (refund.requestedBy === actorUserId) {
        throw new ForbiddenException(
          "Requesters cannot approve or reject their own refund",
        );
      }

      if (dto.decision === "REJECTED" && !dto.note?.trim()) {
        throw new BadRequestException(
          "A note is required when rejecting a refund",
        );
      }

      const prior = await client.query(
        `
          SELECT 1 FROM refund_approvals
          WHERE refund_id = $1 AND approver_id = $2
        `,
        [refundId, actorUserId],
      );

      if ((prior.rowCount ?? 0) > 0) {
        throw new ConflictException(
          "You have already recorded a decision on this refund",
        );
      }

      let delegatedFrom: string | null = null;

      if (dto.delegationId) {
        const delegation = await client.query<{
          delegatorId: string;
        }>(
          `
            SELECT delegator_id AS "delegatorId"
            FROM refund_approval_delegations
            WHERE id = $1
              AND delegate_id = $2
              AND revoked_at IS NULL
              AND starts_at <= NOW()
              AND ends_at >= NOW()
          `,
          [dto.delegationId, actorUserId],
        );

        if (!delegation.rows[0]) {
          throw new BadRequestException(
            "The delegation is not active for this approver",
          );
        }

        if (delegation.rows[0].delegatorId === refund.requestedBy) {
          throw new ForbiddenException(
            "A requester cannot delegate approval of their own refund",
          );
        }

        delegatedFrom = delegation.rows[0].delegatorId;
      }

      await client.query(
        `
          INSERT INTO refund_approvals (
            refund_id, approver_id, delegated_from, decision, note
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [
          refundId,
          actorUserId,
          delegatedFrom,
          dto.decision,
          dto.note?.trim() || null,
        ],
      );

      if (dto.decision === "REJECTED") {
        await client.query(
          `
            UPDATE refund_requests
            SET
              status = 'REJECTED',
              decided_by = $2,
              decided_at = NOW(),
              decision_note = $3,
              updated_at = NOW()
            WHERE id = $1
          `,
          [refundId, actorUserId, dto.note?.trim() || null],
        );

        await this.outbox.enqueue(client, {
          eventType: EVENT_TYPES.REFUND_REJECTED,
          aggregateType: "REFUND",
          aggregateId: refundId,
          payload: {
            refundId,
            reference: refund.reference,
            transactionId: refund.transactionId,
            amount: refund.amount,
            currency: refund.currency,
            status: "REJECTED",
            occurredAt: new Date().toISOString(),
          },
        });

        return {
          customerUserId: refund.customerUserId,
          status: "REJECTED" as RefundStatus,
          reference: refund.reference,
          note: dto.note?.trim() || null,
        };
      }

      const approvalsReceived = refund.approvalsReceived + 1;
      const approved = approvalsReceived >= refund.requiredApprovals;
      const nextStatus: RefundStatus = approved
        ? "APPROVED"
        : "AWAITING_SECOND_APPROVAL";

      await client.query(
        `
          UPDATE refund_requests
          SET
            status = $2,
            approvals_received = $3,
            decided_by = CASE WHEN $4 THEN $5 ELSE decided_by END,
            decided_at = CASE WHEN $4 THEN NOW() ELSE decided_at END,
            decision_note = COALESCE($6, decision_note),
            updated_at = NOW()
          WHERE id = $1
        `,
        [
          refundId,
          nextStatus,
          approvalsReceived,
          approved,
          actorUserId,
          dto.note?.trim() || null,
        ],
      );

      if (approved) {
        await this.outbox.enqueue(client, {
          eventType: EVENT_TYPES.REFUND_APPROVED,
          aggregateType: "REFUND",
          aggregateId: refundId,
          payload: {
            refundId,
            reference: refund.reference,
            transactionId: refund.transactionId,
            amount: refund.amount,
            currency: refund.currency,
            status: "APPROVED",
            approvalsReceived,
            requiredApprovals: refund.requiredApprovals,
            occurredAt: new Date().toISOString(),
          },
        });
      }

      return {
        customerUserId: refund.customerUserId,
        status: nextStatus,
        reference: refund.reference,
        note: dto.note?.trim() || null,
        approvalsReceived,
        requiredApprovals: refund.requiredApprovals,
      };
    });

    const awaitingSecond =
      outcome.status === "AWAITING_SECOND_APPROVAL";

    await this.notifications.notify(
      outcome.customerUserId,
      "REFUND",
      outcome.status === "REJECTED"
        ? "Refund rejected"
        : awaitingSecond
          ? "Refund approval in progress"
          : "Refund approved",
      outcome.status === "REJECTED"
        ? outcome.note || "Your refund request was rejected."
        : awaitingSecond
          ? `Your refund ${outcome.reference} received its first approval and needs a second approver.`
          : "Your refund was approved and is waiting for processing.",
    );

    return this.getForStaff(refundId);
  }

  async process(actorUserId: string, refundId: string): Promise<RefundRow> {
    const claimed = await this.db.transaction(async (client) => {
      const result = await client.query<{
        requestedBy: string;
        transactionId: string;
        status: RefundStatus;
        reference: string;
        amount: string;
        currency: string;
      }>(
        `
          SELECT
            requested_by AS "requestedBy",
            transaction_id AS "transactionId",
            status,
            reference,
            amount::TEXT AS amount,
            currency
          FROM refund_requests
          WHERE id = $1
          FOR UPDATE
        `,
        [refundId],
      );

      const refund = result.rows[0];

      if (!refund) {
        throw new NotFoundException("Refund request not found");
      }

      if (refund.status !== "APPROVED") {
        throw new BadRequestException(
          "Only approved refunds can be processed",
        );
      }

      if (refund.requestedBy === actorUserId) {
        throw new ForbiddenException(
          "Requesters cannot process their own refund",
        );
      }

      const approvedByActor = await client.query(
        `
          SELECT 1 FROM refund_approvals
          WHERE refund_id = $1 AND approver_id = $2
          LIMIT 1
        `,
        [refundId, actorUserId],
      );

      if ((approvedByActor.rowCount ?? 0) > 0) {
        throw new ForbiddenException(
          "Approvers cannot process the refund they approved",
        );
      }

      await client.query(
        `
          UPDATE refund_requests
          SET
            status = 'PROCESSING',
            processed_by = $2,
            processed_at = NOW(),
            updated_at = NOW()
          WHERE id = $1
        `,
        [refundId, actorUserId],
      );

      return refund;
    });

    let reversalId: string;
    let reversalReference = "";

    try {
      const reversal = await this.transactions.reverse(
        actorUserId,
        claimed.transactionId,
      );

      reversalId = reversal.id;
      reversalReference = reversal.reference;

      await this.db.query(
        `
          UPDATE refund_requests
          SET
            status = 'PROCESSED',
            resulting_transaction_id = $2,
            updated_at = NOW()
          WHERE id = $1 AND status = 'PROCESSING'
        `,
        [refundId, reversalId],
      );

      try {
        await this.db.transaction((client) =>
          this.outbox.enqueue(client, {
            eventType: EVENT_TYPES.REFUND_PROCESSED,
            aggregateType: "REFUND",
            aggregateId: refundId,
            payload: {
              refundId,
              reference: claimed.reference,
              transactionId: claimed.transactionId,
              reversalTransactionId: reversalId,
              reversalReference,
              amount: claimed.amount,
              currency: claimed.currency,
              status: "PROCESSED",
              occurredAt: new Date().toISOString(),
            },
          }),
        );
      } catch (eventError) {
        this.logger.error(
          `Refund ${refundId} processed but its outbox event failed: ${
            eventError instanceof Error ? eventError.message : "unknown error"
          }`,
        );
      }
    } catch (error) {
      await this.db.query(
        `
          UPDATE refund_requests
          SET
            status = 'APPROVED',
            processed_by = NULL,
            processed_at = NULL,
            updated_at = NOW()
          WHERE id = $1 AND status = 'PROCESSING'
        `,
        [refundId],
      );

      throw error;
    }

    const refund = await this.getForStaff(refundId);

    await this.notifications.notify(
      refund.customerUserId,
      "REFUND",
      "Refund processed",
      `Refund ${refund.reference} was processed. Reversal ${reversalReference} has been recorded.`,
    );

    return refund;
  }

  async listForCustomer(userId: string, query: RefundListQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters = ["r.customer_user_id = $1"];
    const params: unknown[] = [userId];

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    if (query.transactionId) {
      params.push(query.transactionId);
      filters.push(`r.transaction_id = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;

    const [rows, count] = await Promise.all([
      this.db.query<RefundRow>(
        `
          SELECT ${REFUND_COLUMNS}
          ${REFUND_JOINS}
          ${where}
          ORDER BY r.created_at DESC, r.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          ${REFUND_JOINS}
          ${where}
        `,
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

  async getForCustomer(userId: string, refundId: string): Promise<RefundRow> {
    const result = await this.db.query<RefundRow>(
      `
        SELECT ${REFUND_COLUMNS}
        ${REFUND_JOINS}
        WHERE r.id = $1 AND r.customer_user_id = $2
        LIMIT 1
      `,
      [refundId, userId],
    );

    const refund = result.rows[0];

    if (!refund) {
      throw new NotFoundException("Refund request not found");
    }

    return refund;
  }

  async listAll(query: RefundListQueryDto) {
    const { page, pageSize, offset } = pagination(query);
    const filters: string[] = [];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    if (query.transactionId) {
      params.push(query.transactionId);
      filters.push(`r.transaction_id = $${params.length}`);
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(r.reference ILIKE $${params.length}
          OR t.reference ILIKE $${params.length}
          OR c.email ILIKE $${params.length})`,
      );
    }

    const where =
      filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

    const [rows, count] = await Promise.all([
      this.db.query<RefundRow>(
        `
          SELECT ${REFUND_COLUMNS}
          ${REFUND_JOINS}
          ${where}
          ORDER BY r.created_at DESC, r.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total ${REFUND_JOINS} ${where}`,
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

  async getForStaff(refundId: string): Promise<RefundRow> {
    const result = await this.db.query<RefundRow>(
      `SELECT ${REFUND_COLUMNS} ${REFUND_JOINS} WHERE r.id = $1 LIMIT 1`,
      [refundId],
    );

    const refund = result.rows[0];

    if (!refund) {
      throw new NotFoundException("Refund request not found");
    }

    return refund;
  }

  async workflow(refundId: string) {
    const refund = await this.getForStaff(refundId);

    const approvals = await this.db.query(
      `
        SELECT
          a.id,
          a.approver_id AS "approverId",
          u.email AS "approverEmail",
          a.delegated_from AS "delegatedFrom",
          d.email AS "delegatedFromEmail",
          a.decision,
          a.note,
          a.created_at AS "createdAt"
        FROM refund_approvals a
        JOIN users u ON u.id = a.approver_id
        LEFT JOIN users d ON d.id = a.delegated_from
        WHERE a.refund_id = $1
        ORDER BY a.created_at ASC
      `,
      [refundId],
    );

    return {
      refund,
      approvals: approvals.rows,
      approvalsRemaining: Math.max(
        0,
        refund.requiredApprovals - refund.approvalsReceived,
      ),
    };
  }

  async createDelegation(
    actorUserId: string,
    dto: CreateRefundDelegationDto,
  ) {
    if (dto.delegateId === actorUserId) {
      throw new BadRequestException(
        "You cannot delegate approval authority to yourself",
      );
    }

    const endsAt = new Date(dto.endsAt);
    const now = Date.now();
    const maxEndsAt = now + 30 * 24 * 60 * 60_000;

    if (Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= now) {
      throw new BadRequestException(
        "Delegation end time must be in the future",
      );
    }

    if (endsAt.getTime() > maxEndsAt) {
      throw new BadRequestException(
        "Delegations cannot last longer than 30 days",
      );
    }

    const delegate = await this.db.query<{
      id: string;
      role: string;
      status: string;
    }>(
      `SELECT id, role, status FROM users WHERE id = $1`,
      [dto.delegateId],
    );

    if (!delegate.rows[0]) {
      throw new NotFoundException("Delegate account not found");
    }

    if (
      delegate.rows[0].status !== "ACTIVE" ||
      delegate.rows[0].role === "CUSTOMER"
    ) {
      throw new BadRequestException(
        "The delegate must be an active staff account",
      );
    }

    const inserted = await this.db.query<{ id: string }>(
      `
        INSERT INTO refund_approval_delegations (
          delegator_id, delegate_id, ends_at, reason, created_by
        )
        VALUES ($1, $2, $3, $4, $1)
        RETURNING id
      `,
      [actorUserId, dto.delegateId, endsAt.toISOString(), dto.reason.trim()],
    );

    const row = await this.db.query(
      `
        SELECT
          d.id, d.delegator_id AS "delegatorId", du.email AS "delegatorEmail",
          d.delegate_id AS "delegateId", eu.email AS "delegateEmail",
          d.starts_at AS "startsAt", d.ends_at AS "endsAt", d.reason,
          d.revoked_at AS "revokedAt", d.created_at AS "createdAt",
          (
            d.revoked_at IS NULL AND d.starts_at <= NOW() AND d.ends_at >= NOW()
          ) AS active
        FROM refund_approval_delegations d
        JOIN users du ON du.id = d.delegator_id
        JOIN users eu ON eu.id = d.delegate_id
        WHERE d.id = $1
      `,
      [inserted.rows[0].id],
    );

    return row.rows[0];
  }

  async listDelegations() {
    const result = await this.db.query(
      `
        SELECT
          d.id, d.delegator_id AS "delegatorId", du.email AS "delegatorEmail",
          d.delegate_id AS "delegateId", eu.email AS "delegateEmail",
          d.starts_at AS "startsAt", d.ends_at AS "endsAt", d.reason,
          d.revoked_at AS "revokedAt", d.created_at AS "createdAt",
          (
            d.revoked_at IS NULL AND d.starts_at <= NOW() AND d.ends_at >= NOW()
          ) AS active
        FROM refund_approval_delegations d
        JOIN users du ON du.id = d.delegator_id
        JOIN users eu ON eu.id = d.delegate_id
        ORDER BY d.created_at DESC
      `,
    );

    return { items: result.rows };
  }

  async revokeDelegation(
    actorUserId: string,
    actorRole: string,
    delegationId: string,
  ) {
    const delegation = await this.db.query<{
      delegatorId: string;
      createdBy: string | null;
      revokedAt: Date | null;
    }>(
      `
        SELECT
          delegator_id AS "delegatorId",
          created_by AS "createdBy",
          revoked_at AS "revokedAt"
        FROM refund_approval_delegations
        WHERE id = $1
      `,
      [delegationId],
    );

    const row = delegation.rows[0];

    if (!row) {
      throw new NotFoundException("Delegation not found");
    }

    if (
      row.delegatorId !== actorUserId &&
      row.createdBy !== actorUserId &&
      actorRole !== "ADMIN" &&
      actorRole !== "SUPER_ADMIN"
    ) {
      throw new ForbiddenException(
        "Only the delegator or an administrator can revoke this delegation",
      );
    }

    if (row.revokedAt) {
      return { id: delegationId, revokedAt: row.revokedAt };
    }

    const updated = await this.db.query<{ revokedAt: Date }>(
      `
        UPDATE refund_approval_delegations
        SET revoked_at = NOW()
        WHERE id = $1 AND revoked_at IS NULL
        RETURNING revoked_at AS "revokedAt"
      `,
      [delegationId],
    );

    return { id: delegationId, revokedAt: updated.rows[0].revokedAt };
  }

  async summary() {
    const result = await this.db.query<{
      requested: number;
      awaitingSecondApproval: number;
      approved: number;
      processed: number;
      rejected: number;
      expired: number;
    }>(
      `
        SELECT
          COUNT(*) FILTER (WHERE status = 'REQUESTED')::INTEGER AS requested,
          COUNT(*) FILTER (WHERE status = 'AWAITING_SECOND_APPROVAL')::INTEGER
            AS "awaitingSecondApproval",
          COUNT(*) FILTER (WHERE status = 'APPROVED')::INTEGER AS approved,
          COUNT(*) FILTER (WHERE status = 'PROCESSED')::INTEGER AS processed,
          COUNT(*) FILTER (WHERE status = 'REJECTED')::INTEGER AS rejected,
          COUNT(*) FILTER (WHERE status = 'EXPIRED')::INTEGER AS expired
        FROM refund_requests
      `,
    );

    return (
      result.rows[0] ?? {
        requested: 0,
        awaitingSecondApproval: 0,
        approved: 0,
        processed: 0,
        rejected: 0,
        expired: 0,
      }
    );
  }
}

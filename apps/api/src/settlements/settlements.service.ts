import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";

import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  formatMinorUnits,
  normalizeAmountString,
  parseMinorUnits,
} from "../common/money/money.js";
import type {
  CreateSettlementBatchDto,
  ProviderSettlementRecordDto,
  ReconcileSettlementDto,
  ReconciliationExceptionQueryDto,
  ReconciliationQueryDto,
  ResolveExceptionDto,
  SettlementQueryDto,
} from "./dto/settlements.dto.js";

const MAX_BATCH_DAYS = 92;
const MAX_BATCH_ITEMS = 5_000;

export interface SettlementRow extends QueryResultRow {
  id: string;
  reference: string;
  providerId: string | null;
  providerName: string | null;
  providerReference: string | null;
  environment: "SANDBOX" | "PRODUCTION";
  status: "PENDING" | "PROCESSING" | "SETTLED" | "FAILED" | "CANCELLED";
  currency: "IDR" | "USD";
  totalAmount: string;
  feeTotal: string;
  itemCount: number;
  matchedCount: number;
  exceptionCount: number;
  periodStart: string;
  periodEnd: string;
  createdAt: Date;
  settledAt: Date | null;
}

export interface SettlementItemRow extends QueryResultRow {
  id: string;
  transactionId: string | null;
  internalReference: string | null;
  providerReference: string | null;
  amount: string;
  feeAmount: string;
  currency: "IDR" | "USD";
  status: string;
}

interface ReconciliationRecordInput {
  settlementItemId: string;
  internalReference: string | null;
  providerReference: string | null;
  internalAmount: string | null;
  providerAmount: string | null;
  difference: string | null;
  status:
    | "MATCHED"
    | "AMOUNT_MISMATCH"
    | "MISSING_INTERNAL"
    | "MISSING_PROVIDER";
}

function batchReference(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = randomUUID().slice(0, 6).toUpperCase();

  return `STL-${stamp}-${suffix}`.slice(0, 40);
}

function parseDay(value: string, field: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`${field} must be YYYY-MM-DD`);
  }

  const day = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`${field} must be a real calendar date`);
  }

  return day;
}

function clampPage(value: number | undefined): number {
  return Math.max(1, Math.floor(value ?? 1) || 1);
}

function clampPageSize(value: number | undefined): number {
  return Math.min(100, Math.max(1, Math.floor(value ?? 25) || 25));
}

function paginate(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

@Injectable()
export class SettlementsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async defaultProviderId(client?: PoolClient): Promise<{
    id: string | null;
    environment: "SANDBOX" | "PRODUCTION";
    name: string;
  }> {
    const sql = `
      SELECT id, environment, name
      FROM payment_providers
      WHERE code = 'LEDGER_SANDBOX'
      LIMIT 1
    `;
    const result = client
      ? await client.query<{
          id: string;
          environment: "SANDBOX" | "PRODUCTION";
          name: string;
        }>(sql)
      : await this.db.query<{
          id: string;
          environment: "SANDBOX" | "PRODUCTION";
          name: string;
        }>(sql);

    const provider = result.rows[0];

    return provider
      ? provider
      : { id: null, environment: "SANDBOX", name: "Internal ledger sandbox" };
  }

  async summary() {
    const provider = await this.defaultProviderId();

    const result = await this.db.query<{
      total: number;
      pending: number;
      processing: number;
      settled: number;
      failed: number;
      cancelled: number;
      pendingVolume: string;
      settledVolume: string;
      openExceptions: number;
      lastSettledAt: Date | null;
    }>(
      `
        SELECT
          COUNT(*)::INTEGER AS "total",
          COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER AS "pending",
          COUNT(*) FILTER (WHERE status = 'PROCESSING')::INTEGER AS "processing",
          COUNT(*) FILTER (WHERE status = 'SETTLED')::INTEGER AS "settled",
          COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS "failed",
          COUNT(*) FILTER (WHERE status = 'CANCELLED')::INTEGER AS "cancelled",
          COALESCE(
            SUM(total_amount) FILTER (
              WHERE status IN ('PENDING', 'PROCESSING')
            ),
            0
          )::TEXT AS "pendingVolume",
          COALESCE(
            SUM(total_amount) FILTER (WHERE status = 'SETTLED'),
            0
          )::TEXT AS "settledVolume",
          (
            SELECT COUNT(*)::INTEGER
            FROM reconciliation_exceptions
            WHERE status = 'OPEN'
          ) AS "openExceptions",
          MAX(settled_at) AS "lastSettledAt"
        FROM settlements
      `,
    );

    const cur = await this.db.query<{
      currency: "IDR" | "USD";
      total: number;
      settled: number;
      settledVolume: string;
      pendingVolume: string;
    }>(
      `
        SELECT
          currency,
          COUNT(*)::INTEGER AS "total",
          COUNT(*) FILTER (WHERE status = 'SETTLED')::INTEGER AS "settled",
          COALESCE(
            SUM(total_amount) FILTER (WHERE status = 'SETTLED'),
            0
          )::TEXT AS "settledVolume",
          COALESCE(
            SUM(total_amount) FILTER (
              WHERE status IN ('PENDING', 'PROCESSING')
            ),
            0
          )::TEXT AS "pendingVolume"
        FROM settlements
        GROUP BY currency
        ORDER BY currency
      `,
    );

    const row = result.rows[0];

    return {
      generatedAt: new Date().toISOString(),
      environment: provider.environment,
      providerName: provider.name,
      sandbox: provider.environment === "SANDBOX",
      note:
        provider.environment === "SANDBOX"
          ? "Settlement batches are produced from the internal ledger. No external bank or payment provider is connected."
          : "Production provider configured.",
      ...row,
      currencies: cur.rows,
    };
  }

  async list(query: SettlementQueryDto) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      filters.push(`s.status = $${params.length}`);
    }

    if (query.currency) {
      params.push(query.currency);
      filters.push(`s.currency = $${params.length}`);
    }

    if (query.environment) {
      params.push(query.environment);
      filters.push(`s.environment = $${params.length}`);
    }

    if (query.q?.trim()) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(s.reference ILIKE $${params.length} OR s.provider_reference ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push((page - 1) * pageSize);

    const [rows, count] = await Promise.all([
      this.db.query<SettlementRow>(
        `
          SELECT
            s.id,
            s.reference,
            s.provider_id AS "providerId",
            p.name AS "providerName",
            s.provider_reference AS "providerReference",
            s.environment,
            s.status,
            s.currency,
            s.total_amount::TEXT AS "totalAmount",
            s.fee_total::TEXT AS "feeTotal",
            s.item_count AS "itemCount",
            s.matched_count AS "matchedCount",
            s.exception_count AS "exceptionCount",
            s.period_start::TEXT AS "periodStart",
            s.period_end::TEXT AS "periodEnd",
            s.created_at AS "createdAt",
            s.settled_at AS "settledAt"
          FROM settlements s
          LEFT JOIN payment_providers p ON p.id = s.provider_id
          ${where}
          ORDER BY s.created_at DESC, s.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM settlements s ${where}`,
        countParams,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return {
      items: rows.rows,
      ...paginate(page, pageSize, total),
    };
  }

  async findOne(id: string) {
    const result = await this.db.query<SettlementRow>(
      `
        SELECT
          s.id,
          s.reference,
          s.provider_id AS "providerId",
          p.name AS "providerName",
          s.provider_reference AS "providerReference",
          s.environment,
          s.status,
          s.currency,
          s.total_amount::TEXT AS "totalAmount",
          s.fee_total::TEXT AS "feeTotal",
          s.item_count AS "itemCount",
          s.matched_count AS "matchedCount",
          s.exception_count AS "exceptionCount",
          s.period_start::TEXT AS "periodStart",
          s.period_end::TEXT AS "periodEnd",
          s.created_at AS "createdAt",
          s.settled_at AS "settledAt"
        FROM settlements s
        LEFT JOIN payment_providers p ON p.id = s.provider_id
        WHERE s.id = $1
      `,
      [id],
    );

    const settlement = result.rows[0];

    if (!settlement) {
      throw new NotFoundException("Settlement batch not found");
    }

    const [items, records, exceptions] = await Promise.all([
      this.db.query(
        `
          SELECT
            i.id,
            i.transaction_id AS "transactionId",
            i.internal_reference AS "internalReference",
            i.provider_reference AS "providerReference",
            i.amount::TEXT AS amount,
            i.fee_amount::TEXT AS "feeAmount",
            i.currency,
            i.status,
            i.created_at AS "createdAt"
          FROM settlement_items i
          WHERE i.settlement_id = $1
          ORDER BY i.created_at ASC
          LIMIT 500
        `,
        [id],
      ),
      this.db.query(
        `
          SELECT
            r.id,
            r.internal_reference AS "internalReference",
            r.provider_reference AS "providerReference",
            r.internal_amount::TEXT AS "internalAmount",
            r.provider_amount::TEXT AS "providerAmount",
            r.difference::TEXT AS difference,
            r.status,
            r.created_at AS "createdAt"
          FROM reconciliation_records r
          WHERE r.settlement_id = $1
          ORDER BY r.created_at ASC
          LIMIT 500
        `,
        [id],
      ),
      this.db.query(
        `
          SELECT
            e.id,
            e.severity,
            e.status,
            e.note,
            e.created_at AS "createdAt",
            e.resolved_at AS "resolvedAt",
            r.internal_reference AS "internalReference",
            r.provider_reference AS "providerReference",
            r.difference::TEXT AS difference
          FROM reconciliation_exceptions e
          JOIN reconciliation_records r ON r.id = e.record_id
          WHERE e.settlement_id = $1
          ORDER BY e.created_at DESC
          LIMIT 200
        `,
        [id],
      ),
    ]);

    return {
      settlement,
      items: items.rows,
      reconciliation: records.rows,
      exceptions: exceptions.rows,
    };
  }

  async createBatch(actor: AuthenticatedUser, dto: CreateSettlementBatchDto) {
    const from = parseDay(dto.from, "from");
    const to = parseDay(dto.to, "to");

    if (to < from) {
      throw new BadRequestException("to must be on or after from");
    }

    const days = Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;

    if (days > MAX_BATCH_DAYS) {
      throw new BadRequestException(
        `Settlement period cannot exceed ${MAX_BATCH_DAYS} days`,
      );
    }

    const existing = await this.db.query<{ id: string }>(
      `SELECT id FROM settlements WHERE idempotency_key = $1`,
      [dto.idempotencyKey],
    );

    if (existing.rows[0]) {
      return this.findOne(existing.rows[0].id);
    }

    const batchId = await this.db.transaction(async (client) => {
      const provider = dto.providerId
        ? (
            await client.query<{
              id: string;
              environment: "SANDBOX" | "PRODUCTION";
              status: string;
            }>(
              `SELECT id, environment, status FROM payment_providers WHERE id = $1`,
              [dto.providerId],
            )
          ).rows[0]
        : await this.defaultProviderId(client);

      if (dto.providerId && !provider) {
        throw new NotFoundException("Payment provider not found");
      }

      if (!provider) {
        throw new BadRequestException("No settlement provider is configured");
      }

      if ("status" in provider && provider.status === "DISABLED") {
        throw new BadRequestException("Payment provider is disabled");
      }

      const transactions = await client.query<{
        id: string;
        reference: string;
        amount: string;
        feeAmount: string;
      }>(
        `
          SELECT
            t.id,
            t.reference,
            t.amount::TEXT AS amount,
            t.fee_amount::TEXT AS "feeAmount"
          FROM transactions t
          WHERE t.status = 'COMPLETED'
            AND t.currency = $1
            AND t.created_at >= $2::date
            AND t.created_at < ($3::date + INTERVAL '1 day')
            AND NOT EXISTS (
              SELECT 1 FROM settlement_items i WHERE i.transaction_id = t.id
            )
          ORDER BY t.created_at ASC, t.id ASC
          LIMIT ${MAX_BATCH_ITEMS}
          FOR UPDATE OF t SKIP LOCKED
        `,
        [dto.currency, dto.from, dto.to],
      );

      if (transactions.rowCount === 0) {
        throw new BadRequestException(
          "No unsettled completed transactions exist in this period",
        );
      }

      let totalMinor = 0n;
      let feeMinor = 0n;

      for (const row of transactions.rows) {
        totalMinor += parseMinorUnits(row.amount);
        feeMinor += parseMinorUnits(row.feeAmount);
      }

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO settlements (
            reference, provider_id, provider_reference, environment,
            status, currency, total_amount, fee_total, item_count,
            period_start, period_end, idempotency_key, created_by
          )
          VALUES (
            $1, $2, $3, $4, 'PENDING', $5, $6, $7, $8, $9, $10, $11, $12
          )
          RETURNING id
        `,
        [
          batchReference(),
          provider.id,
          `SANDBOX-${dto.idempotencyKey.slice(0, 40)}`,
          provider.environment,
          dto.currency,
          formatMinorUnits(totalMinor),
          formatMinorUnits(feeMinor),
          transactions.rows.length,
          dto.from,
          dto.to,
          dto.idempotencyKey,
          actor.id,
        ],
      );

      const settlementId = inserted.rows[0].id;

      await client.query(
        `
          INSERT INTO settlement_items (
            settlement_id, transaction_id, internal_reference,
            amount, fee_amount, currency
          )
          SELECT $1, x.transaction_id, x.reference, x.amount, x.fee_amount, $2
          FROM unnest($3::uuid[], $4::text[], $5::numeric[], $6::numeric[])
            AS x(transaction_id, reference, amount, fee_amount)
        `,
        [
          settlementId,
          dto.currency,
          transactions.rows.map((row) => row.id),
          transactions.rows.map((row) => row.reference),
          transactions.rows.map((row) => row.amount),
          transactions.rows.map((row) => row.feeAmount),
        ],
      );

      return settlementId;
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "SETTLEMENT_BATCH_CREATED",
      targetType: "SETTLEMENT",
      targetId: batchId,
      metadata: {
        from: dto.from,
        to: dto.to,
        currency: dto.currency,
        idempotencyKey: dto.idempotencyKey,
      },
    });

    return this.findOne(batchId);
  }

  async reconcile(
    actor: AuthenticatedUser,
    settlementId: string,
    dto: ReconcileSettlementDto,
  ) {
    const providerRefs = new Set<string>();
    const internalRefs = new Set<string>();

    for (const record of dto.providerRecords) {
      const providerReference = record.providerReference.trim();

      if (providerRefs.has(providerReference)) {
        throw new BadRequestException(
          `Duplicate provider reference in payload: ${providerReference}`,
        );
      }

      providerRefs.add(providerReference);

      const internalReference = record.internalReference?.trim();

      if (internalReference) {
        if (internalRefs.has(internalReference)) {
          throw new BadRequestException(
            `Duplicate internal reference in payload: ${internalReference}`,
          );
        }

        internalRefs.add(internalReference);
      }

      if (parseMinorUnits(record.amount) <= 0n) {
        throw new BadRequestException(
          `Provider record ${providerReference} amount must be greater than zero`,
        );
      }

      if (record.feeAmount) {
        parseMinorUnits(record.feeAmount);
      }
    }

    const outcome = await this.db.transaction(async (client) => {
      const settlementResult = await client.query<{
        id: string;
        currency: "IDR" | "USD";
        status: string;
        itemCount: number;
      }>(
        `
          SELECT id, currency, status, item_count AS "itemCount"
          FROM settlements
          WHERE id = $1
          FOR UPDATE
        `,
        [settlementId],
      );

      const settlement = settlementResult.rows[0];

      if (!settlement) {
        throw new NotFoundException("Settlement batch not found");
      }

      if (
        settlement.status === "CANCELLED" ||
        settlement.status === "FAILED"
      ) {
        throw new ConflictException(
          `Settlement batch is ${settlement.status} and cannot be reconciled`,
        );
      }

      const already = await client.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM reconciliation_records WHERE settlement_id = $1`,
        [settlementId],
      );

      if (Number(already.rows[0]?.total ?? "0") > 0) {
        throw new ConflictException(
          "Settlement batch has already been reconciled; resolve open exceptions instead",
        );
      }

      const items = await client.query<SettlementItemRow>(
        `
          SELECT
            id,
            transaction_id AS "transactionId",
            internal_reference AS "internalReference",
            provider_reference AS "providerReference",
            amount::TEXT AS amount,
            fee_amount::TEXT AS "feeAmount",
            currency,
            status
          FROM settlement_items
          WHERE settlement_id = $1
          FOR UPDATE
        `,
        [settlementId],
      );

      for (const record of dto.providerRecords) {
        if (record.currency && record.currency !== settlement.currency) {
          throw new BadRequestException(
            `Provider record ${record.providerReference} currency does not match the batch`,
          );
        }
      }

      const byInternal = new Map<string, SettlementItemRow>();
      const byProvider = new Map<string, SettlementItemRow>();

      for (const item of items.rows) {
        if (item.internalReference) byInternal.set(item.internalReference, item);
        if (item.providerReference) byProvider.set(item.providerReference, item);
      }

      const usedItems = new Set<string>();
      const records: ReconciliationRecordInput[] = [];
      let matchedCount = 0;
      let exceptionCount = 0;

      const recordFor = (
        item: SettlementItemRow,
        provider: ProviderSettlementRecordDto | null,
      ): ReconciliationRecordInput => {
        const internalMinor = parseMinorUnits(item.amount);

        if (!provider) {
          return {
            settlementItemId: item.id,
            internalReference: item.internalReference,
            providerReference: null,
            internalAmount: item.amount,
            providerAmount: null,
            difference: null,
            status: "MISSING_PROVIDER",
          };
        }

        const providerMinor = parseMinorUnits(provider.amount);
        const diff = providerMinor - internalMinor;

        if (diff === 0n) {
          matchedCount += 1;

          return {
            settlementItemId: item.id,
            internalReference: item.internalReference,
            providerReference: provider.providerReference,
            internalAmount: item.amount,
            providerAmount: provider.amount,
            difference: "0.00",
            status: "MATCHED",
          };
        }

        exceptionCount += 1;

        return {
          settlementItemId: item.id,
          internalReference: item.internalReference,
          providerReference: provider.providerReference,
          internalAmount: item.amount,
          providerAmount: provider.amount,
          difference: formatMinorUnits(diff),
          status: "AMOUNT_MISMATCH",
        };
      };

      for (const record of dto.providerRecords) {
        const item =
          (record.internalReference
            ? byInternal.get(record.internalReference)
            : undefined) ?? byProvider.get(record.providerReference);

        if (!item || usedItems.has(item.id)) {
          continue;
        }

        usedItems.add(item.id);
        records.push(recordFor(item, record));
      }

      for (const item of items.rows) {
        if (usedItems.has(item.id)) continue;

        records.push(recordFor(item, null));
        exceptionCount += 1;
      }

      for (const record of dto.providerRecords) {
        const matched = records.some(
          (entry) => entry.providerReference === record.providerReference,
        );

        if (matched) continue;

        const amount = normalizeAmountString(record.amount);
        const insertedItem = await client.query<{ id: string }>(
          `
            INSERT INTO settlement_items (
              settlement_id, internal_reference, provider_reference,
              amount, fee_amount, currency, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'UNMATCHED')
            RETURNING id
          `,
          [
            settlementId,
            record.internalReference?.trim() || null,
            record.providerReference,
            amount,
            record.feeAmount ? normalizeAmountString(record.feeAmount) : "0.00",
            settlement.currency,
          ],
        );

        records.push({
          settlementItemId: insertedItem.rows[0].id,
          internalReference: record.internalReference ?? null,
          providerReference: record.providerReference,
          internalAmount: null,
          providerAmount: amount,
          difference: null,
          status: "MISSING_INTERNAL",
        });
        exceptionCount += 1;
      }

      await client.query(
        `
          INSERT INTO reconciliation_records (
            settlement_id, settlement_item_id, internal_reference,
            provider_reference, internal_amount, provider_amount,
            difference, currency, status
          )
          SELECT
            $1, x.item_id, x.internal_reference, x.provider_reference,
            x.internal_amount, x.provider_amount, x.difference, $2, x.status
          FROM unnest(
            $3::uuid[], $4::text[], $5::text[], $6::numeric[],
            $7::numeric[], $8::numeric[], $9::text[]
          ) AS x(
            item_id, internal_reference, provider_reference,
            internal_amount, provider_amount, difference, status
          )
        `,
        [
          settlementId,
          settlement.currency,
          records.map((entry) => entry.settlementItemId),
          records.map((entry) => entry.internalReference),
          records.map((entry) => entry.providerReference),
          records.map((entry) => entry.internalAmount),
          records.map((entry) => entry.providerAmount),
          records.map((entry) => entry.difference),
          records.map((entry) => entry.status),
        ],
      );

      await client.query(
        `
          UPDATE settlement_items i
          SET status = CASE r.status
            WHEN 'MATCHED' THEN 'MATCHED'
            WHEN 'AMOUNT_MISMATCH' THEN 'DISCREPANCY'
            ELSE 'UNMATCHED'
          END
          FROM reconciliation_records r
          WHERE r.settlement_item_id = i.id AND r.settlement_id = $1
        `,
        [settlementId],
      );

      await client.query(
        `
          INSERT INTO reconciliation_exceptions (
            settlement_id, record_id, severity, note
          )
          SELECT
            $1,
            r.id,
            CASE r.status
              WHEN 'AMOUNT_MISMATCH' THEN 'MEDIUM'
              ELSE 'HIGH'
            END,
            CASE r.status
              WHEN 'AMOUNT_MISMATCH'
                THEN 'Provider amount differs from the internal ledger amount'
              WHEN 'MISSING_PROVIDER'
                THEN 'No matching provider record was supplied'
              ELSE 'Provider record has no matching internal transaction'
            END
          FROM reconciliation_records r
          WHERE r.settlement_id = $1
            AND r.status IN (
              'AMOUNT_MISMATCH', 'MISSING_INTERNAL', 'MISSING_PROVIDER'
            )
          ON CONFLICT (record_id) DO NOTHING
        `,
        [settlementId],
      );

      const nextStatus = exceptionCount > 0 ? "PROCESSING" : "SETTLED";

      await client.query(
        `
          UPDATE settlements
          SET status = $2,
              matched_count = $3,
              exception_count = $4,
              item_count = (
                SELECT COUNT(*) FROM settlement_items
                WHERE settlement_id = $1
              ),
              settled_at = CASE WHEN $2 = 'SETTLED' THEN NOW() ELSE NULL END,
              updated_at = NOW()
          WHERE id = $1
        `,
        [settlementId, nextStatus, matchedCount, exceptionCount],
      );

      return { matchedCount, exceptionCount, status: nextStatus };
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "SETTLEMENT_RECONCILED",
      targetType: "SETTLEMENT",
      targetId: settlementId,
      metadata: {
        providerRecords: dto.providerRecords.length,
        matched: outcome.matchedCount,
        exceptions: outcome.exceptionCount,
        status: outcome.status,
      },
    });

    return this.findOne(settlementId);
  }

  async listReconciliation(query: ReconciliationQueryDto) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.settlementId) {
      params.push(query.settlementId);
      filters.push(`r.settlement_id = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`r.status = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push((page - 1) * pageSize);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            r.id,
            r.settlement_id AS "settlementId",
            s.reference AS "settlementReference",
            r.internal_reference AS "internalReference",
            r.provider_reference AS "providerReference",
            r.internal_amount::TEXT AS "internalAmount",
            r.provider_amount::TEXT AS "providerAmount",
            r.difference::TEXT AS difference,
            r.currency,
            r.status,
            r.created_at AS "createdAt"
          FROM reconciliation_records r
          JOIN settlements s ON s.id = r.settlement_id
          ${where}
          ORDER BY r.created_at DESC, r.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM reconciliation_records r
          ${where}
        `,
        countParams,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return { items: rows.rows, ...paginate(page, pageSize, total) };
  }

  async listExceptions(query: ReconciliationExceptionQueryDto) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.settlementId) {
      params.push(query.settlementId);
      filters.push(`e.settlement_id = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`e.status = $${params.length}`);
    }

    if (query.severity) {
      params.push(query.severity);
      filters.push(`e.severity = $${params.length}`);
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push((page - 1) * pageSize);

    const [rows, count] = await Promise.all([
      this.db.query(
        `
          SELECT
            e.id,
            e.settlement_id AS "settlementId",
            s.reference AS "settlementReference",
            e.record_id AS "recordId",
            r.status AS "recordStatus",
            r.internal_reference AS "internalReference",
            r.provider_reference AS "providerReference",
            r.internal_amount::TEXT AS "internalAmount",
            r.provider_amount::TEXT AS "providerAmount",
            r.difference::TEXT AS difference,
            r.currency,
            e.severity,
            e.status,
            e.note,
            e.created_at AS "createdAt",
            e.resolved_at AS "resolvedAt",
            u.email AS "resolvedByEmail"
          FROM reconciliation_exceptions e
          JOIN reconciliation_records r ON r.id = e.record_id
          JOIN settlements s ON s.id = e.settlement_id
          LEFT JOIN users u ON u.id = e.resolved_by
          ${where}
          ORDER BY e.created_at DESC, e.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM reconciliation_exceptions e ${where}`,
        countParams,
      ),
    ]);

    const total = Number(count.rows[0]?.total ?? "0");

    return { items: rows.rows, ...paginate(page, pageSize, total) };
  }

  async resolveException(
    actor: AuthenticatedUser,
    exceptionId: string,
    dto: ResolveExceptionDto,
  ) {
    const outcome = await this.db.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        settlementId: string;
        status: string;
        recordId: string;
      }>(
        `
          SELECT
            e.id,
            e.settlement_id AS "settlementId",
            e.status,
            e.record_id AS "recordId"
          FROM reconciliation_exceptions e
          WHERE e.id = $1
          FOR UPDATE
        `,
        [exceptionId],
      );

      const exception = result.rows[0];

      if (!exception) {
        throw new NotFoundException("Reconciliation exception not found");
      }

      if (exception.status !== "OPEN") {
        throw new ConflictException(
          `Exception is already ${exception.status.toLowerCase()}`,
        );
      }

      await client.query(
        `
          UPDATE reconciliation_exceptions
          SET status = $2, note = $3, resolved_by = $4,
              resolved_at = NOW()
          WHERE id = $1
        `,
        [exceptionId, dto.status, dto.note.trim(), actor.id],
      );

      await client.query(
        `
          UPDATE reconciliation_records
          SET status = 'RESOLVED', resolution_note = $2,
              resolved_by = $3, resolved_at = NOW()
          WHERE id = $1
        `,
        [exception.recordId, dto.note.trim(), actor.id],
      );

      const open = await client.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM reconciliation_exceptions
          WHERE settlement_id = $1 AND status = 'OPEN'
        `,
        [exception.settlementId],
      );

      const remaining = Number(open.rows[0]?.total ?? "0");
      let settlementStatus: string | null = null;

      if (remaining === 0) {
        const updated = await client.query<{ status: string }>(
          `
            UPDATE settlements
            SET status = 'SETTLED', settled_at = NOW(), updated_at = NOW()
            WHERE id = $1 AND status = 'PROCESSING'
            RETURNING status
          `,
          [exception.settlementId],
        );

        settlementStatus = updated.rows[0]?.status ?? null;
      }

      return {
        settlementId: exception.settlementId,
        remainingOpen: remaining,
        settlementStatus,
      };
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "RECONCILIATION_EXCEPTION_RESOLVED",
      targetType: "RECONCILIATION_EXCEPTION",
      targetId: exceptionId,
      metadata: {
        status: dto.status,
        note: dto.note.trim(),
        settlementId: outcome.settlementId,
      },
    });

    return {
      exceptionId,
      status: dto.status,
      remainingOpen: outcome.remainingOpen,
      settlementStatus: outcome.settlementStatus,
    };
  }

  async reconciliationReports() {
    const result = await this.db.query(
      `
        SELECT
          s.id,
          s.reference,
          s.status,
          s.currency,
          s.total_amount::TEXT AS "totalAmount",
          s.item_count AS "itemCount",
          s.matched_count AS "matchedCount",
          s.exception_count AS "exceptionCount",
          s.period_start::TEXT AS "periodStart",
          s.period_end::TEXT AS "periodEnd",
          s.settled_at AS "settledAt",
          s.created_at AS "createdAt",
          (
            SELECT COUNT(*)::INTEGER
            FROM reconciliation_records r
            WHERE r.settlement_id = s.id
          ) AS "reconciledCount",
          (
            SELECT COUNT(*)::INTEGER
            FROM reconciliation_exceptions e
            WHERE e.settlement_id = s.id AND e.status = 'OPEN'
          ) AS "openExceptions"
        FROM settlements s
        ORDER BY s.created_at DESC
        LIMIT 50
      `,
    );

    return {
      generatedAt: new Date().toISOString(),
      batches: result.rows,
    };
  }
}

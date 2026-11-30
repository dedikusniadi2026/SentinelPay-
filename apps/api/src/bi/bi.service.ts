import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import { AppRedisService } from "../common/redis/redis.service.js";
import type { BiDataset } from "./dto/bi.dto.js";

const DAY_MS = 86_400_000;
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 366;
const OVERVIEW_CACHE_TTL_SECONDS = 30;

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);

  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

function csv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  const header = columns.join(",");
  const body = rows.map((row) =>
    columns.map((column) => csvCell(row[column])).join(","),
  );

  return [header, ...body].join("\r\n");
}

@Injectable()
export class BiService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: AppRedisService,
  ) {}

  private async assertEnabled(): Promise<void> {
    const result = await this.db.query<{ enabled: boolean }>(
      `SELECT enabled FROM feature_flags WHERE key = 'bi.advanced_analytics'`,
    );

    if (result.rows[0]?.enabled !== true) {
      throw new ForbiddenException(
        "Advanced analytics is currently disabled by feature flag",
      );
    }
  }

  private resolveRange(from?: string, to?: string) {
    // The implicit "now" upper bound is bucketed to the cache TTL so repeated
    // overview requests within the same window share one cache entry instead
    // of producing a new key on every millisecond.
    const toDate = to
      ? new Date(to)
      : new Date(
          Math.floor(Date.now() / (OVERVIEW_CACHE_TTL_SECONDS * 1000)) *
            OVERVIEW_CACHE_TTL_SECONDS *
            1000,
        );
    const fromDate = from
      ? new Date(from)
      : new Date(toDate.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);

    if (
      Number.isNaN(fromDate.getTime()) ||
      Number.isNaN(toDate.getTime())
    ) {
      throw new BadRequestException("Invalid analytics range");
    }

    if (fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException(
        "Analytics start must be before analytics end",
      );
    }

    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_DAYS * DAY_MS) {
      throw new BadRequestException(
        `Analytics range cannot exceed ${MAX_RANGE_DAYS} days`,
      );
    }

    return { fromDate, toDate };
  }

  async overview(from?: string, to?: string) {
    await this.assertEnabled();
    const { fromDate, toDate } = this.resolveRange(from, to);
    const cacheKey =
      `sentinelpay:cache:bi:overview:${fromDate.toISOString()}:` +
      toDate.toISOString();

    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached) {
        return {
          ...(JSON.parse(cached) as Record<string, unknown>),
          cache: { hit: true, ttlSeconds: OVERVIEW_CACHE_TTL_SECONDS },
        };
      }
    } catch {
      // Cache availability must never block reporting.
    }

    const params = [fromDate, toDate];

    const [
      activity,
      kpis,
      customers,
      dailyCustomers,
      fraud,
      aml,
      cases,
      refunds,
      privacy,
      events,
      deliveries,
      failedLogins,
      accounting,
      feeIncome,
    ] = await Promise.all([
      this.db.query(
        `
          SELECT
            TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
            type,
            currency,
            COUNT(*)::INTEGER AS "count",
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::INTEGER AS "completed",
            COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS "failed",
            COALESCE(SUM(amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
              AS "volume",
            COALESCE(SUM(fee_amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
              AS "fees"
          FROM transactions
          WHERE created_at >= $1 AND created_at < $2
          GROUP BY 1, 2, 3
          ORDER BY 1 ASC, 2 ASC, 3 ASC
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            currency,
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::INTEGER AS "completed",
            COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS "failed",
            COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER AS "pending",
            COUNT(*) FILTER (WHERE status = 'REVERSED')::INTEGER AS "reversed",
            COALESCE(SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'DEPOSIT'
            ), 0)::TEXT AS "depositVolume",
            COALESCE(SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'WITHDRAWAL'
            ), 0)::TEXT AS "withdrawalVolume",
            COALESCE(SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'TRANSFER'
            ), 0)::TEXT AS "transferVolume",
            COALESCE(SUM(fee_amount) FILTER (
              WHERE status = 'COMPLETED'
            ), 0)::TEXT AS "fees",
            COALESCE(AVG(amount) FILTER (
              WHERE status = 'COMPLETED'
            ), 0)::NUMERIC(20, 2)::TEXT AS "averageTicket"
          FROM transactions
          WHERE created_at >= $1 AND created_at < $2
          GROUP BY currency
          ORDER BY currency
        `,
        params,
      ),
      this.db.query<{
        newCustomers: number;
        activeCustomers: number;
        loggedInCustomers: number;
      }>(
        `
          SELECT
            (
              SELECT COUNT(*)::INTEGER FROM users
              WHERE role = 'CUSTOMER' AND created_at >= $1 AND created_at < $2
            ) AS "newCustomers",
            (
              SELECT COUNT(DISTINCT user_id)::INTEGER FROM transactions
              WHERE created_at >= $1 AND created_at < $2
            ) AS "activeCustomers",
            (
              SELECT COUNT(*)::INTEGER FROM users
              WHERE role = 'CUSTOMER'
                AND last_login_at >= $1 AND last_login_at < $2
            ) AS "loggedInCustomers"
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
            COUNT(*)::INTEGER AS "newCustomers"
          FROM users
          WHERE role = 'CUSTOMER' AND created_at >= $1 AND created_at < $2
          GROUP BY 1
          ORDER BY 1 ASC
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*)::INTEGER AS "assessments",
            COUNT(*) FILTER (WHERE level = 'HIGH')::INTEGER AS "highRisk",
            COUNT(*) FILTER (WHERE decision = 'FLAGGED')::INTEGER AS "flagged",
            COUNT(*) FILTER (WHERE decision = 'CLEARED')::INTEGER AS "cleared",
            COUNT(*) FILTER (WHERE decision = 'PENDING')::INTEGER AS "pending",
            COALESCE(AVG(score), 0)::NUMERIC(5, 2)::TEXT AS "averageScore"
          FROM transaction_risk_assessments
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*) FILTER (
              WHERE status IN ('OPEN', 'INVESTIGATING')
            )::INTEGER AS "open",
            COUNT(*) FILTER (
              WHERE severity = 'CRITICAL' AND status IN ('OPEN', 'INVESTIGATING')
            )::INTEGER AS "criticalOpen"
          FROM aml_alerts
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*) FILTER (
              WHERE status IN ('OPEN', 'INVESTIGATING')
            )::INTEGER AS "open",
            COUNT(*) FILTER (
              WHERE status IN ('OPEN', 'INVESTIGATING')
                AND sla_due_at IS NOT NULL AND sla_due_at < NOW()
            )::INTEGER AS "overdue"
          FROM compliance_cases
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*)::INTEGER AS "total",
            COUNT(*) FILTER (WHERE status = 'REQUESTED')::INTEGER AS "requested",
            COUNT(*) FILTER (
              WHERE status = 'AWAITING_SECOND_APPROVAL'
            )::INTEGER AS "awaitingSecondApproval",
            COUNT(*) FILTER (WHERE status = 'APPROVED')::INTEGER AS "approved",
            COUNT(*) FILTER (WHERE status = 'PROCESSED')::INTEGER AS "processed",
            COUNT(*) FILTER (WHERE status = 'REJECTED')::INTEGER AS "rejected",
            COUNT(*) FILTER (WHERE status = 'EXPIRED')::INTEGER AS "expired"
          FROM refund_requests
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER AS "pending",
            COUNT(*) FILTER (WHERE status = 'PROCESSING')::INTEGER AS "processing",
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::INTEGER AS "completed",
            COUNT(*) FILTER (WHERE status = 'REJECTED')::INTEGER AS "rejected"
          FROM privacy_requests
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER AS "pending",
            COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS "failed",
            COUNT(*) FILTER (WHERE status = 'DEAD_LETTER')::INTEGER AS "deadLetter"
          FROM event_outbox
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            COUNT(*) FILTER (WHERE status = 'DELIVERED')::INTEGER AS "delivered",
            COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER AS "failed",
            COUNT(*) FILTER (WHERE status = 'DEAD_LETTER')::INTEGER AS "deadLetter"
          FROM webhook_deliveries
          WHERE created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT COUNT(*)::INTEGER AS "failedLogins"
          FROM security_events
          WHERE event_type = 'LOGIN_FAILED'
            AND created_at >= $1 AND created_at < $2
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            la.currency,
            COALESCE(SUM(le.amount) FILTER (
              WHERE le.direction = 'DEBIT'
            ), 0)::TEXT AS "debits",
            COALESCE(SUM(le.amount) FILTER (
              WHERE le.direction = 'CREDIT'
            ), 0)::TEXT AS "credits",
            (
              COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'DEBIT'), 0)
              = COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'CREDIT'), 0)
            ) AS "balanced"
          FROM ledger_entries le
          JOIN ledger_accounts la ON la.id = le.account_id
          JOIN ledger_journals lj ON lj.id = le.journal_id
          WHERE lj.created_at >= $1 AND lj.created_at < $2
          GROUP BY la.currency
          ORDER BY la.currency
        `,
        params,
      ),
      this.db.query(
        `
          SELECT
            la.currency,
            COALESCE(SUM(
              CASE WHEN le.direction = 'CREDIT' THEN le.amount ELSE -le.amount END
            ), 0)::TEXT AS "feeIncome"
          FROM ledger_entries le
          JOIN ledger_accounts la ON la.id = le.account_id
          JOIN ledger_journals lj ON lj.id = le.journal_id
          WHERE la.account_type = 'SYSTEM'
            AND la.code LIKE 'SYSTEM:FEE:%'
            AND lj.created_at >= $1 AND lj.created_at < $2
          GROUP BY la.currency
          ORDER BY la.currency
        `,
        params,
      ),
    ]);

    const report = {
      range: { from: fromDate.toISOString(), to: toDate.toISOString() },
      definitions: {
        operational:
          "Operational metrics are derived from application tables (transactions, refunds, risk assessments). They are not accounting statements.",
        accounting:
          "Accounting figures are derived from the immutable double-entry ledger and represent posted journals only.",
      },
      operational: {
        transactionActivity: activity.rows,
        kpis: kpis.rows.map((row: Record<string, unknown>) => ({
          ...row,
          successRate:
            Number(row.completed) + Number(row.failed) === 0
              ? null
              : Math.round(
                  (Number(row.completed) /
                    (Number(row.completed) + Number(row.failed))) *
                    10_000,
                ) / 100,
        })),
        customers: customers.rows[0],
        customerSignupsByDay: dailyCustomers.rows,
        fraud: fraud.rows[0],
        aml: aml.rows[0],
        complianceCases: cases.rows[0],
        refunds: refunds.rows[0],
        privacyRequests: privacy.rows[0],
        events: events.rows[0],
        webhookDeliveries: deliveries.rows[0],
        failedLogins: failedLogins.rows[0],
      },
      accounting: {
        trialBalance: accounting.rows,
        feeIncome: feeIncome.rows,
      },
    };

    try {
      await this.redis.client.set(
        cacheKey,
        JSON.stringify(report),
        "EX",
        OVERVIEW_CACHE_TTL_SECONDS,
      );
    } catch {
      // Cache availability must never block reporting.
    }

    return {
      ...report,
      cache: { hit: false, ttlSeconds: OVERVIEW_CACHE_TTL_SECONDS },
    };
  }

  async exportReport(dataset: BiDataset, from?: string, to?: string) {
    await this.assertEnabled();
    const { fromDate, toDate } = this.resolveRange(from, to);
    const params = [fromDate, toDate];

    switch (dataset) {
      case "transactions": {
        const report = await this.db.query(
          `
            SELECT
              TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
              type,
              currency,
              COUNT(*)::INTEGER AS "count",
              COUNT(*) FILTER (WHERE status = 'COMPLETED')::INTEGER AS "completed",
              COALESCE(SUM(amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
                AS "volume",
              COALESCE(SUM(fee_amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
                AS "fees"
            FROM transactions
            WHERE created_at >= $1 AND created_at < $2
            GROUP BY 1, 2, 3
            ORDER BY 1 ASC, 2 ASC, 3 ASC
          `,
          params,
        );

        return {
          fileName: "sentinelpay-bi-transactions.csv",
          csv: csv(report.rows, [
            "day",
            "type",
            "currency",
            "count",
            "completed",
            "volume",
            "fees",
          ]),
        };
      }
      case "revenue": {
        const report = await this.db.query(
          `
            SELECT
              la.currency,
              COALESCE(SUM(
                CASE WHEN le.direction = 'CREDIT' THEN le.amount ELSE -le.amount END
              ), 0)::TEXT AS "feeIncome"
            FROM ledger_entries le
            JOIN ledger_accounts la ON la.id = le.account_id
            JOIN ledger_journals lj ON lj.id = le.journal_id
            WHERE la.account_type = 'SYSTEM'
              AND la.code LIKE 'SYSTEM:FEE:%'
              AND lj.created_at >= $1 AND lj.created_at < $2
            GROUP BY la.currency
            ORDER BY la.currency
          `,
          params,
        );

        const operational = await this.db.query(
          `
            SELECT currency,
              COALESCE(SUM(fee_amount) FILTER (
                WHERE status = 'COMPLETED'
              ), 0)::TEXT AS "operationalFees"
            FROM transactions
            WHERE created_at >= $1 AND created_at < $2
            GROUP BY currency
            ORDER BY currency
          `,
          params,
        );

        const merged = report.rows.map((row: Record<string, unknown>) => ({
          ...row,
          operationalFees:
            operational.rows.find(
              (item: Record<string, unknown>) =>
                item.currency === row.currency,
            )?.operationalFees ?? "0",
        }));

        return {
          fileName: "sentinelpay-bi-revenue.csv",
          csv: csv(merged, [
            "currency",
            "feeIncome",
            "operationalFees",
          ]),
        };
      }
      case "customers": {
        const report = await this.db.query(
          `
            SELECT
              TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
              COUNT(*)::INTEGER AS "newCustomers"
            FROM users
            WHERE role = 'CUSTOMER' AND created_at >= $1 AND created_at < $2
            GROUP BY 1
            ORDER BY 1 ASC
          `,
          params,
        );

        return {
          fileName: "sentinelpay-bi-customers.csv",
          csv: csv(report.rows, ["day", "newCustomers"]),
        };
      }
      case "risk": {
        const report = await this.db.query(
          `
            SELECT
              TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
              level,
              decision,
              COUNT(*)::INTEGER AS "count",
              COALESCE(AVG(score), 0)::NUMERIC(5, 2)::TEXT AS "averageScore"
            FROM transaction_risk_assessments
            WHERE created_at >= $1 AND created_at < $2
            GROUP BY 1, 2, 3
            ORDER BY 1 ASC, 2 ASC, 3 ASC
          `,
          params,
        );

        return {
          fileName: "sentinelpay-bi-risk.csv",
          csv: csv(report.rows, [
            "day",
            "level",
            "decision",
            "count",
            "averageScore",
          ]),
        };
      }
    }
  }
}

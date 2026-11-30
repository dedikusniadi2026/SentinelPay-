import { BadRequestException, Injectable } from "@nestjs/common";

import { AppRedisService } from "../common/redis/redis.service.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  formatMinorUnits,
  parseMinorUnits,
} from "../common/money/money.js";
import type { ReportKind } from "./dto/reports.dto.js";
import {
  customersCsv,
  financialCsv,
  refundsCsv,
  reportFileName,
  settlementsCsv,
  transactionsCsv,
  transfersCsv,
  walletsCsv,
} from "./reports-csv.js";
import type {
  CustomerReport,
  FinancialCurrencyRow,
  FinancialReport,
  OverviewReport,
  PostgresHealth,
  RedisHealth,
  RefundReport,
  ReportCurrency,
  ReportRange,
  SettlementReport,
  SystemHealthReport,
  TransactionReport,
  TransferReport,
  WalletReport,
} from "./reports.types.js";

const DAY_MS = 86_400_000;
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 366;

function successRate(completed: number, failed: number): number | null {
  const terminal = completed + failed;

  if (terminal === 0) return null;

  return Math.round((completed / terminal) * 10_000) / 100;
}

function firstInfoValue(info: string, key: string): string | null {
  const match = info.match(new RegExp(`^${key}:(.*)$`, "m"));

  return match ? match[1].trim() : null;
}

function infoNumber(info: string, key: string): number | null {
  const value = firstInfoValue(info, key);
  if (value === null) return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

@Injectable()
export class AdminReportsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: AppRedisService,
  ) {}

  async financial(from?: string, to?: string): Promise<FinancialReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const result = await this.db.query<FinancialCurrencyRow>(
      `
        SELECT
          currency,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::INTEGER
            AS "completedCount",
          COUNT(*) FILTER (WHERE status = 'FAILED')::INTEGER
            AS "failedCount",
          COUNT(*) FILTER (WHERE status = 'PENDING')::INTEGER
            AS "pendingCount",
          COUNT(*) FILTER (WHERE status = 'REVERSED')::INTEGER
            AS "reversedCount",
          COALESCE(SUM(amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
            AS "volume",
          COALESCE(SUM(fee_amount) FILTER (WHERE status = 'COMPLETED'), 0)::TEXT
            AS "fees",
          COALESCE(
            SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'DEPOSIT'
            ),
            0
          )::TEXT AS "deposits",
          COALESCE(
            SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'WITHDRAWAL'
            ),
            0
          )::TEXT AS "withdrawals",
          COALESCE(
            SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'TRANSFER'
            ),
            0
          )::TEXT AS "transfers",
          COALESCE(
            SUM(amount) FILTER (
              WHERE status = 'COMPLETED' AND type = 'REVERSAL'
            ),
            0
          )::TEXT AS "reversals"
        FROM transactions
        WHERE created_at >= $1 AND created_at < $2
        GROUP BY currency
        ORDER BY currency
      `,
      [fromDate, toDate],
    );

    const currencies = result.rows.map((row) => ({
      ...row,
      successRate: successRate(row.completedCount, row.failedCount),
    }));
    const sum = (key: keyof FinancialCurrencyRow) =>
      currencies.reduce((total, row) => total + Number(row[key]), 0);

    return {
      range,
      currencies,
      transactionCount: sum("completedCount") + sum("failedCount") +
        sum("pendingCount") + sum("reversedCount"),
      completedCount: sum("completedCount"),
      failedCount: sum("failedCount"),
      pendingCount: sum("pendingCount"),
      reversedCount: sum("reversedCount"),
    };
  }

  async transactions(
    from?: string,
    to?: string,
  ): Promise<TransactionReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const result = await this.db.query<{
      type: string;
      status: string;
      currency: ReportCurrency;
      count: number;
      volume: string;
      fees: string;
    }>(
      `
        SELECT
          type,
          status,
          currency,
          COUNT(*)::INTEGER AS "count",
          COALESCE(SUM(amount), 0)::TEXT AS "volume",
          COALESCE(SUM(fee_amount), 0)::TEXT AS "fees"
        FROM transactions
        WHERE created_at >= $1 AND created_at < $2
        GROUP BY type, status, currency
        ORDER BY type, status, currency
      `,
      [fromDate, toDate],
    );

    return { range, rows: result.rows };
  }

  async customers(from?: string, to?: string): Promise<CustomerReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const [summary, roles] = await Promise.all([
      this.db.query<CustomerReport["summary"]>(
        `
          SELECT
            COUNT(*)::INTEGER AS "total",
            COUNT(*) FILTER (
              WHERE created_at >= $1 AND created_at < $2
            )::INTEGER AS "newInRange",
            COUNT(*) FILTER (
              WHERE email_verified_at IS NOT NULL
            )::INTEGER AS "verified",
            COUNT(*) FILTER (WHERE status = 'ACTIVE')::INTEGER AS "active",
            COUNT(*) FILTER (WHERE status = 'SUSPENDED')::INTEGER
              AS "suspended",
            COUNT(*) FILTER (WHERE status = 'CLOSED')::INTEGER AS "closed"
          FROM users
          WHERE role = 'CUSTOMER'
        `,
        [fromDate, toDate],
      ),
      this.db.query<{ role: string; count: number }>(
        `
          SELECT role, COUNT(*)::INTEGER AS "count"
          FROM users
          GROUP BY role
          ORDER BY "count" DESC, role ASC
        `,
      ),
    ]);

    return {
      range,
      summary: summary.rows[0],
      roles: roles.rows,
    };
  }

  async wallets(from?: string, to?: string): Promise<WalletReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const result = await this.db.query<
      WalletReport["currencies"][number]
    >(
      `
        SELECT
          currency,
          COUNT(*)::INTEGER AS "total",
          COUNT(*) FILTER (WHERE status = 'ACTIVE')::INTEGER AS "active",
          COUNT(*) FILTER (WHERE status = 'FROZEN')::INTEGER AS "frozen",
          COUNT(*) FILTER (WHERE status = 'CLOSED')::INTEGER AS "closed",
          COALESCE(SUM(balance), 0)::TEXT AS "balance",
          COUNT(*) FILTER (
            WHERE created_at >= $1 AND created_at < $2
          )::INTEGER AS "createdInRange"
        FROM wallets
        GROUP BY currency
        ORDER BY currency
      `,
      [fromDate, toDate],
    );

    return { range, currencies: result.rows };
  }

  async transfers(from?: string, to?: string): Promise<TransferReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const result = await this.db.query<{
      currency: ReportCurrency;
      status: string;
      count: number;
      volume: string;
      fees: string;
    }>(
      `
        SELECT
          currency,
          status,
          COUNT(*)::INTEGER AS "count",
          COALESCE(SUM(amount), 0)::TEXT AS "volume",
          COALESCE(SUM(fee_amount), 0)::TEXT AS "fees"
        FROM transactions
        WHERE type = 'TRANSFER'
          AND created_at >= $1 AND created_at < $2
        GROUP BY currency, status
        ORDER BY currency, status
      `,
      [fromDate, toDate],
    );

    const byCurrency = new Map<
      ReportCurrency,
      {
        completed: number;
        failed: number;
        pending: number;
        reversed: number;
        volumeMinor: bigint;
        feeMinor: bigint;
      }
    >();

    for (const row of result.rows) {
      const entry = byCurrency.get(row.currency) ?? {
        completed: 0,
        failed: 0,
        pending: 0,
        reversed: 0,
        volumeMinor: 0n,
        feeMinor: 0n,
      };

      if (row.status === "COMPLETED") {
        entry.completed += row.count;
        entry.volumeMinor += parseMinorUnits(row.volume);
        entry.feeMinor += parseMinorUnits(row.fees);
      } else if (row.status === "FAILED") {
        entry.failed += row.count;
      } else if (row.status === "REVERSED") {
        entry.reversed += row.count;
      } else {
        entry.pending += row.count;
      }

      byCurrency.set(row.currency, entry);
    }

    return {
      range,
      currencies: [...byCurrency.entries()].map(([currency, entry]) => ({
        currency,
        completed: entry.completed,
        failed: entry.failed,
        pending: entry.pending,
        reversed: entry.reversed,
        volume: formatMinorUnits(entry.volumeMinor),
        fees: formatMinorUnits(entry.feeMinor),
        averageTicket:
          entry.completed > 0
            ? formatMinorUnits(
                (entry.volumeMinor + BigInt(entry.completed) / 2n) /
                  BigInt(entry.completed),
              )
            : null,
        successRate: successRate(entry.completed, entry.failed),
      })),
    };
  }

  async refunds(from?: string, to?: string): Promise<RefundReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const result = await this.db.query<{
      currency: ReportCurrency;
      status: string;
      count: number;
      amount: string;
    }>(
      `
        SELECT
          currency,
          status,
          COUNT(*)::INTEGER AS "count",
          COALESCE(SUM(amount), 0)::TEXT AS "amount"
        FROM refund_requests
        WHERE created_at >= $1 AND created_at < $2
        GROUP BY currency, status
        ORDER BY currency, status
      `,
      [fromDate, toDate],
    );

    const processed = new Map<ReportCurrency, { count: number; minor: bigint }>();

    for (const row of result.rows) {
      if (row.status !== "PROCESSED") continue;

      const entry = processed.get(row.currency) ?? { count: 0, minor: 0n };
      entry.count += row.count;
      entry.minor += parseMinorUnits(row.amount);
      processed.set(row.currency, entry);
    }

    return {
      range,
      rows: result.rows,
      processedByCurrency: [...processed.entries()].map(
        ([currency, entry]) => ({
          currency,
          count: entry.count,
          amount: formatMinorUnits(entry.minor),
        }),
      ),
    };
  }

  async settlements(from?: string, to?: string): Promise<SettlementReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to);

    const [rows, items, environment] = await Promise.all([
      this.db.query<{
        currency: ReportCurrency;
        status: string;
        count: number;
        totalAmount: string;
        feeTotal: string;
      }>(
        `
          SELECT
            currency,
            status,
            COUNT(*)::INTEGER AS "count",
            COALESCE(SUM(total_amount), 0)::TEXT AS "totalAmount",
            COALESCE(SUM(fee_total), 0)::TEXT AS "feeTotal"
          FROM settlements
          WHERE created_at >= $1 AND created_at < $2
          GROUP BY currency, status
          ORDER BY currency, status
        `,
        [fromDate, toDate],
      ),
      this.db.query<{
        openExceptions: number;
        totalItems: number;
        matchedItems: number;
      }>(
        `
          SELECT
            (
              SELECT COUNT(*)::INTEGER FROM reconciliation_exceptions
              WHERE status = 'OPEN'
            ) AS "openExceptions",
            (
              SELECT COUNT(*)::INTEGER FROM settlement_items
            ) AS "totalItems",
            (
              SELECT COUNT(*)::INTEGER FROM settlement_items
              WHERE status = 'MATCHED'
            ) AS "matchedItems"
        `,
      ),
      this.db.query<{ production: boolean }>(
        `
          SELECT COALESCE(BOOL_OR(environment = 'PRODUCTION'), FALSE)
            AS "production"
          FROM settlements
        `,
      ),
    ]);

    return {
      range,
      rows: rows.rows,
      openExceptions: items.rows[0]?.openExceptions ?? 0,
      totalItems: items.rows[0]?.totalItems ?? 0,
      matchedItems: items.rows[0]?.matchedItems ?? 0,
      environment: environment.rows[0]?.production ? "PRODUCTION" : "SANDBOX",
    };
  }

  async overview(
    from?: string,
    to?: string,
    timeZone?: string,
  ): Promise<OverviewReport> {
    const { range, fromDate, toDate } = this.resolveRange(from, to, timeZone);
    const tz = range.timeZone ?? "UTC";

    const [financial, wallets, refunds, settlements, series] = await Promise.all([
      this.financial(from, to),
      this.wallets(from, to),
      this.refunds(from, to),
      this.settlements(from, to),
      this.db.query<{
        day: string;
        currency: ReportCurrency;
        count: number;
        volume: string;
        fees: string;
      }>(
        `
          SELECT
            (created_at AT TIME ZONE $3)::date::TEXT AS "day",
            currency,
            COUNT(*)::INTEGER AS "count",
            COALESCE(SUM(amount), 0)::TEXT AS "volume",
            COALESCE(SUM(fee_amount), 0)::TEXT AS "fees"
          FROM transactions
          WHERE status = 'COMPLETED'
            AND created_at >= $1 AND created_at < $2
          GROUP BY 1, currency
          ORDER BY 1, currency
        `,
        [fromDate, toDate, tz],
      ),
    ]);

    const currencies = new Map<
      ReportCurrency,
      OverviewReport["currencies"][number]
    >();

    const ensure = (currency: ReportCurrency) => {
      let entry = currencies.get(currency);

      if (!entry) {
        entry = {
          currency,
          transactionCount: 0,
          completedTransactions: 0,
          volume: "0.00",
          fees: "0.00",
          deposits: "0.00",
          withdrawals: "0.00",
          transfers: "0.00",
          walletBalance: "0.00",
          refundedAmount: "0.00",
          settledAmount: "0.00",
        };
        currencies.set(currency, entry);
      }

      return entry;
    };

    for (const row of financial.currencies) {
      const entry = ensure(row.currency);
      entry.transactionCount =
        row.completedCount + row.failedCount + row.pendingCount + row.reversedCount;
      entry.completedTransactions = row.completedCount;
      entry.volume = row.volume;
      entry.fees = row.fees;
      entry.deposits = row.deposits;
      entry.withdrawals = row.withdrawals;
      entry.transfers = row.transfers;
    }

    for (const row of wallets.currencies) {
      ensure(row.currency).walletBalance = row.balance;
    }

    for (const row of refunds.processedByCurrency) {
      ensure(row.currency).refundedAmount = row.amount;
    }

    for (const row of settlements.rows) {
      if (row.status !== "SETTLED") continue;

      const entry = ensure(row.currency);
      entry.settledAmount = formatMinorUnits(
        parseMinorUnits(entry.settledAmount) + parseMinorUnits(row.totalAmount),
      );
    }

    return {
      range,
      currencies: [...currencies.values()].sort((a, b) =>
        a.currency.localeCompare(b.currency),
      ),
      series: series.rows,
      generatedAt: new Date().toISOString(),
    };
  }

  async exportReport(
    kind: ReportKind,
    from?: string,
    to?: string,
  ): Promise<{ fileName: string; csv: string }> {
    let result: { range: ReportRange; csv: string } | null = null;

    switch (kind) {
      case "financial": {
        const report = await this.financial(from, to);
        result = { range: report.range, csv: financialCsv(report) };
        break;
      }
      case "transactions": {
        const report = await this.transactions(from, to);
        result = { range: report.range, csv: transactionsCsv(report) };
        break;
      }
      case "customers": {
        const report = await this.customers(from, to);
        result = { range: report.range, csv: customersCsv(report) };
        break;
      }
      case "wallets": {
        const report = await this.wallets(from, to);
        result = { range: report.range, csv: walletsCsv(report) };
        break;
      }
      case "transfers": {
        const report = await this.transfers(from, to);
        result = { range: report.range, csv: transfersCsv(report) };
        break;
      }
      case "refunds": {
        const report = await this.refunds(from, to);
        result = { range: report.range, csv: refundsCsv(report) };
        break;
      }
      case "settlements": {
        const report = await this.settlements(from, to);
        result = { range: report.range, csv: settlementsCsv(report) };
        break;
      }
    }

    if (!result) {
      throw new BadRequestException(`Unsupported report: ${kind}`);
    }

    return {
      fileName: reportFileName(kind, result.range),
      csv: result.csv,
    };
  }

  async systemHealth(): Promise<SystemHealthReport> {
    const postgres: PostgresHealth = {
      status: "error",
      latencyMs: null,
      version: null,
      databaseSizeBytes: null,
      activeConnections: null,
      appliedMigrations: null,
    };

    const started = Date.now();

    try {
      const result = await this.db.query<{
        version: string;
        size: string;
        connections: number;
        migrations: number;
      }>(
        `
          SELECT
            version() AS "version",
            pg_database_size(current_database())::TEXT AS "size",
            (
              SELECT COUNT(*)::INTEGER
              FROM pg_stat_activity
              WHERE datname = current_database()
            ) AS "connections",
            (SELECT COUNT(*)::INTEGER FROM schema_migrations) AS "migrations"
        `,
      );

      postgres.status = "ok";
      postgres.latencyMs = Date.now() - started;
      postgres.version = result.rows[0].version;
      postgres.databaseSizeBytes = result.rows[0].size;
      postgres.activeConnections = result.rows[0].connections;
      postgres.appliedMigrations = result.rows[0].migrations;
    } catch {
      // Health is reported through the status and latency fields.
    }

    const redis: RedisHealth = {
      status: "error",
      latencyMs: null,
      version: null,
      usedMemory: null,
      connectedClients: null,
      uptimeSeconds: null,
      keys: null,
    };

    const redisStarted = Date.now();

    try {
      const pong = await this.redis.client.ping();

      if (pong === "PONG") {
        redis.status = "ok";
        redis.latencyMs = Date.now() - redisStarted;

        const info = await this.redis.client.info();
        redis.version = firstInfoValue(info, "redis_version");
        redis.usedMemory = firstInfoValue(info, "used_memory_human");
        redis.connectedClients = infoNumber(info, "connected_clients");
        redis.uptimeSeconds = infoNumber(info, "uptime_in_seconds");
        redis.keys = await this.redis.client.dbsize();
      }
    } catch {
      // Health is reported through the status and latency fields.
    }

    return {
      status:
        postgres.status === "ok" && redis.status === "ok"
          ? "ok"
          : "degraded",
      checkedAt: new Date().toISOString(),
      runtime: {
        node: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        rssBytes: process.memoryUsage().rss,
        environment: process.env.NODE_ENV ?? "unknown",
        version: process.env.npm_package_version ?? null,
      },
      postgres,
      redis,
      backgroundJobs: {
        configured: false,
        note: "No background job or queue system is configured in this deployment.",
      },
    };
  }

  private validateTimeZone(value?: string): string {
    const timeZone = value?.trim() || "UTC";

    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    } catch {
      throw new BadRequestException(
        "timeZone must be a valid IANA time zone name",
      );
    }

    return timeZone;
  }

  private resolveRange(
    from?: string,
    to?: string,
    timeZone?: string,
  ): { range: ReportRange; fromDate: Date; toDate: Date } {
    const tz = this.validateTimeZone(timeZone);
    const toDate = to ? new Date(to) : new Date();
    const fromDate = from
      ? new Date(from)
      : new Date(toDate.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);

    if (
      Number.isNaN(fromDate.getTime()) ||
      Number.isNaN(toDate.getTime())
    ) {
      throw new BadRequestException("Invalid report range.");
    }

    if (fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException(
        "Report start must be before report end.",
      );
    }

    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_DAYS * DAY_MS) {
      throw new BadRequestException(
        `Report range cannot exceed ${MAX_RANGE_DAYS} days.`,
      );
    }

    return {
      fromDate,
      toDate,
      range: {
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        timeZone: tz,
      },
    };
  }
}
import { Injectable } from "@nestjs/common";
import type { QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import {
  formatMinorUnits,
  parseMinorUnits,
} from "../common/money/money.js";

interface CurrencyTotalsRow extends QueryResultRow {
  currency: "IDR" | "USD";
  deposits: string;
  withdrawals: string;
  withdrawal_fees: string;
  transfers: string;
  reversals: string;
  transaction_count: string;
}

interface DailyRow extends QueryResultRow {
  day: string;
  currency: "IDR" | "USD";
  deposits: string;
  withdrawals: string;
  transfers: string;
}

interface DestinationRow extends QueryResultRow {
  wallet_id: string;
  wallet_name: string;
  currency: "IDR" | "USD";
  transfers: string;
  total: string;
}

interface BusiestDayRow extends QueryResultRow {
  day: string;
  total: string;
}

export interface SpendingCurrencySummary {
  currency: "IDR" | "USD";
  deposits: string;
  withdrawals: string;
  withdrawalFees: string;
  transfers: string;
  reversals: string;
  externalNetFlow: string;
  transactionCount: number;
  averageDailyOutflow: string;
}

@Injectable()
export class InsightsService {
  constructor(private readonly db: DatabaseService) {}

  async overview(userId: string, requestedDays?: number) {
    const days = Math.min(365, Math.max(7, requestedDays ?? 30));
    const interval = `${days} days`;

    const [totals, daily, destinations, busiest, flagged] =
      await Promise.all([
        this.db.query<CurrencyTotalsRow>(
          `
            SELECT
              currency,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'DEPOSIT' AND status = 'COMPLETED'
              ), 0)::TEXT AS deposits,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'WITHDRAWAL' AND status = 'COMPLETED'
              ), 0)::TEXT AS withdrawals,
              COALESCE(SUM(fee_amount) FILTER (
                WHERE status = 'COMPLETED'
              ), 0)::TEXT AS withdrawal_fees,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'TRANSFER' AND status = 'COMPLETED'
              ), 0)::TEXT AS transfers,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'REVERSAL' AND status = 'COMPLETED'
              ), 0)::TEXT AS reversals,
              COUNT(*) FILTER (WHERE status = 'COMPLETED')::TEXT AS transaction_count
            FROM transactions
            WHERE user_id = $1
              AND created_at >= NOW() - $2::INTERVAL
            GROUP BY currency
            ORDER BY currency
          `,
          [userId, interval],
        ),
        this.db.query<DailyRow>(
          `
            SELECT
              TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
              currency,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'DEPOSIT' AND status = 'COMPLETED'
              ), 0)::TEXT AS deposits,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'WITHDRAWAL' AND status = 'COMPLETED'
              ), 0)::TEXT AS withdrawals,
              COALESCE(SUM(amount) FILTER (
                WHERE type = 'TRANSFER' AND status = 'COMPLETED'
              ), 0)::TEXT AS transfers
            FROM transactions
            WHERE user_id = $1
              AND status = 'COMPLETED'
              AND created_at >= NOW() - $2::INTERVAL
            GROUP BY day, currency
            ORDER BY day ASC, currency ASC
          `,
          [userId, interval],
        ),
        this.db.query<DestinationRow>(
          `
            SELECT
              t.to_wallet_id AS wallet_id,
              w.name AS wallet_name,
              w.currency,
              COUNT(*)::TEXT AS transfers,
              SUM(t.amount)::TEXT AS total
            FROM transactions t
            INNER JOIN wallets w ON w.id = t.to_wallet_id
            WHERE t.user_id = $1
              AND t.type = 'TRANSFER'
              AND t.status = 'COMPLETED'
              AND t.created_at >= NOW() - $2::INTERVAL
            GROUP BY t.to_wallet_id, w.name, w.currency
            ORDER BY SUM(t.amount) DESC
            LIMIT 5
          `,
          [userId, interval],
        ),
        this.db.query<BusiestDayRow>(
          `
            SELECT
              TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
              COUNT(*)::TEXT AS total
            FROM transactions
            WHERE user_id = $1
              AND status = 'COMPLETED'
              AND created_at >= NOW() - $2::INTERVAL
            GROUP BY day
            ORDER BY COUNT(*) DESC, day ASC
            LIMIT 1
          `,
          [userId, interval],
        ),
        this.db.query<{ total: string }>(
          `
            SELECT COUNT(*)::TEXT AS total
            FROM transactions
            WHERE user_id = $1 AND review_status = 'FLAGGED'
          `,
          [userId],
        ),
      ]);

    const currencies: SpendingCurrencySummary[] = totals.rows.map(
      (row) => {
        const deposits = parseMinorUnits(row.deposits);
        const withdrawals = parseMinorUnits(row.withdrawals);
        const fees = parseMinorUnits(row.withdrawal_fees);
        const reversals = parseMinorUnits(row.reversals);
        const net = deposits + reversals - withdrawals - fees;
        const dailyOutflow =
          (withdrawals + fees) / BigInt(days);

        return {
          currency: row.currency,
          deposits: formatMinorUnits(deposits),
          withdrawals: formatMinorUnits(withdrawals),
          withdrawalFees: formatMinorUnits(fees),
          transfers: formatMinorUnits(parseMinorUnits(row.transfers)),
          reversals: formatMinorUnits(reversals),
          externalNetFlow: formatMinorUnits(net),
          transactionCount: Number(row.transaction_count),
          averageDailyOutflow: formatMinorUnits(dailyOutflow),
        };
      },
    );

    const from = new Date(Date.now() - days * 86_400_000)
      .toISOString()
      .slice(0, 10);

    return {
      period: {
        days,
        from,
        to: new Date().toISOString().slice(0, 10),
      },
      currencies,
      daily: daily.rows.map((row) => ({
        date: row.day,
        currency: row.currency,
        deposits: formatMinorUnits(parseMinorUnits(row.deposits)),
        withdrawals: formatMinorUnits(
          parseMinorUnits(row.withdrawals),
        ),
        transfers: formatMinorUnits(parseMinorUnits(row.transfers)),
      })),
      topDestinations: destinations.rows.map((row) => ({
        walletId: row.wallet_id,
        walletName: row.wallet_name,
        currency: row.currency,
        transferCount: Number(row.transfers),
        total: formatMinorUnits(parseMinorUnits(row.total)),
      })),
      busiestDay: busiest.rows[0]
        ? {
            date: busiest.rows[0].day,
            transactionCount: Number(busiest.rows[0].total),
          }
        : null,
      flaggedTransactions: Number(flagged.rows[0]?.total ?? "0"),
    };
  }
}

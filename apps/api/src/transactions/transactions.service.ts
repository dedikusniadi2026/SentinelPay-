import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";

import { toCsv } from "../common/csv/csv.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  calculateFeeMinor,
  formatMinorUnits,
  normalizeAmountString,
  parseMinorUnits,
} from "../common/money/money.js";
import { EVENT_TYPES, OutboxService } from "../events/outbox.service.js";
import { LedgerService } from "../ledger/ledger.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { RiskService } from "../risk/risk.service.js";
import { TransactionRulesService } from "../transaction-rules/transaction-rules.service.js";
import type { StatementQueryDto } from "./dto/statement-query.dto.js";
import type {
  AdminTransactionQueryDto,
  TransactionQueryDto,
} from "./dto/transaction-query.dto.js";
import type { TransactionResponse } from "./dto/transaction-response.dto.js";
import type { CreateTransferDto } from "./dto/create-transfer.dto.js";
import type { CreateFundingDto } from "./dto/create-funding.dto.js";

interface WalletRow extends QueryResultRow {
  id: string;
  name: string;
  currency: "IDR" | "USD";
  balance: string;
  status: "ACTIVE" | "FROZEN" | "CLOSED";
}

export interface TransactionRow extends QueryResultRow, TransactionResponse {
  userId: string;
  userEmail?: string;
  idempotencyKey: string;
  reviewNote: string | null;
}

interface LimitPolicy {
  maxPerTransaction: bigint;
  maxDeposit: bigint;
  dailyOutgoing: bigint;
}

const LIMITS: Record<"IDR" | "USD", LimitPolicy> = {
  IDR: {
    maxPerTransaction: 100_000_000_00n,
    maxDeposit: 500_000_000_00n,
    dailyOutgoing: 500_000_000_00n,
  },
  USD: {
    maxPerTransaction: 10_000_00n,
    maxDeposit: 50_000_00n,
    dailyOutgoing: 50_000_00n,
  },
};

const WITHDRAWAL_FEE_BPS = 50;
const MINIMUM_FEE_MINOR: Record<"IDR" | "USD", bigint> = {
  IDR: 2_500_00n,
  USD: 1_00n,
};

const STATEMENT_DEFAULT_DAYS = 30;
const STATEMENT_MAX_DAYS = 366;
const STATEMENT_MAX_ROWS = 10_000;
const DAY_MS = 86_400_000;

interface StatementRow extends QueryResultRow {
  createdAt: Date;
  reference: string;
  type: string;
  status: string;
  fromWalletName: string | null;
  toWalletName: string | null;
  amount: string;
  feeAmount: string;
  currency: string;
  description: string | null;
}

function isHttpException(error: unknown): error is HttpException {
  return error instanceof HttpException;
}

function utcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseStatementDay(value: string, field: string): Date {
  const day = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(day.getTime()) ||
    day.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(
      `${field} must be a real calendar date (YYYY-MM-DD)`,
    );
  }

  return day;
}

const TRANSACTION_COLUMNS = `
  t.id,
  t.user_id AS "userId",
  t.type,
  t.status,
  t.amount::TEXT AS amount,
  t.fee_amount::TEXT AS "feeAmount",
  t.currency,
  t.reference,
  t.from_wallet_id AS "fromWalletId",
  fw.name AS "fromWalletName",
  t.to_wallet_id AS "toWalletId",
  tw.name AS "toWalletName",
  t.description,
  t.original_transaction_id AS "originalTransactionId",
  t.review_status AS "reviewStatus",
  t.review_note AS "reviewNote",
  t.created_at AS "createdAt"
`;

function newReference(prefix: "TRF" | "DEP" | "WDR" | "REV"): string {
  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 24).toUpperCase()}`;
}

interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    private readonly risk: RiskService,
    private readonly outbox: OutboxService,
    private readonly rules: TransactionRulesService,
  ) {}

  /**
   * Risk scoring is advisory and must never undo a posted journal. Failures
   * are logged and surfaced through the reconciliation report instead.
   */
  private async assessRisk(
    input: Parameters<RiskService["assessMovement"]>[1],
  ): Promise<void> {
    try {
      await this.db.transaction((client) =>
        this.risk.assessMovement(client, input),
      );
    } catch (error) {
      this.logger.error(
        `Risk assessment failed for transaction ${input.transactionId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
    }
  }

  private async lockWallets(
    client: PoolClient,
    walletIds: string[],
    userId: string,
  ): Promise<WalletRow[]> {
    const result = await client.query<WalletRow>(
      `
        SELECT
          id,
          name,
          currency,
          balance::TEXT AS balance,
          status
        FROM wallets
        WHERE id = ANY($1::uuid[])
          AND user_id = $2
        ORDER BY id
        FOR UPDATE
      `,
      [walletIds, userId],
    );

    return result.rows;
  }

  private async getTransaction(
    client: Queryable,
    transactionId: string,
    userId?: string,
  ): Promise<TransactionResponse> {
    const result = await client.query<TransactionRow>(
      `
        SELECT ${TRANSACTION_COLUMNS}
        FROM transactions t
        LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
        LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
        WHERE t.id = $1
          AND ($2::uuid IS NULL OR t.user_id = $2::uuid)
        LIMIT 1
      `,
      [transactionId, userId ?? null],
    );

    const transaction = result.rows[0];

    if (!transaction) {
      throw new NotFoundException("Transaction not found");
    }

    return transaction;
  }

  private assertSameRequest(
    existing: TransactionRow,
    type: "TRANSFER" | "DEPOSIT" | "WITHDRAWAL",
    walletIds: { from?: string; to?: string },
    amount: string,
  ): void {
    const sameAmount =
      normalizeAmountString(existing.amount) ===
      normalizeAmountString(amount);
    const sameWallets =
      (type === "TRANSFER" &&
        existing.fromWalletId === walletIds.from &&
        existing.toWalletId === walletIds.to) ||
      (type === "DEPOSIT" && existing.toWalletId === walletIds.to) ||
      (type === "WITHDRAWAL" && existing.fromWalletId === walletIds.from);

    if (existing.type !== type || !sameAmount || !sameWallets) {
      throw new ConflictException(
        "Idempotency key has already been used for another transaction",
      );
    }
  }

  private async findByIdempotencyKey(
    client: PoolClient,
    userId: string,
    idempotencyKey: string,
  ): Promise<TransactionRow | null> {
    const result = await client.query<TransactionRow>(
      `
        SELECT ${TRANSACTION_COLUMNS}
        FROM transactions t
        LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
        LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
        WHERE t.user_id = $1
          AND t.idempotency_key = $2
        LIMIT 1
      `,
      [userId, idempotencyKey],
    );

    return result.rows[0] ?? null;
  }

  private assertPerTransactionLimit(
    amountMinor: bigint,
    currency: "IDR" | "USD",
    deposit = false,
  ): void {
    const limit = deposit
      ? LIMITS[currency].maxDeposit
      : LIMITS[currency].maxPerTransaction;

    if (amountMinor > limit) {
      throw new BadRequestException(
        `Amount exceeds the ${deposit ? "deposit" : "transaction"} limit of ${formatMinorUnits(limit)} ${currency}`,
      );
    }
  }

  private async assertDailyOutgoingLimit(
    client: PoolClient,
    userId: string,
    currency: "IDR" | "USD",
    outgoingMinor: bigint,
  ): Promise<void> {
    const result = await client.query<{ total: string }>(
      `
        SELECT COALESCE(SUM(amount + fee_amount), 0)::TEXT AS total
        FROM transactions
        WHERE user_id = $1
          AND currency = $2
          AND status = 'COMPLETED'
          AND type IN ('TRANSFER', 'WITHDRAWAL')
          AND created_at >= date_trunc('day', NOW())
      `,
      [userId, currency],
    );

    const today = parseMinorUnits(result.rows[0]?.total ?? "0");

    if (today + outgoingMinor > LIMITS[currency].dailyOutgoing) {
      throw new BadRequestException(
        `Daily outgoing limit of ${formatMinorUnits(LIMITS[currency].dailyOutgoing)} ${currency} would be exceeded`,
      );
    }
  }

  private async recordFailedAttempt(
    userId: string,
    type: "TRANSFER" | "WITHDRAWAL",
    amount: string,
    walletId: string,
    error: unknown,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      const wallet = await this.db.query<{ currency: "IDR" | "USD" }>(
        `SELECT currency FROM wallets WHERE id = $1 AND user_id = $2`,
        [walletId, userId],
      );

      if (!wallet.rows[0]) return;

      let normalized: string;

      try {
        normalized = normalizeAmountString(amount);
      } catch {
        return;
      }

      const response = isHttpException(error)
        ? error.getResponse()
        : null;
      const code =
        typeof response === "object" &&
        response !== null &&
        "code" in response
          ? String((response as { code: unknown }).code)
          : `HTTP_${isHttpException(error) ? error.getStatus() : 500}`;
      const message =
        error instanceof Error
          ? error.message.slice(0, 300)
          : "Unknown error";

      await this.db.query(
        `
          INSERT INTO transaction_attempts (
            user_id, type, amount, currency, wallet_id,
            failure_code, failure_message, metadata
          )
          VALUES ($1, $2, $3::numeric, $4, $5, $6, $7, $8::jsonb)
        `,
        [
          userId,
          type,
          normalized,
          wallet.rows[0].currency,
          walletId,
          code.slice(0, 40),
          message,
          JSON.stringify(metadata),
        ],
      );
    } catch (recordingError) {
      this.logger.error(
        `Failed to record ${type} attempt: ${
          recordingError instanceof Error
            ? recordingError.message
            : "unknown error"
        }`,
      );
    }
  }

  async createTransfer(
    userId: string,
    dto: CreateTransferDto,
  ): Promise<TransactionResponse> {
    try {
      return await this.executeTransfer(userId, dto);
    } catch (error) {
      await this.recordFailedAttempt(
        userId,
        "TRANSFER",
        dto.amount,
        dto.fromWalletId,
        error,
        {
          toWalletId: dto.toWalletId,
          idempotencyKey: dto.idempotencyKey,
        },
      );
      throw error;
    }
  }

  private async executeTransfer(
    userId: string,
    dto: CreateTransferDto,
  ): Promise<TransactionResponse> {
    if (dto.fromWalletId === dto.toWalletId) {
      throw new BadRequestException(
        "Source and destination wallets must be different",
      );
    }

    const amount = normalizeAmountString(dto.amount);
    const amountMinor = parseMinorUnits(amount);

    if (amountMinor <= 0n) {
      throw new BadRequestException(
        "Transfer amount must be greater than zero",
      );
    }

    const outcome = await this.db.transaction(async (client) => {
      const existing = await this.findByIdempotencyKey(
        client,
        userId,
        dto.idempotencyKey,
      );

      if (existing) {
        this.assertSameRequest(
          existing,
          "TRANSFER",
          { from: dto.fromWalletId, to: dto.toWalletId },
          amount,
        );
        return { transaction: existing, notify: null };
      }

      const wallets = await this.lockWallets(
        client,
        [dto.fromWalletId, dto.toWalletId],
        userId,
      );

      if (wallets.length !== 2) {
        throw new NotFoundException(
          "Source or destination wallet not found",
        );
      }

      const source = wallets.find((w) => w.id === dto.fromWalletId);
      const destination = wallets.find((w) => w.id === dto.toWalletId);

      if (!source || !destination) {
        throw new NotFoundException("Wallet not found");
      }

      if (
        source.status !== "ACTIVE" ||
        destination.status !== "ACTIVE"
      ) {
        throw new BadRequestException("Both wallets must be ACTIVE");
      }

      if (source.currency !== destination.currency) {
        throw new BadRequestException("Wallet currencies must match");
      }

      this.assertPerTransactionLimit(amountMinor, source.currency);
      await this.assertDailyOutgoingLimit(
        client,
        userId,
        source.currency,
        amountMinor,
      );
      await this.rules.enforce(client, {
        userId,
        currency: source.currency,
        type: "TRANSFER",
        amountMinor,
      });

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO transactions (
            user_id,
            type,
            status,
            amount,
            fee_amount,
            currency,
            reference,
            idempotency_key,
            from_wallet_id,
            to_wallet_id,
            description
          )
          VALUES (
            $1, 'TRANSFER', 'COMPLETED', $2::numeric, 0, $3,
            $4, $5, $6, $7, $8
          )
          ON CONFLICT (user_id, idempotency_key) DO NOTHING
          RETURNING id
        `,
        [
          userId,
          amount,
          source.currency,
          newReference("TRF"),
          dto.idempotencyKey,
          dto.fromWalletId,
          dto.toWalletId,
          "Internal wallet transfer",
        ],
      );

      if (inserted.rows.length === 0) {
        const duplicate = await this.findByIdempotencyKey(
          client,
          userId,
          dto.idempotencyKey,
        );

        if (!duplicate) {
          throw new ConflictException(
            "Unable to process duplicate transfer request",
          );
        }

        this.assertSameRequest(
          duplicate,
          "TRANSFER",
          { from: dto.fromWalletId, to: dto.toWalletId },
          amount,
        );

        return { transaction: duplicate, notify: null };
      }

      const transactionId = inserted.rows[0].id;

      const debit = await client.query(
        `
          UPDATE wallets
          SET balance = balance - $1::numeric, updated_at = NOW()
          WHERE id = $2
            AND user_id = $3
            AND status = 'ACTIVE'
            AND balance >= $1::numeric
        `,
        [amount, dto.fromWalletId, userId],
      );

      if (debit.rowCount !== 1) {
        throw new BadRequestException("Insufficient wallet balance");
      }

      const credit = await client.query(
        `
          UPDATE wallets
          SET balance = balance + $1::numeric, updated_at = NOW()
          WHERE id = $2 AND user_id = $3 AND status = 'ACTIVE'
        `,
        [amount, dto.toWalletId, userId],
      );

      if (credit.rowCount !== 1) {
        throw new BadRequestException(
          "Unable to credit destination wallet",
        );
      }

      await this.ledger.postWalletTransfer(client, {
        transactionId,
        fromWalletId: dto.fromWalletId,
        toWalletId: dto.toWalletId,
        amount,
        currency: source.currency,
        description: `Transfer ${source.name} to ${destination.name}`,
      });

      const transaction = await this.getTransaction(
        client,
        transactionId,
        userId,
      );

      await this.outbox.enqueue(client, {
        eventType: EVENT_TYPES.TRANSFER_COMPLETED,
        aggregateType: "TRANSACTION",
        aggregateId: transactionId,
        payload: {
          transactionId,
          reference: transaction.reference,
          type: "TRANSFER",
          status: "COMPLETED",
          amount,
          feeAmount: "0",
          currency: source.currency,
          userId,
          fromWalletId: dto.fromWalletId,
          toWalletId: dto.toWalletId,
          occurredAt: new Date().toISOString(),
        },
      });

      return {
        transaction,
        notify: {
          title: "Transfer completed",
          body: `${source.name} to ${destination.name} · ${amount} ${source.currency}`,
        },
      };
    });

    if (outcome.notify) {
      await this.assessRisk({
        transactionId: outcome.transaction.id,
        userId,
        type: "TRANSFER",
        amount,
        currency: outcome.transaction.currency,
        fromWalletId: dto.fromWalletId,
        toWalletId: dto.toWalletId,
      });
      await this.notifications.notify(
        userId,
        "TRANSFER",
        outcome.notify.title,
        outcome.notify.body,
      );
    }

    return outcome.transaction;
  }

  async createDeposit(
    userId: string,
    dto: CreateFundingDto,
  ): Promise<TransactionResponse> {
    const amount = normalizeAmountString(dto.amount);
    const amountMinor = parseMinorUnits(amount);

    if (amountMinor <= 0n) {
      throw new BadRequestException(
        "Deposit amount must be greater than zero",
      );
    }

    const outcome = await this.db.transaction(async (client) => {
      const existing = await this.findByIdempotencyKey(
        client,
        userId,
        dto.idempotencyKey,
      );

      if (existing) {
        this.assertSameRequest(
          existing,
          "DEPOSIT",
          { to: dto.walletId },
          amount,
        );
        return { transaction: existing, notify: null };
      }

      const wallets = await this.lockWallets(
        client,
        [dto.walletId],
        userId,
      );
      const wallet = wallets[0];

      if (!wallet) {
        throw new NotFoundException("Wallet not found");
      }

      if (wallet.status !== "ACTIVE") {
        throw new BadRequestException("Wallet must be ACTIVE");
      }

      this.assertPerTransactionLimit(amountMinor, wallet.currency, true);
      await this.rules.enforce(client, {
        userId,
        currency: wallet.currency,
        type: "DEPOSIT",
        amountMinor,
      });

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO transactions (
            user_id, type, status, amount, fee_amount, currency,
            reference, idempotency_key, to_wallet_id, description
          )
          VALUES (
            $1, 'DEPOSIT', 'COMPLETED', $2::numeric, 0, $3,
            $4, $5, $6, $7
          )
          ON CONFLICT (user_id, idempotency_key) DO NOTHING
          RETURNING id
        `,
        [
          userId,
          amount,
          wallet.currency,
          newReference("DEP"),
          dto.idempotencyKey,
          dto.walletId,
          "Simulated deposit",
        ],
      );

      if (inserted.rows.length === 0) {
        const duplicate = await this.findByIdempotencyKey(
          client,
          userId,
          dto.idempotencyKey,
        );

        if (!duplicate) {
          throw new ConflictException(
            "Unable to process duplicate deposit request",
          );
        }

        this.assertSameRequest(
          duplicate,
          "DEPOSIT",
          { to: dto.walletId },
          amount,
        );

        return { transaction: duplicate, notify: null };
      }

      const transactionId = inserted.rows[0].id;

      await client.query(
        `
          UPDATE wallets
          SET balance = balance + $1::numeric, updated_at = NOW()
          WHERE id = $2 AND user_id = $3 AND status = 'ACTIVE'
        `,
        [amount, dto.walletId, userId],
      );

      const walletAccount = await this.ledger.walletAccountId(
        client,
        dto.walletId,
      );
      const cashAccount = await this.ledger.systemAccountId(
        client,
        "CASH",
        wallet.currency,
      );

      await this.ledger.postJournal(client, {
        referenceType: "DEPOSIT",
        referenceId: transactionId,
        transactionId,
        description: `Deposit into ${wallet.name}`,
        currency: wallet.currency,
        entries: [
          {
            accountId: walletAccount,
            direction: "DEBIT",
            amount,
          },
          {
            accountId: cashAccount,
            direction: "CREDIT",
            amount,
          },
        ],
      });

      const transaction = await this.getTransaction(
        client,
        transactionId,
        userId,
      );

      await this.outbox.enqueue(client, {
        eventType: EVENT_TYPES.DEPOSIT_COMPLETED,
        aggregateType: "TRANSACTION",
        aggregateId: transactionId,
        payload: {
          transactionId,
          reference: transaction.reference,
          type: "DEPOSIT",
          status: "COMPLETED",
          amount,
          feeAmount: "0",
          currency: wallet.currency,
          userId,
          toWalletId: dto.walletId,
          occurredAt: new Date().toISOString(),
        },
      });

      return {
        transaction,
        notify: {
          title: "Deposit received",
          body: `${amount} ${wallet.currency} was added to ${wallet.name}`,
        },
      };
    });

    if (outcome.notify) {
      await this.notifications.notify(
        userId,
        "DEPOSIT",
        outcome.notify.title,
        outcome.notify.body,
      );
    }

    return outcome.transaction;
  }

  async createWithdrawal(
    userId: string,
    dto: CreateFundingDto,
  ): Promise<TransactionResponse> {
    try {
      return await this.executeWithdrawal(userId, dto);
    } catch (error) {
      await this.recordFailedAttempt(
        userId,
        "WITHDRAWAL",
        dto.amount,
        dto.walletId,
        error,
        { idempotencyKey: dto.idempotencyKey },
      );
      throw error;
    }
  }

  private async executeWithdrawal(
    userId: string,
    dto: CreateFundingDto,
  ): Promise<TransactionResponse> {
    const amount = normalizeAmountString(dto.amount);
    const amountMinor = parseMinorUnits(amount);

    if (amountMinor <= 0n) {
      throw new BadRequestException(
        "Withdrawal amount must be greater than zero",
      );
    }

    const outcome = await this.db.transaction(async (client) => {
      const existing = await this.findByIdempotencyKey(
        client,
        userId,
        dto.idempotencyKey,
      );

      if (existing) {
        this.assertSameRequest(
          existing,
          "WITHDRAWAL",
          { from: dto.walletId },
          amount,
        );
        return { transaction: existing, notify: null };
      }

      const wallets = await this.lockWallets(
        client,
        [dto.walletId],
        userId,
      );
      const wallet = wallets[0];

      if (!wallet) {
        throw new NotFoundException("Wallet not found");
      }

      if (wallet.status !== "ACTIVE") {
        throw new BadRequestException("Wallet must be ACTIVE");
      }

      this.assertPerTransactionLimit(amountMinor, wallet.currency);

      const feeMinor = calculateFeeMinor(
        amountMinor,
        WITHDRAWAL_FEE_BPS,
        MINIMUM_FEE_MINOR[wallet.currency],
      );
      const fee = formatMinorUnits(feeMinor);
      const totalMinor = amountMinor + feeMinor;
      const total = formatMinorUnits(totalMinor);

      await this.assertDailyOutgoingLimit(
        client,
        userId,
        wallet.currency,
        totalMinor,
      );
      await this.rules.enforce(client, {
        userId,
        currency: wallet.currency,
        type: "WITHDRAWAL",
        amountMinor,
        feeMinor,
      });

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO transactions (
            user_id, type, status, amount, fee_amount, currency,
            reference, idempotency_key, from_wallet_id, description
          )
          VALUES (
            $1, 'WITHDRAWAL', 'COMPLETED', $2::numeric, $3::numeric, $4,
            $5, $6, $7, $8
          )
          ON CONFLICT (user_id, idempotency_key) DO NOTHING
          RETURNING id
        `,
        [
          userId,
          amount,
          fee,
          wallet.currency,
          newReference("WDR"),
          dto.idempotencyKey,
          dto.walletId,
          "Simulated withdrawal",
        ],
      );

      if (inserted.rows.length === 0) {
        const duplicate = await this.findByIdempotencyKey(
          client,
          userId,
          dto.idempotencyKey,
        );

        if (!duplicate) {
          throw new ConflictException(
            "Unable to process duplicate withdrawal request",
          );
        }

        this.assertSameRequest(
          duplicate,
          "WITHDRAWAL",
          { from: dto.walletId },
          amount,
        );

        return { transaction: duplicate, notify: null };
      }

      const transactionId = inserted.rows[0].id;

      const debit = await client.query(
        `
          UPDATE wallets
          SET balance = balance - $1::numeric, updated_at = NOW()
          WHERE id = $2
            AND user_id = $3
            AND status = 'ACTIVE'
            AND balance >= $1::numeric
        `,
        [total, dto.walletId, userId],
      );

      if (debit.rowCount !== 1) {
        throw new BadRequestException(
          "Insufficient wallet balance including withdrawal fee",
        );
      }

      const walletAccount = await this.ledger.walletAccountId(
        client,
        dto.walletId,
      );
      const cashAccount = await this.ledger.systemAccountId(
        client,
        "CASH",
        wallet.currency,
      );
      const feeAccount = await this.ledger.systemAccountId(
        client,
        "FEE",
        wallet.currency,
      );

      await this.ledger.postJournal(client, {
        referenceType: "WITHDRAWAL",
        referenceId: transactionId,
        transactionId,
        description: `Withdrawal from ${wallet.name}`,
        currency: wallet.currency,
        entries: [
          {
            accountId: walletAccount,
            direction: "CREDIT",
            amount: total,
          },
          {
            accountId: cashAccount,
            direction: "DEBIT",
            amount,
          },
          {
            accountId: feeAccount,
            direction: "DEBIT",
            amount: fee,
          },
        ],
      });

      const transaction = await this.getTransaction(
        client,
        transactionId,
        userId,
      );

      await this.outbox.enqueue(client, {
        eventType: EVENT_TYPES.WITHDRAWAL_COMPLETED,
        aggregateType: "TRANSACTION",
        aggregateId: transactionId,
        payload: {
          transactionId,
          reference: transaction.reference,
          type: "WITHDRAWAL",
          status: "COMPLETED",
          amount,
          feeAmount: fee,
          currency: wallet.currency,
          userId,
          fromWalletId: dto.walletId,
          occurredAt: new Date().toISOString(),
        },
      });

      return {
        transaction,
        notify: {
          title: "Withdrawal processed",
          body: `${amount} ${wallet.currency} withdrawn from ${wallet.name} (fee ${fee})`,
        },
      };
    });

    if (outcome.notify) {
      await this.assessRisk({
        transactionId: outcome.transaction.id,
        userId,
        type: "WITHDRAWAL",
        amount: outcome.transaction.amount,
        currency: outcome.transaction.currency,
        fromWalletId: dto.walletId,
        toWalletId: null,
      });
      await this.notifications.notify(
        userId,
        "WITHDRAWAL",
        outcome.notify.title,
        outcome.notify.body,
      );
    }

    return outcome.transaction;
  }

  async reverse(
    adminUserId: string,
    transactionId: string,
  ): Promise<TransactionResponse> {
    const outcome = await this.db.transaction(async (client) => {
      const originalResult = await client.query<TransactionRow>(
        `
          SELECT ${TRANSACTION_COLUMNS}
          FROM transactions t
          LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
          LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
          WHERE t.id = $1
          FOR UPDATE OF t
        `,
        [transactionId],
      );

      const original = originalResult.rows[0];

      if (!original) {
        throw new NotFoundException("Transaction not found");
      }

      if (original.type === "REVERSAL") {
        throw new BadRequestException(
          "A reversal transaction cannot be reversed",
        );
      }

      if (original.status !== "COMPLETED") {
        throw new BadRequestException(
          "Only COMPLETED transactions can be reversed",
        );
      }

      const walletIds = [
        original.fromWalletId,
        original.toWalletId,
      ].filter((id): id is string => Boolean(id));

      const locked = await client.query<WalletRow>(
        `
          SELECT id, name, currency, balance::TEXT AS balance, status
          FROM wallets
          WHERE id = ANY($1::uuid[])
          ORDER BY id
          FOR UPDATE
        `,
        [walletIds],
      );

      const wallets = new Map(locked.rows.map((w) => [w.id, w]));
      const amountMinor = parseMinorUnits(original.amount);
      const feeMinor = parseMinorUnits(original.feeAmount);
      const total = formatMinorUnits(amountMinor + feeMinor);

      if (original.type === "TRANSFER") {
        if (!original.fromWalletId || !original.toWalletId) {
          throw new BadRequestException(
            "Transfer is missing wallet information",
          );
        }

        const reversalDebit = await client.query(
          `
            UPDATE wallets
            SET balance = balance - $1::numeric, updated_at = NOW()
            WHERE id = $2 AND balance >= $1::numeric
          `,
          [original.amount, original.toWalletId],
        );

        if (reversalDebit.rowCount !== 1) {
          throw new BadRequestException(
            "Destination wallet has insufficient balance for reversal",
          );
        }

        await client.query(
          `
            UPDATE wallets
            SET balance = balance + $1::numeric, updated_at = NOW()
            WHERE id = $2
          `,
          [original.amount, original.fromWalletId],
        );
      } else if (original.type === "DEPOSIT") {
        if (!original.toWalletId) {
          throw new BadRequestException(
            "Deposit is missing wallet information",
          );
        }

        const reversalDebit = await client.query(
          `
            UPDATE wallets
            SET balance = balance - $1::numeric, updated_at = NOW()
            WHERE id = $2 AND balance >= $1::numeric
          `,
          [original.amount, original.toWalletId],
        );

        if (reversalDebit.rowCount !== 1) {
          throw new BadRequestException(
            "Wallet has insufficient balance for reversal",
          );
        }
      } else if (original.type === "WITHDRAWAL") {
        if (!original.fromWalletId) {
          throw new BadRequestException(
            "Withdrawal is missing wallet information",
          );
        }

        await client.query(
          `
            UPDATE wallets
            SET balance = balance + $1::numeric, updated_at = NOW()
            WHERE id = $2
          `,
          [total, original.fromWalletId],
        );
      }

      const inserted = await client.query<{ id: string }>(
        `
          INSERT INTO transactions (
            user_id, type, status, amount, fee_amount, currency,
            reference, idempotency_key, from_wallet_id, to_wallet_id,
            description, original_transaction_id
          )
          VALUES (
            $1, 'REVERSAL', 'COMPLETED', $2::numeric, $3::numeric, $4,
            $5, $6, $7, $8, $9, $10
          )
          RETURNING id
        `,
        [
          original.userId,
          original.amount,
          original.feeAmount,
          original.currency,
          newReference("REV"),
          randomUUID(),
          original.fromWalletId,
          original.toWalletId,
          `Reversal of ${original.reference}`,
          original.id,
        ],
      );

      const reversalId = inserted.rows[0].id;

      await this.ledger.reverseTransaction(client, {
        originalTransactionId: original.id,
        reversalTransactionId: reversalId,
        currency: original.currency,
        description: `Reversal of ${original.reference}`,
      });

      await client.query(
        `UPDATE transactions SET status = 'REVERSED' WHERE id = $1`,
        [original.id],
      );

      const transaction = await this.getTransaction(
        client,
        reversalId,
      );

      await this.outbox.enqueue(client, {
        eventType: EVENT_TYPES.REVERSAL_COMPLETED,
        aggregateType: "TRANSACTION",
        aggregateId: reversalId,
        payload: {
          transactionId: reversalId,
          reference: transaction.reference,
          originalTransactionId: original.id,
          originalReference: original.reference,
          originalType: original.type,
          status: "COMPLETED",
          amount: original.amount,
          feeAmount: original.feeAmount,
          currency: original.currency,
          userId: original.userId,
          occurredAt: new Date().toISOString(),
        },
      });

      const walletLabel =
        wallets.get(original.fromWalletId ?? "")?.name ??
        wallets.get(original.toWalletId ?? "")?.name ??
        "wallet";

      return {
        transaction,
        userId: original.userId,
        originalReference: original.reference,
        walletLabel,
      };
    });

    await this.notifications.notify(
      outcome.userId,
      "SECURITY",
      "Transaction reversed",
      `${outcome.originalReference} was reversed by an administrator.`,
    );

    return outcome.transaction;
  }

  async findAll(userId: string, query: TransactionQueryDto) {
    return this.queryTransactions(query, userId);
  }

  async findAllForAdmin(query: AdminTransactionQueryDto) {
    return this.queryTransactions(query, undefined, true);
  }

  private async queryTransactions(
    query: TransactionQueryDto & {
      userId?: string;
      reviewStatus?: string;
    },
    userId?: string,
    includeUser = false,
  ) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const offset = (page - 1) * pageSize;
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (userId) {
      params.push(userId);
      filters.push(`t.user_id = $${params.length}`);
    }

    if (query.userId) {
      params.push(query.userId);
      filters.push(`t.user_id = $${params.length}`);
    }

    if (query.type) {
      params.push(query.type);
      filters.push(`t.type = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`t.status = $${params.length}`);
    }

    if (query.reviewStatus) {
      params.push(query.reviewStatus);
      filters.push(`t.review_status = $${params.length}`);
    }

    if (query.walletId) {
      params.push(query.walletId);
      filters.push(
        `(t.from_wallet_id = $${params.length} OR t.to_wallet_id = $${params.length})`,
      );
    }

    if (query.direction) {
      if (query.direction === "IN") {
        filters.push(
          query.walletId
            ? `t.to_wallet_id = $${params.length}`
            : `t.type = 'DEPOSIT'`,
        );
      } else {
        filters.push(
          query.walletId
            ? `t.from_wallet_id = $${params.length}`
            : `t.type = 'WITHDRAWAL'`,
        );
      }
    }

    if (query.dateFrom) {
      params.push(query.dateFrom);
      filters.push(`t.created_at >= $${params.length}::date`);
    }

    if (query.dateTo) {
      params.push(query.dateTo);
      filters.push(
        `t.created_at < ($${params.length}::date + INTERVAL '1 day')`,
      );
    }

    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(t.reference ILIKE $${params.length} OR t.description ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];

    params.push(pageSize);
    const limitIndex = params.length;
    params.push(offset);
    const offsetIndex = params.length;

    const userColumns = includeUser
      ? `, u.email AS "userEmail"`
      : "";
    const userJoin = includeUser
      ? "INNER JOIN users u ON u.id = t.user_id"
      : "";

    const [rows, count] = await Promise.all([
      this.db.query<TransactionRow>(
        `
          SELECT ${TRANSACTION_COLUMNS}${userColumns}
          FROM transactions t
          LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
          LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
          ${userJoin}
          ${where}
          ORDER BY t.created_at DESC, t.id DESC
          LIMIT $${limitIndex} OFFSET $${offsetIndex}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `
          SELECT COUNT(*)::TEXT AS total
          FROM transactions t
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

  async statement(
    userId: string,
    query: StatementQueryDto,
  ): Promise<{ fileName: string; csv: string }> {
    const today = utcDay(new Date());
    const dateTo = query.dateTo
      ? parseStatementDay(query.dateTo, "dateTo")
      : today;
    const dateFrom = query.dateFrom
      ? parseStatementDay(query.dateFrom, "dateFrom")
      : new Date(dateTo.getTime() - (STATEMENT_DEFAULT_DAYS - 1) * DAY_MS);

    if (dateFrom > dateTo) {
      throw new BadRequestException("dateFrom must not be after dateTo");
    }

    const spanDays =
      Math.round((dateTo.getTime() - dateFrom.getTime()) / DAY_MS) + 1;

    if (spanDays > STATEMENT_MAX_DAYS) {
      throw new BadRequestException(
        `Statement range cannot exceed ${STATEMENT_MAX_DAYS} days`,
      );
    }

    const result = await this.db.query<StatementRow>(
      `
        SELECT
          t.created_at AS "createdAt",
          t.reference,
          t.type,
          t.status,
          fw.name AS "fromWalletName",
          tw.name AS "toWalletName",
          t.amount::TEXT AS amount,
          t.fee_amount::TEXT AS "feeAmount",
          t.currency,
          t.description
        FROM transactions t
        LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
        LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
        WHERE t.user_id = $1
          AND t.created_at >= $2::date
          AND t.created_at < ($3::date + INTERVAL '1 day')
        ORDER BY t.created_at ASC, t.id ASC
        LIMIT $4
      `,
      [
        userId,
        isoDay(dateFrom),
        isoDay(dateTo),
        STATEMENT_MAX_ROWS + 1,
      ],
    );

    if (result.rows.length > STATEMENT_MAX_ROWS) {
      throw new BadRequestException(
        `Statement range contains more than ${STATEMENT_MAX_ROWS} transactions; narrow the date range`,
      );
    }

    const csv = toCsv(
      [
        "Date",
        "Reference",
        "Type",
        "Status",
        "From wallet",
        "To wallet",
        "Amount",
        "Fee",
        "Currency",
        "Description",
      ],
      result.rows.map((row) => [
        row.createdAt.toISOString(),
        row.reference,
        row.type,
        row.status,
        row.fromWalletName,
        row.toWalletName,
        row.amount,
        row.feeAmount,
        row.currency,
        row.description,
      ]),
    );

    return {
      fileName: `sentinelpay-statement_${isoDay(dateFrom)}_${isoDay(dateTo)}.csv`,
      csv,
    };
  }

  async findOne(
    userId: string,
    transactionId: string,
  ): Promise<TransactionResponse> {
    return this.getTransaction(this.db, transactionId, userId);
  }

  async findOneForAdmin(transactionId: string) {
    const result = await this.db.query<TransactionRow>(
      `
        SELECT ${TRANSACTION_COLUMNS}, u.email AS "userEmail"
        FROM transactions t
        LEFT JOIN wallets fw ON fw.id = t.from_wallet_id
        LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
        INNER JOIN users u ON u.id = t.user_id
        WHERE t.id = $1
        LIMIT 1
      `,
      [transactionId],
    );

    const transaction = result.rows[0];

    if (!transaction) {
      throw new NotFoundException("Transaction not found");
    }

    return transaction;
  }

  async review(
    reviewerId: string,
    transactionId: string,
    reviewStatus: "CLEARED" | "FLAGGED",
    note: string | null,
  ): Promise<TransactionResponse> {
    const result = await this.db.query<TransactionRow>(
      `
        UPDATE transactions
        SET
          review_status = $1,
          review_note = $2,
          reviewed_by = $3,
          reviewed_at = NOW()
        WHERE id = $4
        RETURNING id
      `,
      [reviewStatus, note, reviewerId, transactionId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException("Transaction not found");
    }

    return this.findOneForAdmin(transactionId);
  }

  async reconciliation() {
    const result = await this.db.query<{
      journals: string;
      unbalancedJournals: string;
      walletMismatches: string;
      totalDebits: string;
      totalCredits: string;
    }>(`
      SELECT
        (SELECT COUNT(*)::TEXT FROM ledger_journals) AS journals,
        (
          SELECT COUNT(*)::TEXT
          FROM (
            SELECT j.id
            FROM ledger_journals j
            INNER JOIN ledger_entries e ON e.journal_id = j.id
            GROUP BY j.id
            HAVING
              SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE 0 END)
              <> SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount ELSE 0 END)
          ) unbalanced
        ) AS "unbalancedJournals",
        (
          SELECT COUNT(*)::TEXT
          FROM wallets w
          INNER JOIN ledger_accounts la ON la.wallet_id = w.id
          LEFT JOIN ledger_entries e ON e.account_id = la.id
          GROUP BY w.id, w.balance
          HAVING
            w.balance <> COALESCE(
              SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END),
              0
            )
        ) AS "walletMismatches",
        (
          SELECT COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount END), 0)::TEXT
          FROM ledger_entries
        ) AS "totalDebits",
        (
          SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount END), 0)::TEXT
          FROM ledger_entries
        ) AS "totalCredits"
    `);

    const row = result.rows[0];

    return {
      journals: Number(row.journals),
      unbalancedJournals: Number(row.unbalancedJournals),
      walletMismatches: Number(row.walletMismatches),
      totalDebits: row.totalDebits,
      totalCredits: row.totalCredits,
      balanced: Number(row.unbalancedJournals) === 0,
    };
  }
}

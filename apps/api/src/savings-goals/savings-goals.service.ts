import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import {
  normalizeAmountString,
  parseMinorUnits,
} from "../common/money/money.js";
import { TransactionsService } from "../transactions/transactions.service.js";
import type { CreateSavingsGoalDto } from "./dto/create-savings-goal.dto.js";
import type {
  ContributeToGoalDto,
  WithdrawFromGoalDto,
} from "./dto/move-goal-funds.dto.js";
import type { UpdateSavingsGoalDto } from "./dto/update-savings-goal.dto.js";

export interface SavingsGoalResponse {
  id: string;
  walletId: string;
  name: string;
  targetAmount: string;
  currency: "IDR" | "USD";
  targetDate: string | null;
  balance: string;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: Date;
  updatedAt: Date;
}

interface SavingsGoalRow extends QueryResultRow, SavingsGoalResponse {}

const GOAL_COLUMNS = `
  g.id,
  g.wallet_id AS "walletId",
  g.name,
  g.target_amount::TEXT AS "targetAmount",
  g.currency,
  g.target_date::TEXT AS "targetDate",
  w.balance::TEXT AS balance,
  g.status,
  g.created_at AS "createdAt",
  g.updated_at AS "updatedAt"
`;

const ACTIVE_GOAL_LIMIT = 25;

function assertValidTargetDate(value: string | null | undefined) {
  if (!value) {
    return;
  }

  const today = new Date().toISOString().slice(0, 10);

  if (value < today) {
    throw new BadRequestException("Target date cannot be in the past");
  }
}

@Injectable()
export class SavingsGoalsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly transactions: TransactionsService,
  ) {}

  private async findRow(
    userId: string,
    goalId: string,
  ): Promise<SavingsGoalResponse> {
    const result = await this.db.query<SavingsGoalRow>(
      `
        SELECT ${GOAL_COLUMNS}
        FROM savings_goals g
        JOIN wallets w ON w.id = g.wallet_id
        WHERE g.id = $1 AND g.user_id = $2
      `,
      [goalId, userId],
    );

    const goal = result.rows[0];

    if (!goal) {
      throw new NotFoundException("Savings goal not found");
    }

    return goal;
  }

  async create(
    userId: string,
    dto: CreateSavingsGoalDto,
  ): Promise<SavingsGoalResponse> {
    const name = dto.name.trim();
    const targetAmount = normalizeAmountString(dto.targetAmount);

    if (parseMinorUnits(targetAmount) <= 0n) {
      throw new BadRequestException(
        "Target amount must be greater than zero",
      );
    }

    assertValidTargetDate(dto.targetDate);

    return this.db.transaction(async (client) => {
      const active = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM savings_goals
          WHERE user_id = $1 AND status = 'ACTIVE'
        `,
        [userId],
      );

      if (Number(active.rows[0].count) >= ACTIVE_GOAL_LIMIT) {
        throw new BadRequestException(
          `You can keep up to ${ACTIVE_GOAL_LIMIT} active savings goals`,
        );
      }

      const wallet = await client.query<{ id: string }>(
        `
          INSERT INTO wallets (user_id, name, currency)
          VALUES ($1, $2, $3)
          RETURNING id
        `,
        [userId, name, dto.currency],
      );

      const walletId = wallet.rows[0].id;

      await client.query(
        `
          INSERT INTO ledger_accounts (code, account_type, wallet_id, currency)
          VALUES ($1, 'WALLET', $2, $3)
          ON CONFLICT (wallet_id) DO NOTHING
        `,
        [`WALLET:${walletId}`, walletId, dto.currency],
      );

      const goal = await client.query<{ id: string }>(
        `
          INSERT INTO savings_goals (
            user_id, wallet_id, name, target_amount, currency, target_date
          )
          VALUES ($1, $2, $3, $4::numeric, $5, $6::date)
          RETURNING id
        `,
        [
          userId,
          walletId,
          name,
          targetAmount,
          dto.currency,
          dto.targetDate ?? null,
        ],
      );

      const created = await client.query<SavingsGoalRow>(
        `
          SELECT ${GOAL_COLUMNS}
          FROM savings_goals g
          JOIN wallets w ON w.id = g.wallet_id
          WHERE g.id = $1
        `,
        [goal.rows[0].id],
      );

      return created.rows[0];
    });
  }

  async findAll(userId: string): Promise<SavingsGoalResponse[]> {
    const result = await this.db.query<SavingsGoalRow>(
      `
        SELECT ${GOAL_COLUMNS}
        FROM savings_goals g
        JOIN wallets w ON w.id = g.wallet_id
        WHERE g.user_id = $1 AND g.status = 'ACTIVE'
        ORDER BY g.created_at DESC
      `,
      [userId],
    );

    return result.rows;
  }

  findOne(userId: string, goalId: string): Promise<SavingsGoalResponse> {
    return this.findRow(userId, goalId);
  }

  async update(
    userId: string,
    goalId: string,
    dto: UpdateSavingsGoalDto,
  ): Promise<SavingsGoalResponse> {
    if (
      dto.name === undefined &&
      dto.targetAmount === undefined &&
      dto.targetDate === undefined
    ) {
      throw new BadRequestException("No changes supplied");
    }

    const targetAmount =
      dto.targetAmount === undefined
        ? undefined
        : normalizeAmountString(dto.targetAmount);

    if (targetAmount !== undefined && parseMinorUnits(targetAmount) <= 0n) {
      throw new BadRequestException(
        "Target amount must be greater than zero",
      );
    }

    if (dto.targetDate !== undefined) {
      assertValidTargetDate(dto.targetDate);
    }

    return this.db.transaction(async (client) => {
      const current = await client.query<{
        walletId: string;
      }>(
        `
          SELECT g.wallet_id AS "walletId"
          FROM savings_goals g
          WHERE g.id = $1 AND g.user_id = $2 AND g.status = 'ACTIVE'
          FOR UPDATE
        `,
        [goalId, userId],
      );

      if (current.rows.length === 0) {
        throw new NotFoundException("Savings goal not found");
      }

      const sets: string[] = [];
      const values: unknown[] = [];
      const name = dto.name?.trim();

      if (name !== undefined) {
        values.push(name);
        sets.push(`name = $${values.length}`);
      }

      if (targetAmount !== undefined) {
        values.push(targetAmount);
        sets.push(`target_amount = $${values.length}::numeric`);
      }

      if (dto.targetDate !== undefined) {
        values.push(dto.targetDate);
        sets.push(`target_date = $${values.length}::date`);
      }

      values.push(goalId);
      await client.query(
        `
          UPDATE savings_goals
          SET ${sets.join(", ")}, updated_at = NOW()
          WHERE id = $${values.length}
        `,
        values,
      );

      if (name !== undefined) {
        await client.query(
          `
            UPDATE wallets
            SET name = $1, updated_at = NOW()
            WHERE id = $2
          `,
          [name, current.rows[0].walletId],
        );
      }

      const updated = await client.query<SavingsGoalRow>(
        `
          SELECT ${GOAL_COLUMNS}
          FROM savings_goals g
          JOIN wallets w ON w.id = g.wallet_id
          WHERE g.id = $1
        `,
        [goalId],
      );

      return updated.rows[0];
    });
  }

  async archive(userId: string, goalId: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const locked = await client.query<{
        walletId: string;
        balance: string;
      }>(
        `
          SELECT g.wallet_id AS "walletId", w.balance::TEXT AS balance
          FROM savings_goals g
          JOIN wallets w ON w.id = g.wallet_id
          WHERE g.id = $1 AND g.user_id = $2 AND g.status = 'ACTIVE'
          FOR UPDATE OF g, w
        `,
        [goalId, userId],
      );

      const goal = locked.rows[0];

      if (!goal) {
        throw new NotFoundException("Savings goal not found");
      }

      if (parseMinorUnits(goal.balance) > 0n) {
        throw new ConflictException(
          "Withdraw the remaining balance before closing this goal",
        );
      }

      await client.query(
        `
          UPDATE savings_goals
          SET status = 'ARCHIVED', updated_at = NOW()
          WHERE id = $1
        `,
        [goalId],
      );

      await client.query(
        `
          UPDATE wallets
          SET status = 'CLOSED', updated_at = NOW()
          WHERE id = $1 AND status <> 'CLOSED'
        `,
        [goal.walletId],
      );
    });
  }

  async contribute(
    userId: string,
    goalId: string,
    dto: ContributeToGoalDto,
  ) {
    const goal = await this.findRow(userId, goalId);

    if (goal.status !== "ACTIVE") {
      throw new BadRequestException("This savings goal is closed");
    }

    return this.transactions.createTransfer(userId, {
      fromWalletId: dto.fromWalletId,
      toWalletId: goal.walletId,
      amount: dto.amount,
      idempotencyKey: dto.idempotencyKey,
    });
  }

  async withdraw(
    userId: string,
    goalId: string,
    dto: WithdrawFromGoalDto,
  ) {
    const goal = await this.findRow(userId, goalId);

    if (goal.status !== "ACTIVE") {
      throw new BadRequestException("This savings goal is closed");
    }

    return this.transactions.createTransfer(userId, {
      fromWalletId: goal.walletId,
      toWalletId: dto.toWalletId,
      amount: dto.amount,
      idempotencyKey: dto.idempotencyKey,
    });
  }
}

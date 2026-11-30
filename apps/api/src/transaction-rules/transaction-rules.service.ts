import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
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
  CreateTransactionRuleDto,
  TransactionRuleQueryDto,
  UpdateTransactionRuleDto,
} from "./dto/transaction-rules.dto.js";

export type RuleScope = "GLOBAL" | "CURRENCY" | "TYPE";
export type RuleTransactionType = "TRANSFER" | "DEPOSIT" | "WITHDRAWAL";
export type RuleCurrency = "IDR" | "USD";

export interface TransactionRuleRow extends QueryResultRow {
  id: string;
  name: string;
  description: string | null;
  scope: RuleScope;
  currency: RuleCurrency | null;
  transactionType: RuleTransactionType | null;
  minAmount: string | null;
  maxAmount: string | null;
  dailyLimit: string | null;
  monthlyLimit: string | null;
  perUserDailyLimit: string | null;
  active: boolean;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  priority: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RuleEnforcementInput {
  userId: string;
  currency: RuleCurrency;
  type: RuleTransactionType;
  amountMinor: bigint;
  feeMinor?: bigint;
}

interface RuleSnapshot {
  name: string;
  scope: RuleScope;
  currency: string | null;
  transactionType: string | null;
  minAmount: string | null;
  maxAmount: string | null;
  dailyLimit: string | null;
  monthlyLimit: string | null;
  perUserDailyLimit: string | null;
  active: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  priority: number;
  description: string | null;
}

const RULE_COLUMNS = `
  id,
  name,
  description,
  scope,
  currency,
  transaction_type AS "transactionType",
  min_amount::TEXT AS "minAmount",
  max_amount::TEXT AS "maxAmount",
  daily_limit::TEXT AS "dailyLimit",
  monthly_limit::TEXT AS "monthlyLimit",
  per_user_daily_limit::TEXT AS "perUserDailyLimit",
  active,
  effective_from AS "effectiveFrom",
  effective_to AS "effectiveTo",
  priority,
  created_by AS "createdBy",
  updated_by AS "updatedBy",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

function clampPage(value: number | undefined): number {
  return Math.max(1, Math.floor(value ?? 1) || 1);
}

function clampPageSize(value: number | undefined): number {
  return Math.min(100, Math.max(1, Math.floor(value ?? 25) || 25));
}

function snapshot(rule: TransactionRuleRow): RuleSnapshot {
  return {
    name: rule.name,
    description: rule.description,
    scope: rule.scope,
    currency: rule.currency,
    transactionType: rule.transactionType,
    minAmount: rule.minAmount,
    maxAmount: rule.maxAmount,
    dailyLimit: rule.dailyLimit,
    monthlyLimit: rule.monthlyLimit,
    perUserDailyLimit: rule.perUserDailyLimit,
    active: rule.active,
    effectiveFrom: rule.effectiveFrom.toISOString(),
    effectiveTo: rule.effectiveTo?.toISOString() ?? null,
    priority: rule.priority,
  };
}

@Injectable()
export class TransactionRulesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private assertScope(
    scope: RuleScope,
    currency: string | null | undefined,
    transactionType: string | null | undefined,
  ): void {
    if (scope === "GLOBAL" && (currency || transactionType)) {
      throw new BadRequestException(
        "GLOBAL rules cannot target a currency or transaction type",
      );
    }

    if (scope === "CURRENCY" && (!currency || transactionType)) {
      throw new BadRequestException(
        "CURRENCY rules require a currency and no transaction type",
      );
    }

    if (scope === "TYPE" && (!transactionType || currency)) {
      throw new BadRequestException(
        "TYPE rules require a transaction type and no currency",
      );
    }
  }

  private assertAmounts(
    minAmount: string | null | undefined,
    maxAmount: string | null | undefined,
  ): void {
    if (minAmount && maxAmount) {
      if (parseMinorUnits(minAmount) > parseMinorUnits(maxAmount)) {
        throw new BadRequestException(
          "minAmount cannot be greater than maxAmount",
        );
      }
    }
  }

  private assertWindow(
    effectiveFrom: string | Date | null | undefined,
    effectiveTo: string | Date | null | undefined,
  ): void {
    if (!effectiveFrom || !effectiveTo) return;

    const from = new Date(effectiveFrom).getTime();
    const to = new Date(effectiveTo).getTime();

    if (Number.isNaN(from) || Number.isNaN(to)) {
      throw new BadRequestException("Rule effective window is invalid");
    }

    if (to <= from) {
      throw new BadRequestException("effectiveTo must be after effectiveFrom");
    }
  }

  private normalizeMoney(value: string | null | undefined): string | null {
    return value ? normalizeAmountString(value) : null;
  }

  async list(query: TransactionRuleQueryDto) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.scope) {
      params.push(query.scope);
      filters.push(`scope = $${params.length}`);
    }

    if (query.currency) {
      params.push(query.currency);
      filters.push(`currency = $${params.length}`);
    }

    if (query.transactionType) {
      params.push(query.transactionType);
      filters.push(`transaction_type = $${params.length}`);
    }

    if (typeof query.active === "boolean") {
      params.push(query.active);
      filters.push(`active = $${params.length}`);
    }

    if (query.q?.trim()) {
      params.push(`%${query.q.trim()}%`);
      filters.push(
        `(name ILIKE $${params.length} OR description ILIKE $${params.length})`,
      );
    }

    const where = `WHERE ${filters.join(" AND ")}`;
    const countParams = [...params];
    params.push(pageSize);
    const limitIndex = params.length;
    params.push((page - 1) * pageSize);

    const [rows, count] = await Promise.all([
      this.db.query<TransactionRuleRow>(
        `
          SELECT ${RULE_COLUMNS}
          FROM transaction_rules
          ${where}
          ORDER BY active DESC, priority ASC, created_at DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM transaction_rules ${where}`,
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

  async summary() {
    const result = await this.db.query<{
      total: number;
      active: number;
      scheduled: number;
      expired: number;
    }>(
      `
        SELECT
          COUNT(*)::INTEGER AS total,
          COUNT(*) FILTER (
            WHERE active
              AND effective_from <= NOW()
              AND (effective_to IS NULL OR effective_to > NOW())
          )::INTEGER AS active,
          COUNT(*) FILTER (WHERE effective_from > NOW())::INTEGER AS scheduled,
          COUNT(*) FILTER (
            WHERE effective_to IS NOT NULL AND effective_to <= NOW()
          )::INTEGER AS expired
        FROM transaction_rules
      `,
    );

    return {
      generatedAt: new Date().toISOString(),
      enforcement: "SERVER_SIDE",
      note: "Rules below are enforced by the transaction service inside the database transaction. The frontend only displays them.",
      ...result.rows[0],
    };
  }

  async findOne(id: string) {
    const rule = await this.db.query<TransactionRuleRow>(
      `SELECT ${RULE_COLUMNS} FROM transaction_rules WHERE id = $1`,
      [id],
    );

    if (!rule.rows[0]) {
      throw new NotFoundException("Transaction rule not found");
    }

    const history = await this.history(id);

    return { rule: rule.rows[0], history: history.items };
  }

  async history(id: string) {
    const exists = await this.db.query<{ id: string }>(
      `SELECT id FROM transaction_rules WHERE id = $1`,
      [id],
    );

    if (!exists.rows[0]) {
      throw new NotFoundException("Transaction rule not found");
    }

    const result = await this.db.query(
      `
        SELECT
          h.id,
          h.action,
          h.before_value AS "before",
          h.after_value AS "after",
          h.created_at AS "createdAt",
          u.email AS "actorEmail"
        FROM transaction_rule_history h
        LEFT JOIN users u ON u.id = h.actor_user_id
        WHERE h.rule_id = $1
        ORDER BY h.created_at DESC, h.id DESC
        LIMIT 100
      `,
      [id],
    );

    return { items: result.rows };
  }

  async create(actor: AuthenticatedUser, dto: CreateTransactionRuleDto) {
    const currency = dto.scope === "CURRENCY" ? (dto.currency ?? null) : null;
    const transactionType =
      dto.scope === "TYPE" ? (dto.transactionType ?? null) : null;

    this.assertScope(dto.scope, currency, transactionType);

    const minAmount = this.normalizeMoney(dto.minAmount);
    const maxAmount = this.normalizeMoney(dto.maxAmount);
    const dailyLimit = this.normalizeMoney(dto.dailyLimit);
    const monthlyLimit = this.normalizeMoney(dto.monthlyLimit);
    const perUserDailyLimit = this.normalizeMoney(dto.perUserDailyLimit);

    this.assertAmounts(minAmount, maxAmount);
    this.assertWindow(dto.effectiveFrom, dto.effectiveTo);

    const inserted = await this.db.query<TransactionRuleRow>(
      `
        INSERT INTO transaction_rules (
          name, description, scope, currency, transaction_type,
          min_amount, max_amount, daily_limit, monthly_limit,
          per_user_daily_limit, active, effective_from, effective_to,
          priority, created_by, updated_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
          COALESCE($12::timestamptz, NOW()), $13::timestamptz, $14, $15, $15)
        RETURNING ${RULE_COLUMNS}
      `,
      [
        dto.name.trim(),
        dto.description?.trim() || null,
        dto.scope,
        currency,
        transactionType,
        minAmount,
        maxAmount,
        dailyLimit,
        monthlyLimit,
        perUserDailyLimit,
        dto.active ?? true,
        dto.effectiveFrom ?? null,
        dto.effectiveTo ?? null,
        dto.priority ?? 100,
        actor.id,
      ],
    );

    const rule = inserted.rows[0];

    await this.recordHistory(rule.id, "CREATED", actor.id, null, snapshot(rule));

    await this.audit.record({
      actorUserId: actor.id,
      action: "TRANSACTION_RULE_CREATED",
      targetType: "TRANSACTION_RULE",
      targetId: rule.id,
      metadata: {
        name: rule.name,
        scope: rule.scope,
        currency: rule.currency,
        transactionType: rule.transactionType,
      },
    });

    return rule;
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateTransactionRuleDto,
  ) {
    const outcome = await this.db.transaction(async (client) => {
      const current = await this.lockRule(client, id);

      const scope = dto.scope ?? current.scope;
      const currency =
        scope === "CURRENCY"
          ? (dto.currency ?? current.currency ?? null)
          : null;
      const transactionType =
        scope === "TYPE"
          ? (dto.transactionType ?? current.transactionType ?? null)
          : null;

      this.assertScope(scope, currency, transactionType);

      const minAmount =
        dto.minAmount !== undefined
          ? this.normalizeMoney(dto.minAmount)
          : current.minAmount;
      const maxAmount =
        dto.maxAmount !== undefined
          ? this.normalizeMoney(dto.maxAmount)
          : current.maxAmount;
      const dailyLimit =
        dto.dailyLimit !== undefined
          ? this.normalizeMoney(dto.dailyLimit)
          : current.dailyLimit;
      const monthlyLimit =
        dto.monthlyLimit !== undefined
          ? this.normalizeMoney(dto.monthlyLimit)
          : current.monthlyLimit;
      const perUserDailyLimit =
        dto.perUserDailyLimit !== undefined
          ? this.normalizeMoney(dto.perUserDailyLimit)
          : current.perUserDailyLimit;

      this.assertAmounts(minAmount, maxAmount);
      this.assertWindow(
        dto.effectiveFrom ?? current.effectiveFrom,
        dto.effectiveTo ?? current.effectiveTo,
      );

      const updated = await client.query<TransactionRuleRow>(
        `
          UPDATE transaction_rules
          SET name = $2,
              description = $3,
              scope = $4,
              currency = $5,
              transaction_type = $6,
              min_amount = $7,
              max_amount = $8,
              daily_limit = $9,
              monthly_limit = $10,
              per_user_daily_limit = $11,
              effective_from = $12,
              effective_to = $13,
              priority = $14,
              updated_by = $15,
              updated_at = NOW()
          WHERE id = $1
          RETURNING ${RULE_COLUMNS}
        `,
        [
          id,
          dto.name?.trim() ?? current.name,
          dto.description !== undefined
            ? dto.description.trim() || null
            : current.description,
          scope,
          currency,
          transactionType,
          minAmount,
          maxAmount,
          dailyLimit,
          monthlyLimit,
          perUserDailyLimit,
          dto.effectiveFrom ?? current.effectiveFrom,
          dto.effectiveTo ?? current.effectiveTo,
          dto.priority ?? current.priority,
          actor.id,
        ],
      );

      const rule = updated.rows[0];

      await this.recordHistory(
        rule.id,
        "UPDATED",
        actor.id,
        snapshot(current),
        snapshot(rule),
        client,
      );

      return { previous: current, rule };
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "TRANSACTION_RULE_UPDATED",
      targetType: "TRANSACTION_RULE",
      targetId: id,
      metadata: { name: outcome.rule.name, scope: outcome.rule.scope },
    });

    return outcome.rule;
  }

  async setActive(actor: AuthenticatedUser, id: string, active: boolean) {
    const outcome = await this.db.transaction(async (client) => {
      const current = await this.lockRule(client, id);

      const updated = await client.query<TransactionRuleRow>(
        `
          UPDATE transaction_rules
          SET active = $2, updated_by = $3, updated_at = NOW()
          WHERE id = $1
          RETURNING ${RULE_COLUMNS}
        `,
        [id, active, actor.id],
      );

      const rule = updated.rows[0];

      await this.recordHistory(
        rule.id,
        active ? "ACTIVATED" : "DEACTIVATED",
        actor.id,
        snapshot(current),
        snapshot(rule),
        client,
      );

      return rule;
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: outcome.active
        ? "TRANSACTION_RULE_ACTIVATED"
        : "TRANSACTION_RULE_DEACTIVATED",
      targetType: "TRANSACTION_RULE",
      targetId: id,
      metadata: { name: outcome.name },
    });

    return outcome;
  }

  private async lockRule(
    client: PoolClient,
    id: string,
  ): Promise<TransactionRuleRow> {
    const result = await client.query<TransactionRuleRow>(
      `SELECT ${RULE_COLUMNS} FROM transaction_rules WHERE id = $1 FOR UPDATE`,
      [id],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Transaction rule not found");
    }

    return result.rows[0];
  }

  private async recordHistory(
    ruleId: string,
    action: "CREATED" | "UPDATED" | "ACTIVATED" | "DEACTIVATED",
    actorUserId: string,
    before: RuleSnapshot | null,
    after: RuleSnapshot | null,
    client?: PoolClient,
  ): Promise<void> {
    const sql = `
      INSERT INTO transaction_rule_history (
        rule_id, action, actor_user_id, before_value, after_value
      )
      VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
    `;
    const params = [
      ruleId,
      action,
      actorUserId,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
    ];

    if (client) {
      await client.query(sql, params);
      return;
    }

    await this.db.query(sql, params);
  }

  private async applicableRules(
    client: PoolClient,
    currency: RuleCurrency,
    type: RuleTransactionType,
  ): Promise<TransactionRuleRow[]> {
    const result = await client.query<TransactionRuleRow>(
      `
        SELECT ${RULE_COLUMNS}
        FROM transaction_rules
        WHERE active = TRUE
          AND effective_from <= NOW()
          AND (effective_to IS NULL OR effective_to > NOW())
          AND (
            scope = 'GLOBAL'
            OR (scope = 'CURRENCY' AND currency = $1)
            OR (scope = 'TYPE' AND transaction_type = $2)
          )
          AND (currency IS NULL OR currency = $1)
          AND (transaction_type IS NULL OR transaction_type = $2)
        ORDER BY
          CASE scope WHEN 'TYPE' THEN 1 WHEN 'CURRENCY' THEN 2 ELSE 3 END,
          priority ASC,
          effective_from DESC
      `,
      [currency, type],
    );

    return result.rows;
  }

  /**
   * Applies every active rule that matches the transaction. Called inside the
   * same database transaction that creates the ledger entries, so a rejected
   * request never commits.
   */
  async enforce(client: PoolClient, input: RuleEnforcementInput): Promise<void> {
    const rules = await this.applicableRules(client, input.currency, input.type);

    if (rules.length === 0) return;

    const outgoing =
      input.type === "DEPOSIT" ? input.amountMinor : input.amountMinor + (input.feeMinor ?? 0n);

    const needsDaily = rules.some(
      (rule) => rule.dailyLimit !== null || rule.perUserDailyLimit !== null,
    );
    const needsMonthly = rules.some((rule) => rule.monthlyLimit !== null);

    let userDaily = 0n;
    let platformDaily = 0n;
    let platformMonthly = 0n;

    const aggregateExpression =
      input.type === "DEPOSIT" ? "amount" : "amount + fee_amount";

    if (needsDaily) {
      const daily = await client.query<{
        userDaily: string;
        platformDaily: string;
      }>(
        `
          SELECT
            COALESCE(
              SUM(${aggregateExpression}) FILTER (WHERE user_id = $1), 0
            )::TEXT AS "userDaily",
            COALESCE(SUM(${aggregateExpression}), 0)::TEXT AS "platformDaily"
          FROM transactions
          WHERE status = 'COMPLETED'
            AND currency = $2
            AND type = $3
            AND created_at >= date_trunc('day', NOW())
        `,
        [input.userId, input.currency, input.type],
      );

      userDaily = parseMinorUnits(daily.rows[0]?.userDaily ?? "0");
      platformDaily = parseMinorUnits(daily.rows[0]?.platformDaily ?? "0");
    }

    if (needsMonthly) {
      const monthly = await client.query<{ platformMonthly: string }>(
        `
          SELECT COALESCE(SUM(${aggregateExpression}), 0)::TEXT AS "platformMonthly"
          FROM transactions
          WHERE status = 'COMPLETED'
            AND currency = $1
            AND type = $2
            AND created_at >= date_trunc('month', NOW())
        `,
        [input.currency, input.type],
      );

      platformMonthly = parseMinorUnits(
        monthly.rows[0]?.platformMonthly ?? "0",
      );
    }

    for (const rule of rules) {
      if (rule.minAmount) {
        const minimum = parseMinorUnits(rule.minAmount);

        if (input.amountMinor < minimum) {
          throw new BadRequestException(
            `Amount is below the minimum of ${formatMinorUnits(minimum)} ${input.currency} required by rule "${rule.name}"`,
          );
        }
      }

      if (rule.maxAmount) {
        const maximum = parseMinorUnits(rule.maxAmount);

        if (input.amountMinor > maximum) {
          throw new BadRequestException(
            `Amount exceeds the maximum of ${formatMinorUnits(maximum)} ${input.currency} allowed by rule "${rule.name}"`,
          );
        }
      }

      if (rule.perUserDailyLimit) {
        const limit = parseMinorUnits(rule.perUserDailyLimit);

        if (userDaily + outgoing > limit) {
          throw new BadRequestException(
            `This would exceed the daily limit of ${formatMinorUnits(limit)} ${input.currency} per customer set by rule "${rule.name}"`,
          );
        }
      }

      if (rule.dailyLimit) {
        const limit = parseMinorUnits(rule.dailyLimit);

        if (platformDaily + outgoing > limit) {
          throw new BadRequestException(
            `This would exceed the platform daily limit of ${formatMinorUnits(limit)} ${input.currency} set by rule "${rule.name}"`,
          );
        }
      }

      if (rule.monthlyLimit) {
        const limit = parseMinorUnits(rule.monthlyLimit);

        if (platformMonthly + outgoing > limit) {
          throw new BadRequestException(
            `This would exceed the platform monthly limit of ${formatMinorUnits(limit)} ${input.currency} set by rule "${rule.name}"`,
          );
        }
      }
    }
  }
}

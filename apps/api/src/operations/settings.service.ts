import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { DatabaseService } from "../common/database/database.service.js";
import {
  normalizeAmountString,
  parseMinorUnits,
} from "../common/money/money.js";

type SettingType = "string" | "email" | "money" | "integer" | "boolean";
type SettingCategory =
  | "GENERAL"
  | "SECURITY"
  | "SESSION"
  | "NOTIFICATIONS"
  | "OPERATIONS"
  | "INTEGRATIONS";
type SettingApplication = "runtime" | "advisory";

interface SettingDefinition {
  type: SettingType;
  category: SettingCategory;
  applied: SettingApplication;
  description: string;
  maxLength?: number;
  min?: number;
  max?: number;
}

const SETTINGS: Record<string, SettingDefinition> = {
  "support.contact_email": {
    type: "email",
    category: "NOTIFICATIONS",
    applied: "runtime",
    description: "Support contact address shown to customers",
    maxLength: 254,
  },
  "platform.maintenance_notice": {
    type: "string",
    category: "OPERATIONS",
    applied: "runtime",
    description: "Banner text for planned maintenance (empty to disable)",
    maxLength: 500,
  },
  "platform.display_name": {
    type: "string",
    category: "GENERAL",
    applied: "advisory",
    description:
      "Recorded platform display name; runtime branding is compiled into the web client",
    maxLength: 120,
  },
  "platform.support_phone": {
    type: "string",
    category: "GENERAL",
    applied: "advisory",
    description: "Recorded support phone number",
    maxLength: 40,
  },
  "risk.high_value_threshold_idr": {
    type: "money",
    category: "SECURITY",
    applied: "runtime",
    description: "IDR amount that triggers a high-value risk signal",
  },
  "risk.high_value_threshold_usd": {
    type: "money",
    category: "SECURITY",
    applied: "runtime",
    description: "USD amount that triggers a high-value risk signal",
  },
  "risk.velocity_window_minutes": {
    type: "integer",
    category: "SECURITY",
    applied: "runtime",
    description: "Rolling window in minutes for velocity checks",
    min: 1,
    max: 1440,
  },
  "risk.velocity_max_transactions": {
    type: "integer",
    category: "SECURITY",
    applied: "runtime",
    description: "Maximum outgoing transactions per velocity window",
    min: 1,
    max: 1000,
  },
  "refund.dual_approval_threshold_idr": {
    type: "money",
    category: "OPERATIONS",
    applied: "runtime",
    description: "IDR refund amount that requires dual approval",
  },
  "refund.dual_approval_threshold_usd": {
    type: "money",
    category: "OPERATIONS",
    applied: "runtime",
    description: "USD refund amount that requires dual approval",
  },
  "refund.expiry_hours": {
    type: "integer",
    category: "OPERATIONS",
    applied: "runtime",
    description: "Hours before a pending refund request expires",
    min: 1,
    max: 720,
  },
  "session.idle_timeout_minutes": {
    type: "integer",
    category: "SESSION",
    applied: "advisory",
    description:
      "Recorded idle session policy; the session store TTL is configured by deployment environment",
    min: 5,
    max: 1440,
  },
  "session.absolute_timeout_hours": {
    type: "integer",
    category: "SESSION",
    applied: "advisory",
    description:
      "Recorded absolute session lifetime policy; enforced by deployment environment",
    min: 1,
    max: 720,
  },
  "notifications.email_enabled": {
    type: "boolean",
    category: "NOTIFICATIONS",
    applied: "advisory",
    description:
      "Recorded intent for outbound email; delivery is controlled by SMTP configuration",
  },
  "notifications.security_alerts": {
    type: "boolean",
    category: "NOTIFICATIONS",
    applied: "advisory",
    description: "Recorded preference for security alert fan-out",
  },
  "operations.maintenance_mode": {
    type: "boolean",
    category: "OPERATIONS",
    applied: "advisory",
    description:
      "Recorded maintenance flag; request gating is not wired to this value",
  },
  "integrations.webhook_timeout_seconds": {
    type: "integer",
    category: "INTEGRATIONS",
    applied: "advisory",
    description: "Recorded webhook delivery timeout",
    min: 1,
    max: 60,
  },
  "integrations.settlement_provider_code": {
    type: "string",
    category: "INTEGRATIONS",
    applied: "advisory",
    description:
      "Recorded settlement provider code used as the default for new batches",
    maxLength: 40,
  },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MONEY_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/;
const SECRET_PLACEHOLDER = "••••••••";

function clampPage(value: number | undefined): number {
  return Math.max(1, Math.floor(value ?? 1) || 1);
}

function clampPageSize(value: number | undefined): number {
  return Math.min(100, Math.max(1, Math.floor(value ?? 25) || 25));
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private validate(key: string, value: unknown): unknown {
    const definition = SETTINGS[key];

    if (!definition) {
      throw new NotFoundException(`Unknown setting ${key}`);
    }

    if (definition.type === "boolean") {
      if (typeof value !== "boolean") {
        throw new BadRequestException(`${key} must be a boolean`);
      }

      return value;
    }

    if (definition.type === "integer") {
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < (definition.min ?? 0) ||
        value > (definition.max ?? Number.MAX_SAFE_INTEGER)
      ) {
        throw new BadRequestException(
          `${key} must be an integer between ${definition.min} and ${definition.max}`,
        );
      }

      return value;
    }

    if (typeof value !== "string") {
      throw new BadRequestException(`${key} must be a string`);
    }

    const trimmed = value.trim();

    if (
      definition.maxLength &&
      trimmed.length > definition.maxLength
    ) {
      throw new BadRequestException(
        `${key} must be at most ${definition.maxLength} characters`,
      );
    }

    if (definition.type === "email") {
      if (!EMAIL_PATTERN.test(trimmed)) {
        throw new BadRequestException(
          `${key} must be a valid email address`,
        );
      }
    }

    if (definition.type === "money") {
      if (!MONEY_PATTERN.test(trimmed) || parseMinorUnits(trimmed) <= 0n) {
        throw new BadRequestException(
          `${key} must be a positive amount with up to 2 decimals`,
        );
      }

      return normalizeAmountString(trimmed);
    }

    return trimmed;
  }

  async list() {
    const result = await this.db.query<{
      key: string;
      value: unknown;
      category: string;
      is_sensitive: boolean;
      updated_at: Date;
      updated_by_email: string | null;
    }>(
      `
        SELECT
          s.key,
          s.value,
          s.category,
          s.is_sensitive,
          s.updated_at,
          u.email AS updated_by_email
        FROM system_settings s
        LEFT JOIN users u ON u.id = s.updated_by
        ORDER BY s.category, s.key
      `,
    );

    return result.rows.map((row) => {
      const definition = SETTINGS[row.key];

      return {
        key: row.key,
        value: row.is_sensitive ? SECRET_PLACEHOLDER : row.value,
        masked: row.is_sensitive,
        category: definition?.category ?? row.category,
        applied: definition?.applied ?? "advisory",
        type: definition?.type ?? null,
        description: definition?.description ?? null,
        editable: Boolean(definition) && !row.is_sensitive,
        updatedAt: row.updated_at,
        updatedByEmail: row.updated_by_email,
      };
    });
  }

  async update(
    actor: AuthenticatedUser,
    key: string,
    value: unknown,
    ipAddress: string | null,
    userAgent: string | null,
  ) {
    const definition = SETTINGS[key];

    if (!definition) {
      throw new NotFoundException(`Unknown setting ${key}`);
    }

    const validated = this.validate(key, value);

    const previous = await this.db.transaction(async (client) => {
      const current = await client.query<{
        value: unknown;
        is_sensitive: boolean;
      }>(
        `SELECT value, is_sensitive FROM system_settings WHERE key = $1 FOR UPDATE`,
        [key],
      );

      if (!current.rows[0]) {
        throw new NotFoundException(`Unknown setting ${key}`);
      }

      if (current.rows[0].is_sensitive) {
        throw new ConflictException(
          "Sensitive settings are managed by deployment secrets, not the admin console",
        );
      }

      await client.query(
        `
          UPDATE system_settings
          SET value = $1::jsonb, updated_by = $2, updated_at = NOW(),
              category = $3
          WHERE key = $4
        `,
        [JSON.stringify(validated), actor.id, definition.category, key],
      );

      await client.query(
        `
          INSERT INTO system_configuration_history (
            config_key, previous_value, new_value, actor_user_id
          )
          VALUES ($1, $2::jsonb, $3::jsonb, $4)
        `,
        [
          key,
          JSON.stringify(current.rows[0].value ?? null),
          JSON.stringify(validated),
          actor.id,
        ],
      );

      return current.rows[0].value;
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: "SYSTEM_SETTING_UPDATED",
      targetType: "SYSTEM_SETTING",
      targetId: key,
      metadata: {
        key,
        category: definition.category,
        previousValue: previous,
        newValue: validated,
      },
      ipAddress,
      userAgent,
    });

    return {
      key,
      value: validated,
      category: definition.category,
      applied: definition.applied,
      updatedAt: new Date(),
    };
  }

  async history(query: { page?: number; pageSize?: number; key?: string }) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (query.key) {
      params.push(query.key);
      filters.push(`h.config_key = $${params.length}`);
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
            h.id,
            h.config_key AS "configKey",
            h.previous_value AS "previousValue",
            h.new_value AS "newValue",
            h.created_at AS "createdAt",
            u.email AS "actorEmail"
          FROM system_configuration_history h
          LEFT JOIN users u ON u.id = h.actor_user_id
          ${where}
          ORDER BY h.created_at DESC, h.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM system_configuration_history h ${where}`,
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
}

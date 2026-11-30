import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/authenticated-user.js";
import { DatabaseService } from "../common/database/database.service.js";
import type {
  CreateProviderDto,
  ProviderEventQueryDto,
  UpdateProviderDto,
} from "./dto/integrations.dto.js";

interface ProviderRow {
  id: string;
  code: string;
  name: string;
  kind: string;
  environment: "SANDBOX" | "PRODUCTION";
  status: string;
  credentialReference: string | null;
  webhookPath: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  settlementCount: number;
  webhookEventCount: number;
  lastWebhookAt: Date | null;
}

function clampPage(value: number | undefined): number {
  return Math.max(1, Math.floor(value ?? 1) || 1);
}

function clampPageSize(value: number | undefined): number {
  return Math.min(100, Math.max(1, Math.floor(value ?? 25) || 25));
}

@Injectable()
export class ProvidersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private present(row: ProviderRow) {
    const internalSimulator =
      row.code === "LEDGER_SANDBOX" && row.environment === "SANDBOX";

    return {
      ...row,
      credentialConfigured: Boolean(
        row.credentialReference && process.env[row.credentialReference],
      ),
      verified: false,
      integration:
        internalSimulator ? "INTERNAL_LEDGER_SIMULATOR" : "NOT_IMPLEMENTED",
      note: internalSimulator
        ? "Internal ledger simulator. This is not a bank, card network or payment provider connection."
        : "No adapter is implemented for this provider. Status and credential reference are administrative declarations only; connectivity has not been verified.",
    };
  }

  async list() {
    const result = await this.db.query<ProviderRow>(
      `
        SELECT
          p.id,
          p.code,
          p.name,
          p.kind,
          p.environment,
          p.status,
          p.credential_reference AS "credentialReference",
          p.webhook_path AS "webhookPath",
          p.last_synced_at AS "lastSyncedAt",
          p.created_at AS "createdAt",
          p.updated_at AS "updatedAt",
          (
            SELECT COUNT(*)::INTEGER FROM settlements s
            WHERE s.provider_id = p.id
          ) AS "settlementCount",
          (
            SELECT COUNT(*)::INTEGER FROM provider_webhook_events e
            WHERE e.provider_id = p.id
          ) AS "webhookEventCount",
          (
            SELECT MAX(e.received_at) FROM provider_webhook_events e
            WHERE e.provider_id = p.id
          ) AS "lastWebhookAt"
        FROM payment_providers p
        ORDER BY p.environment, p.code
      `,
    );

    return {
      generatedAt: new Date().toISOString(),
      providers: result.rows.map((row) => this.present(row)),
    };
  }

  async findOne(id: string) {
    const result = await this.db.query<ProviderRow>(
      `
        SELECT
          p.id,
          p.code,
          p.name,
          p.kind,
          p.environment,
          p.status,
          p.credential_reference AS "credentialReference",
          p.webhook_path AS "webhookPath",
          p.last_synced_at AS "lastSyncedAt",
          p.created_at AS "createdAt",
          p.updated_at AS "updatedAt",
          (
            SELECT COUNT(*)::INTEGER FROM settlements s
            WHERE s.provider_id = p.id
          ) AS "settlementCount",
          (
            SELECT COUNT(*)::INTEGER FROM provider_webhook_events e
            WHERE e.provider_id = p.id
          ) AS "webhookEventCount",
          (
            SELECT MAX(e.received_at) FROM provider_webhook_events e
            WHERE e.provider_id = p.id
          ) AS "lastWebhookAt"
        FROM payment_providers p
        WHERE p.id = $1
      `,
      [id],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Payment provider not found");
    }

    return this.present(result.rows[0]);
  }

  async create(actor: AuthenticatedUser, dto: CreateProviderDto) {
    const result = await this.db.query<{ id: string }>(
      `
        INSERT INTO payment_providers (
          code, name, kind, environment, status, credential_reference,
          webhook_path
        )
        VALUES ($1, $2, $3, $4, 'NOT_CONFIGURED', $5, $6)
        ON CONFLICT (code) DO NOTHING
        RETURNING id
      `,
      [
        dto.code,
        dto.name.trim(),
        dto.kind,
        dto.environment,
        dto.credentialReference ?? null,
        dto.webhookPath ?? null,
      ],
    );

    if (!result.rows[0]) {
      throw new BadRequestException("A provider with this code already exists");
    }

    await this.audit.record({
      actorUserId: actor.id,
      action: "PAYMENT_PROVIDER_REGISTERED",
      targetType: "PAYMENT_PROVIDER",
      targetId: result.rows[0].id,
      metadata: {
        code: dto.code,
        kind: dto.kind,
        environment: dto.environment,
      },
    });

    return this.findOne(result.rows[0].id);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateProviderDto) {
    const credentialReference =
      dto.credentialReference === undefined
        ? undefined
        : dto.credentialReference.trim() || null;

    if (
      credentialReference &&
      !/^(?:PROVIDER|INTEGRATION)_[A-Z0-9_]{2,70}$/.test(credentialReference)
    ) {
      throw new BadRequestException(
        "credentialReference must be an environment variable name",
      );
    }

    const result = await this.db.query<{ id: string }>(
      `
        UPDATE payment_providers
        SET
          name = COALESCE($2, name),
          environment = COALESCE($3, environment),
          status = COALESCE($4, status),
          credential_reference = CASE
            WHEN $5::boolean THEN $6
            ELSE credential_reference
          END,
          webhook_path = CASE
            WHEN $7::boolean THEN $8
            ELSE webhook_path
          END,
          updated_at = NOW()
        WHERE id = $1
        RETURNING id
      `,
      [
        id,
        dto.name?.trim() ?? null,
        dto.environment ?? null,
        dto.status ?? null,
        credentialReference !== undefined,
        credentialReference,
        dto.webhookPath !== undefined,
        dto.webhookPath?.trim() || null,
      ],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Payment provider not found");
    }

    await this.audit.record({
      actorUserId: actor.id,
      action: "PAYMENT_PROVIDER_UPDATED",
      targetType: "PAYMENT_PROVIDER",
      targetId: id,
      metadata: {
        fields: Object.keys(dto),
        credentialReferenceChanged: credentialReference !== undefined,
        credentialConfigured: Boolean(
          credentialReference && process.env[credentialReference],
        ),
      },
    });

    return this.findOne(id);
  }

  async listWebhookEvents(query: ProviderEventQueryDto) {
    return this.queryEvents(query);
  }

  async providerEvents(id: string, query: ProviderEventQueryDto) {
    await this.findOne(id);

    return this.queryEvents(query, id);
  }

  private async queryEvents(query: ProviderEventQueryDto, providerId?: string) {
    const page = clampPage(query.page);
    const pageSize = clampPageSize(query.pageSize);
    const filters: string[] = ["1 = 1"];
    const params: unknown[] = [];

    if (providerId) {
      params.push(providerId);
      filters.push(`e.provider_id = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      filters.push(`e.status = $${params.length}`);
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
            e.provider_id AS "providerId",
            p.code AS "providerCode",
            e.provider_event_id AS "providerEventId",
            e.event_type AS "eventType",
            e.signature_verified AS "signatureVerified",
            e.status,
            e.received_at AS "receivedAt",
            e.processed_at AS "processedAt"
          FROM provider_webhook_events e
          JOIN payment_providers p ON p.id = e.provider_id
          ${where}
          ORDER BY e.received_at DESC, e.id DESC
          LIMIT $${limitIndex} OFFSET $${params.length}
        `,
        params,
      ),
      this.db.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM provider_webhook_events e ${where}`,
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

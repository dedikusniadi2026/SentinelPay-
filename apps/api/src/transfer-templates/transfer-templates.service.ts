import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PoolClient, QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import { normalizeAmountString } from "../common/money/money.js";
import type {
  CreateTransferTemplateDto,
  UpdateTransferTemplateDto,
} from "./dto/transfer-template.dto.js";

export interface TransferTemplateResponse {
  id: string;
  name: string;
  fromWalletId: string;
  fromWalletName: string;
  toWalletId: string;
  toWalletName: string;
  currency: "IDR" | "USD";
  amount: string | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface TemplateRow extends QueryResultRow, TransferTemplateResponse {}

interface WalletRow extends QueryResultRow {
  id: string;
  currency: "IDR" | "USD";
}

const TEMPLATE_LIMIT = 20;

const TEMPLATE_COLUMNS = `
  t.id,
  t.name,
  t.from_wallet_id AS "fromWalletId",
  source.name AS "fromWalletName",
  t.to_wallet_id AS "toWalletId",
  destination.name AS "toWalletName",
  source.currency,
  t.amount::TEXT AS amount,
  t.description,
  t.created_at AS "createdAt",
  t.updated_at AS "updatedAt"
`;

@Injectable()
export class TransferTemplatesService {
  constructor(private readonly db: DatabaseService) {}

  private async assertWallets(
    client: Pick<PoolClient, "query">,
    userId: string,
    fromWalletId: string,
    toWalletId: string,
  ): Promise<string> {
    if (fromWalletId === toWalletId) {
      throw new BadRequestException(
        "Source and destination wallets must be different",
      );
    }

    const result = await client.query<WalletRow>(
      `
        SELECT id, currency
        FROM wallets
        WHERE id = ANY($1::uuid[]) AND user_id = $2 AND status = 'ACTIVE'
      `,
      [[fromWalletId, toWalletId], userId],
    );

    if (result.rows.length !== 2) {
      throw new NotFoundException(
        "Both wallets must exist, belong to you and be ACTIVE",
      );
    }

    const source = result.rows.find((row) => row.id === fromWalletId);
    const destination = result.rows.find(
      (row) => row.id === toWalletId,
    );

    if (!source || !destination) {
      throw new NotFoundException("Wallet not found");
    }

    if (source.currency !== destination.currency) {
      throw new BadRequestException("Wallet currencies must match");
    }

    return source.currency;
  }

  private normalizeAmount(amount?: string | null): string | null {
    if (amount === undefined || amount === null || amount === "") {
      return null;
    }

    return normalizeAmountString(amount);
  }

  async findAll(userId: string): Promise<TransferTemplateResponse[]> {
    const result = await this.db.query<TemplateRow>(
      `
        SELECT ${TEMPLATE_COLUMNS}
        FROM transfer_templates t
        INNER JOIN wallets source ON source.id = t.from_wallet_id
        INNER JOIN wallets destination ON destination.id = t.to_wallet_id
        WHERE t.user_id = $1
        ORDER BY t.updated_at DESC, t.id DESC
      `,
      [userId],
    );

    return result.rows;
  }

  async create(
    userId: string,
    dto: CreateTransferTemplateDto,
  ): Promise<TransferTemplateResponse> {
    const name = dto.name.trim();
    const amount = this.normalizeAmount(dto.amount);
    const description = dto.description?.trim() || null;

    const created = await this.db.transaction(async (client) => {
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM transfer_templates WHERE user_id = $1`,
        [userId],
      );

      if (Number(count.rows[0]?.total ?? "0") >= TEMPLATE_LIMIT) {
        throw new BadRequestException(
          `You can keep at most ${TEMPLATE_LIMIT} transfer templates`,
        );
      }

      await this.assertWallets(
        client,
        userId,
        dto.fromWalletId,
        dto.toWalletId,
      );

      try {
        const result = await client.query<{ id: string }>(
          `
            INSERT INTO transfer_templates (
              user_id, name, from_wallet_id, to_wallet_id, amount, description
            )
            VALUES ($1, $2, $3, $4, $5::numeric, $6)
            RETURNING id
          `,
          [
            userId,
            name,
            dto.fromWalletId,
            dto.toWalletId,
            amount,
            description,
          ],
        );

        return result.rows[0].id;
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          (error as { code?: string }).code === "23505"
        ) {
          throw new ConflictException(
            "A template with this name already exists",
          );
        }
        throw error;
      }
    });

    const template = await this.findOne(userId, created);

    return template;
  }

  async findOne(
    userId: string,
    templateId: string,
  ): Promise<TransferTemplateResponse> {
    const result = await this.db.query<TemplateRow>(
      `
        SELECT ${TEMPLATE_COLUMNS}
        FROM transfer_templates t
        INNER JOIN wallets source ON source.id = t.from_wallet_id
        INNER JOIN wallets destination ON destination.id = t.to_wallet_id
        WHERE t.id = $1 AND t.user_id = $2
      `,
      [templateId, userId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Transfer template not found");
    }

    return result.rows[0];
  }

  async update(
    userId: string,
    templateId: string,
    dto: UpdateTransferTemplateDto,
  ): Promise<TransferTemplateResponse> {
    const current = await this.findOne(userId, templateId);
    const fromWalletId = dto.fromWalletId ?? current.fromWalletId;
    const toWalletId = dto.toWalletId ?? current.toWalletId;
    const amount =
      dto.amount === undefined
        ? current.amount
        : this.normalizeAmount(dto.amount);
    const description =
      dto.description === undefined
        ? current.description
        : dto.description?.trim() || null;
    const name = dto.name?.trim() ?? current.name;

    await this.db.transaction(async (client) => {
      await this.assertWallets(
        client,
        userId,
        fromWalletId,
        toWalletId,
      );

      try {
        const result = await client.query(
          `
            UPDATE transfer_templates
            SET name = $1,
                from_wallet_id = $2,
                to_wallet_id = $3,
                amount = $4::numeric,
                description = $5,
                updated_at = NOW()
            WHERE id = $6 AND user_id = $7
          `,
          [
            name,
            fromWalletId,
            toWalletId,
            amount,
            description,
            templateId,
            userId,
          ],
        );

        if (result.rowCount === 0) {
          throw new NotFoundException("Transfer template not found");
        }
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          (error as { code?: string }).code === "23505"
        ) {
          throw new ConflictException(
            "A template with this name already exists",
          );
        }
        throw error;
      }
    });

    return this.findOne(userId, templateId);
  }

  async remove(userId: string, templateId: string): Promise<void> {
    const result = await this.db.query(
      `DELETE FROM transfer_templates WHERE id = $1 AND user_id = $2`,
      [templateId, userId],
    );

    if (result.rowCount === 0) {
      throw new NotFoundException("Transfer template not found");
    }
  }
}

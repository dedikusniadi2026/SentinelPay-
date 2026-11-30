import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import type { CreatePaymentMethodDto } from "./dto/create-payment-method.dto.js";

export interface PaymentMethodResponse {
  id: string;
  kind: "BANK_ACCOUNT" | "CARD";
  label: string;
  institution: string;
  accountLast4: string;
  currency: "IDR" | "USD";
  status: "ACTIVE" | "REMOVED";
  isFavorite: boolean;
  createdAt: Date;
}

interface PaymentMethodRow extends QueryResultRow, PaymentMethodResponse {}

const ACTIVE_METHOD_LIMIT = 10;

const PAYMENT_METHOD_COLUMNS = `
  id,
  kind,
  label,
  institution,
  account_last4 AS "accountLast4",
  currency,
  status,
  is_favorite AS "isFavorite",
  created_at AS "createdAt"
`;

@Injectable()
export class PaymentMethodsService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(userId: string): Promise<PaymentMethodResponse[]> {
    const result = await this.db.query<PaymentMethodRow>(
      `
        SELECT ${PAYMENT_METHOD_COLUMNS}
        FROM payment_methods
        WHERE user_id = $1 AND status = 'ACTIVE'
        ORDER BY is_favorite DESC, created_at DESC, id DESC
      `,
      [userId],
    );

    return result.rows;
  }

  async create(
    userId: string,
    dto: CreatePaymentMethodDto,
  ): Promise<PaymentMethodResponse> {
    const label = dto.label.trim();
    const institution = dto.institution.trim();

    if (label.length < 2 || label.length > 50) {
      throw new BadRequestException(
        "Label must be between 2 and 50 characters",
      );
    }

    if (institution.length < 2 || institution.length > 100) {
      throw new BadRequestException(
        "Institution must be between 2 and 100 characters",
      );
    }

    return this.db.transaction(async (client) => {
      const active = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM payment_methods
          WHERE user_id = $1 AND status = 'ACTIVE'
        `,
        [userId],
      );

      if (Number(active.rows[0].count) >= ACTIVE_METHOD_LIMIT) {
        throw new BadRequestException(
          `You can keep at most ${ACTIVE_METHOD_LIMIT} active payment methods`,
        );
      }

      const result = await client.query<PaymentMethodRow>(
        `
          INSERT INTO payment_methods (
            user_id, kind, label, institution, account_last4, currency
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING ${PAYMENT_METHOD_COLUMNS}
        `,
        [
          userId,
          dto.kind,
          label,
          institution,
          dto.accountLast4,
          dto.currency,
        ],
      );

      return result.rows[0];
    });
  }

  async setFavorite(
    userId: string,
    methodId: string,
    favorite: boolean,
  ): Promise<PaymentMethodResponse> {
    const result = await this.db.query<PaymentMethodRow>(
      `
        UPDATE payment_methods
        SET is_favorite = $1, updated_at = NOW()
        WHERE id = $2 AND user_id = $3 AND status = 'ACTIVE'
        RETURNING ${PAYMENT_METHOD_COLUMNS}
      `,
      [favorite, methodId, userId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException("Payment method not found");
    }

    return result.rows[0];
  }

  async remove(userId: string, methodId: string): Promise<void> {
    const result = await this.db.query(
      `
        UPDATE payment_methods
        SET status = 'REMOVED', updated_at = NOW()
        WHERE id = $1 AND user_id = $2 AND status = 'ACTIVE'
      `,
      [methodId, userId],
    );

    if (result.rowCount === 0) {
      throw new NotFoundException("Payment method not found");
    }
  }
}

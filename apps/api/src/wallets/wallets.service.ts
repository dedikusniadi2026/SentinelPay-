import { Injectable, NotFoundException } from "@nestjs/common";
import type { QueryResultRow } from "pg";

import { DatabaseService } from "../common/database/database.service.js";
import type { CreateWalletDto } from "./dto/create-wallet.dto.js";
import type { UpdateWalletDto } from "./dto/update-wallet.dto.js";

export interface WalletResponse {
  id: string;
  name: string;
  currency: "IDR" | "USD";
  balance: string;
  status: "ACTIVE" | "FROZEN" | "CLOSED";
  createdAt: Date;
  updatedAt: Date;
}

interface WalletRow extends QueryResultRow {
  id: string;
  name: string;
  currency: "IDR" | "USD";
  balance: string;
  status: "ACTIVE" | "FROZEN" | "CLOSED";
  createdAt: Date;
  updatedAt: Date;
}

const WALLET_COLUMNS = `
  id,
  name,
  currency,
  balance::TEXT AS balance,
  status,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

@Injectable()
export class WalletsService {
  constructor(private readonly db: DatabaseService) {}

  async create(
    userId: string,
    dto: CreateWalletDto,
  ): Promise<WalletResponse> {
    return this.db.transaction(async (client) => {
      const result = await client.query<WalletRow>(
        `
          INSERT INTO wallets (user_id, name, currency)
          VALUES ($1, $2, $3)
          RETURNING ${WALLET_COLUMNS}
        `,
        [userId, dto.name.trim(), dto.currency],
      );

      const wallet = result.rows[0];

      await client.query(
        `
          INSERT INTO ledger_accounts (code, account_type, wallet_id, currency)
          VALUES ($1, 'WALLET', $2, $3)
          ON CONFLICT (wallet_id) DO NOTHING
        `,
        [`WALLET:${wallet.id}`, wallet.id, wallet.currency],
      );

      return wallet;
    });
  }

  async findAll(userId: string): Promise<WalletResponse[]> {
    const result = await this.db.query<WalletRow>(
      `
        SELECT ${WALLET_COLUMNS}
        FROM wallets
        WHERE user_id = $1
        ORDER BY created_at DESC
      `,
      [userId],
    );

    return result.rows;
  }

  async findOne(
    userId: string,
    walletId: string,
  ): Promise<WalletResponse> {
    const result = await this.db.query<WalletRow>(
      `
        SELECT ${WALLET_COLUMNS}
        FROM wallets
        WHERE id = $1 AND user_id = $2
        LIMIT 1
      `,
      [walletId, userId],
    );

    const wallet = result.rows[0];

    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    return wallet;
  }

  async update(
    userId: string,
    walletId: string,
    dto: UpdateWalletDto,
  ): Promise<WalletResponse> {
    const result = await this.db.query<WalletRow>(
      `
        UPDATE wallets
        SET
          name = $1,
          updated_at = NOW()
        WHERE id = $2 AND user_id = $3
        RETURNING ${WALLET_COLUMNS}
      `,
      [dto.name.trim(), walletId, userId],
    );

    const wallet = result.rows[0];

    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    return wallet;
  }
}

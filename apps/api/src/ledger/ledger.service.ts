import { BadRequestException, Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";

import { formatMinorUnits, parseMinorUnits } from "../common/money/money.js";

export type LedgerDirection = "DEBIT" | "CREDIT";
export type LedgerReferenceType =
  | "TRANSFER"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "REVERSAL"
  | "OPENING";

export interface LedgerEntryInput {
  accountId: string;
  direction: LedgerDirection;
  amount: string;
}

export interface PostJournalInput {
  referenceType: LedgerReferenceType;
  referenceId?: string | null;
  transactionId?: string | null;
  description: string;
  currency: "IDR" | "USD";
  entries: LedgerEntryInput[];
  createdAt?: Date;
}

const SYSTEM_CODES = {
  CASH: (currency: string) => `SYSTEM:CASH:${currency}`,
  FEE: (currency: string) => `SYSTEM:FEE:${currency}`,
  EQUITY: (currency: string) => `SYSTEM:EQUITY:${currency}`,
} as const;

@Injectable()
export class LedgerService {
  async walletAccountId(
    client: PoolClient,
    walletId: string,
  ): Promise<string> {
    const result = await client.query<{ id: string }>(
      "SELECT id FROM ledger_accounts WHERE wallet_id = $1 LIMIT 1",
      [walletId],
    );

    const account = result.rows[0];

    if (!account) {
      throw new BadRequestException(
        "Wallet ledger account is not configured",
      );
    }

    return account.id;
  }

  async systemAccountId(
    client: PoolClient,
    kind: keyof typeof SYSTEM_CODES,
    currency: "IDR" | "USD",
  ): Promise<string> {
    const code = SYSTEM_CODES[kind](currency);
    const result = await client.query<{ id: string }>(
      "SELECT id FROM ledger_accounts WHERE code = $1 LIMIT 1",
      [code],
    );

    const account = result.rows[0];

    if (!account) {
      throw new BadRequestException(
        `Ledger system account ${code} is not configured`,
      );
    }

    return account.id;
  }

  async postJournal(
    client: PoolClient,
    input: PostJournalInput,
  ): Promise<string> {
    if (input.entries.length < 2) {
      throw new BadRequestException(
        "A journal requires at least two entries",
      );
    }

    let debits = 0n;
    let credits = 0n;

    for (const entry of input.entries) {
      const amount = parseMinorUnits(entry.amount);

      if (amount <= 0n) {
        throw new BadRequestException(
          "Ledger entry amount must be greater than zero",
        );
      }

      if (entry.direction === "DEBIT") {
        debits += amount;
      } else {
        credits += amount;
      }
    }

    if (debits !== credits) {
      throw new Error(
        `Unbalanced journal rejected: debits ${formatMinorUnits(
          debits,
        )} != credits ${formatMinorUnits(credits)}`,
      );
    }

    const journalResult = await client.query<{ id: string }>(
      `
        INSERT INTO ledger_journals (
          reference_type,
          reference_id,
          transaction_id,
          description,
          currency,
          created_at
        )
        VALUES ($1, $2, $3, $4, $5, COALESCE($6, NOW()))
        RETURNING id
      `,
      [
        input.referenceType,
        input.referenceId ?? null,
        input.transactionId ?? null,
        input.description,
        input.currency,
        input.createdAt ?? null,
      ],
    );

    const journalId = journalResult.rows[0].id;

    for (const entry of input.entries) {
      await client.query(
        `
          INSERT INTO ledger_entries (
            journal_id,
            account_id,
            direction,
            amount,
            created_at
          )
          VALUES ($1, $2, $3, $4::numeric, COALESCE($5, NOW()))
        `,
        [
          journalId,
          entry.accountId,
          entry.direction,
          entry.amount,
          input.createdAt ?? null,
        ],
      );
    }

    return journalId;
  }

  async postWalletTransfer(
    client: PoolClient,
    input: {
      transactionId: string;
      fromWalletId: string;
      toWalletId: string;
      amount: string;
      currency: "IDR" | "USD";
      description: string;
    },
  ): Promise<string> {
    const fromAccount = await this.walletAccountId(
      client,
      input.fromWalletId,
    );
    const toAccount = await this.walletAccountId(
      client,
      input.toWalletId,
    );

    return this.postJournal(client, {
      referenceType: "TRANSFER",
      referenceId: input.transactionId,
      transactionId: input.transactionId,
      description: input.description,
      currency: input.currency,
      entries: [
        {
          accountId: toAccount,
          direction: "DEBIT",
          amount: input.amount,
        },
        {
          accountId: fromAccount,
          direction: "CREDIT",
          amount: input.amount,
        },
      ],
    });
  }

  /**
   * Reverses every entry of the journals attached to a transaction by posting
   * a new, offsetting journal. The original journal is never mutated.
   */
  async reverseTransaction(
    client: PoolClient,
    input: {
      originalTransactionId: string;
      reversalTransactionId: string;
      currency: "IDR" | "USD";
      description: string;
    },
  ): Promise<void> {
    const result = await client.query<{
      accountId: string;
      direction: LedgerDirection;
      amount: string;
    }>(
      `
        SELECT
          e.account_id AS "accountId",
          e.direction,
          e.amount::TEXT AS amount
        FROM ledger_entries e
        INNER JOIN ledger_journals j ON j.id = e.journal_id
        WHERE j.transaction_id = $1
        ORDER BY e.created_at
      `,
      [input.originalTransactionId],
    );

    if (result.rows.length === 0) {
      throw new BadRequestException(
        "Original transaction has no ledger entries to reverse",
      );
    }

    await this.postJournal(client, {
      referenceType: "REVERSAL",
      referenceId: input.reversalTransactionId,
      transactionId: input.reversalTransactionId,
      description: input.description,
      currency: input.currency,
      entries: result.rows.map((entry) => ({
        accountId: entry.accountId,
        direction:
          entry.direction === "DEBIT" ? "CREDIT" : "DEBIT",
        amount: entry.amount,
      })),
    });
  }

  async transactionBalance(
    client: PoolClient,
    transactionId: string,
  ): Promise<{ debits: string; credits: string; balanced: boolean }> {
    const result = await client.query<{
      debits: string;
      credits: string;
    }>(
      `
        SELECT
          COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount END), 0)::TEXT AS debits,
          COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount END), 0)::TEXT AS credits
        FROM ledger_entries e
        INNER JOIN ledger_journals j ON j.id = e.journal_id
        WHERE j.transaction_id = $1
      `,
      [transactionId],
    );

    const row = result.rows[0];
    const debits = formatMinorUnits(parseMinorUnits(row.debits));
    const credits = formatMinorUnits(parseMinorUnits(row.credits));

    return { debits, credits, balanced: debits === credits };
  }
}

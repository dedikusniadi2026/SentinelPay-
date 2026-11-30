import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

import { TransactionsService } from "../transactions/transactions.service.js";
import type { DatabaseService } from "../common/database/database.service.js";
import type { LedgerService } from "../ledger/ledger.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { OutboxService } from "../events/outbox.service.js";

const db = {
  query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
  transaction: vi.fn(),
} as unknown as DatabaseService;

const ledger = {
  postJournal: vi.fn(),
  postWalletTransfer: vi.fn(),
  reverseTransaction: vi.fn(),
} as unknown as LedgerService;

const notifications = {
  notify: vi.fn(),
} as unknown as NotificationsService;

const risk = {
  assessMovement: vi.fn(),
} as unknown as ConstructorParameters<typeof TransactionsService>[3];

const outbox = {
  enqueue: vi.fn(),
} as unknown as OutboxService;

const rules = {
  enforce: vi.fn().mockResolvedValue(undefined),
} as unknown as ConstructorParameters<typeof TransactionsService>[5];

const service = new TransactionsService(
  db,
  ledger,
  notifications,
  risk,
  outbox,
  rules,
);

const USER_ID = "dcfd4974-bcbf-4956-ac8d-b800e574add4";
const WALLET_ID = "f114fdaa-b0c2-4d40-b5ad-a2dd94805ab7";
const OTHER_WALLET_ID = "f3f330a7-e49d-4a76-9c1e-b5d533143f47";
const IDEMPOTENCY_KEY = "a0d457df-d208-4c60-85f0-5be883eb4066";

describe("TransactionsService input validation", () => {
  it("rejects a transfer between the same wallet", async () => {
    await expect(
      service.createTransfer(USER_ID, {
        fromWalletId: WALLET_ID,
        toWalletId: WALLET_ID,
        amount: "100.00",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a zero transfer amount", async () => {
    await expect(
      service.createTransfer(USER_ID, {
        fromWalletId: WALLET_ID,
        toWalletId: OTHER_WALLET_ID,
        amount: "0.00",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a zero deposit amount", async () => {
    await expect(
      service.createDeposit(USER_ID, {
        walletId: WALLET_ID,
        amount: "0",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a zero withdrawal amount", async () => {
    await expect(
      service.createWithdrawal(USER_ID, {
        walletId: WALLET_ID,
        amount: "0.00",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

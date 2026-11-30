export type TransactionType =
  | "TRANSFER"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "REVERSAL";

export type TransactionStatus =
  | "PENDING"
  | "COMPLETED"
  | "FAILED"
  | "REVERSED";

export interface TransactionResponse {
  id: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  feeAmount: string;
  currency: "IDR" | "USD";
  reference: string;
  fromWalletId: string | null;
  fromWalletName: string | null;
  toWalletId: string | null;
  toWalletName: string | null;
  description: string | null;
  originalTransactionId: string | null;
  reviewStatus: "UNREVIEWED" | "CLEARED" | "FLAGGED";
  createdAt: Date;
}

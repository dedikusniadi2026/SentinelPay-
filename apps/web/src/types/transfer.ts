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

export type ReviewStatus = "UNREVIEWED" | "CLEARED" | "FLAGGED";

export interface Transfer {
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
  reviewStatus: ReviewStatus;
  createdAt: string;
  userEmail?: string;
}

export type Transaction = Transfer;

export type TransferListResponse = Transfer[];

export interface TransactionListResponse {
  items: Transfer[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface TransactionQuery {
  type?: TransactionType;
  status?: TransactionStatus;
  direction?: "IN" | "OUT";
  walletId?: string;
  dateFrom?: string;
  dateTo?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

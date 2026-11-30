
export type WalletStatus =
  | "ACTIVE"
  | "FROZEN"
  | "CLOSED";

export interface Wallet {
  id: string;
  name: string;
  currency: "IDR" | "USD";
  balance: string;
  status: WalletStatus;
  createdAt: string;
  updatedAt: string;
}

export type WalletListResponse = Wallet[];

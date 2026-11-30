import { api } from "../../lib/api";
import type { Wallet, WalletListResponse } from "../../types/wallet";

export async function getWallets(): Promise<WalletListResponse> {
  const { data } = await api.get<WalletListResponse>("/wallets");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function getWallet(walletId: string): Promise<Wallet> {
  const { data } = await api.get<Wallet>(`/wallets/${walletId}`);

  if (!data || typeof data.id !== "string") {
    throw new Error("Invalid response from API");
  }

  return data;
}

export interface CreateWalletInput {
  name: string;
  currency: "IDR" | "USD";
}

export async function createWallet(
  input: CreateWalletInput,
): Promise<Wallet> {
  const { data } = await api.post<Wallet>("/wallets", input);

  return data;
}

export async function updateWalletName(
  walletId: string,
  name: string,
): Promise<Wallet> {
  const { data } = await api.patch<Wallet>(`/wallets/${walletId}`, {
    name,
  });

  return data;
}

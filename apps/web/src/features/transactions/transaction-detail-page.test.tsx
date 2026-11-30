import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useTransferMock = vi.hoisted(() => vi.fn());

vi.mock("./use-transfers", () => ({
  useTransfer: useTransferMock,
}));

vi.mock("../refunds/refund-api", () => ({
  useTransactionRefunds: () => ({
    refunds: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { TransactionDetailPage } from "./transaction-detail-page";
import type { Transfer } from "../../types/transfer";

const TRANSFER_ID = "30d457df-d208-4c60-85f0-5be883eb4066";
const FROM_ID = "f114fdaa-b0c2-4d40-b5ad-a2dd94805ab7";
const TO_ID = "f3f330a7-e49d-4a76-9c1e-b5d533143f47";

const transfer: Transfer = {
  id: TRANSFER_ID,
  type: "TRANSFER",
  fromWalletId: FROM_ID,
  toWalletId: TO_ID,
  fromWalletName: "Main Wallet",
  toWalletName: "Savings Wallet",
  amount: "250000.00",
  feeAmount: "0.00",
  reference: "TRF-30D457DF",
  description: null,
  originalTransactionId: null,
  reviewStatus: "UNREVIEWED",
  currency: "IDR",
  status: "COMPLETED",
  createdAt: "2026-11-05T02:22:15.614Z",
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/transactions/${TRANSFER_ID}`]}>
      <Routes>
        <Route
          path="/transactions/:transferId"
          element={<TransactionDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("TransactionDetailPage", () => {
  beforeEach(() => {
    useTransferMock.mockReset();
  });

  it("renders the receipt for a completed transfer", () => {
    useTransferMock.mockReturnValue({
      transfer,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByRole("heading", { name: "Transaction details" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Rp 250.000")).toBeInTheDocument();
    expect(screen.getByText("Main Wallet")).toBeInTheDocument();
    expect(screen.getByText("Savings Wallet")).toBeInTheDocument();
    expect(screen.getByText(TRANSFER_ID)).toBeInTheDocument();
    expect(screen.getByText("TRF-30D457DF")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /open wallet/i }),
    ).toHaveAttribute("href", `/wallets/${FROM_ID}`);
  });

  it("shows a safe error state when the transfer is not accessible", () => {
    useTransferMock.mockReturnValue({
      transfer: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByText("Unable to load this transaction"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });
});

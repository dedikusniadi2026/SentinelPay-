import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const useSavingsGoalsMock = vi.hoisted(() => vi.fn());
const useWalletsMock = vi.hoisted(() => vi.fn());
const contributeMock = vi.hoisted(() => vi.fn());
const withdrawMock = vi.hoisted(() => vi.fn());
const createMock = vi.hoisted(() => vi.fn());
const closeMock = vi.hoisted(() => vi.fn());

vi.mock("./savings-goals-api", () => ({
  useSavingsGoals: useSavingsGoalsMock,
  useCreateSavingsGoal: () => ({
    mutateAsync: createMock,
    isPending: false,
    error: null,
  }),
  useContributeToGoal: () => ({
    mutateAsync: contributeMock,
    isPending: false,
  }),
  useWithdrawFromGoal: () => ({
    mutateAsync: withdrawMock,
    isPending: false,
  }),
  useCloseSavingsGoal: () => ({
    mutate: closeMock,
    isPending: false,
    error: null,
  }),
}));

vi.mock("../wallets/use-wallets", () => ({
  useWallets: useWalletsMock,
}));

import { SavingsGoalsPage } from "./savings-goals-page";
import { ConfirmDialogProvider } from "../../components/ui/confirm-dialog";
import type { SavingsGoal } from "../../types/savings-goal";

const goal: SavingsGoal = {
  id: "7c245d0e-6e3b-4a0e-9c2b-6f5e1d7a8b90",
  walletId: "83a31cbb-2f6c-4a2b-8e2e-35a1f0b9c7d1",
  name: "Emergency fund",
  targetAmount: "1000000.00",
  currency: "IDR",
  targetDate: "2027-12-31",
  balance: "500000.00",
  status: "ACTIVE",
  createdAt: "2026-11-05T02:22:15.614Z",
  updatedAt: "2026-11-05T02:22:15.614Z",
};

function renderPage() {
  return render(
    <MemoryRouter>
      <ConfirmDialogProvider>
        <SavingsGoalsPage />
      </ConfirmDialogProvider>
    </MemoryRouter>,
  );
}

describe("SavingsGoalsPage", () => {
  beforeEach(() => {
    useSavingsGoalsMock.mockReset();
    useWalletsMock.mockReset();
    contributeMock.mockReset();
    withdrawMock.mockReset();
    createMock.mockReset();
    closeMock.mockReset();

    useWalletsMock.mockReturnValue({
      wallets: [
        {
          id: "f114fdaa-b0c2-4d40-b5ad-a2dd94805ab7",
          name: "Daily Wallet",
          currency: "IDR",
          balance: "900000.00",
          status: "ACTIVE",
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
        {
          id: goal.walletId,
          name: "Emergency fund",
          currency: "IDR",
          balance: "500000.00",
          status: "ACTIVE",
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("renders a goal with its live balance and progress", () => {
    useSavingsGoalsMock.mockReturnValue({
      goals: [goal],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByRole("heading", { name: "Savings goals" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Emergency fund")).toBeInTheDocument();

    const goalCard = screen.getByText("Emergency fund").closest("article");
    expect(goalCard).not.toBeNull();
    expect(
      within(goalCard as HTMLElement).getByText("Rp 500.000"),
    ).toBeInTheDocument();
    expect(
      within(goalCard as HTMLElement).getByText("of Rp 1.000.000"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Emergency fund progress" }),
    ).toHaveAttribute("aria-valuenow", "50");
  });

  it("shows the empty state until the first goal is created", () => {
    useSavingsGoalsMock.mockReturnValue({
      goals: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderPage();

    expect(screen.getByText("No savings goals yet")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Create your first goal" }),
    );

    expect(
      screen.getByRole("heading", { name: "Create a savings goal" }),
    ).toBeInTheDocument();
  });

  it("moves real money through the contribution form", async () => {
    vi.stubGlobal("crypto", {
      randomUUID: () => "9e107d9d-372b-4b7f-9b7a-4b4c1f8e9a01",
    });

    useSavingsGoalsMock.mockReturnValue({
      goals: [goal],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    contributeMock.mockResolvedValue(undefined);

    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Add money" }));

    const walletSelect = screen.getByLabelText("From wallet");

    expect(
      within(walletSelect).queryByRole("option", {
        name: /Emergency fund/,
      }),
    ).toBeNull();

    fireEvent.change(walletSelect, {
      target: { value: "f114fdaa-b0c2-4d40-b5ad-a2dd94805ab7" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "250000.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Move into goal" }));

    await waitFor(() => {
      expect(contributeMock).toHaveBeenCalledWith({
        goalId: goal.id,
        amount: "250000.00",
        walletId: "f114fdaa-b0c2-4d40-b5ad-a2dd94805ab7",
        idempotencyKey: "9e107d9d-372b-4b7f-9b7a-4b4c1f8e9a01",
      });
    });
  });
});

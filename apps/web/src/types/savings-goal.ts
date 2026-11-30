export type SavingsGoalStatus = "ACTIVE" | "ARCHIVED";

export interface SavingsGoal {
  id: string;
  walletId: string;
  name: string;
  targetAmount: string;
  currency: "IDR" | "USD";
  targetDate: string | null;
  balance: string;
  status: SavingsGoalStatus;
  createdAt: string;
  updatedAt: string;
}

export type SavingsGoalListResponse = SavingsGoal[];

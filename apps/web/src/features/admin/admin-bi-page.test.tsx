import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useBiOverviewMock = vi.hoisted(() => vi.fn());
const featureDisabledMock = vi.hoisted(() => vi.fn());

vi.mock("./admin-bi-api", () => ({
  useBiOverview: useBiOverviewMock,
  isFeatureDisabled: featureDisabledMock,
  downloadBiDataset: vi.fn(),
}));

const useAuthMock = vi.hoisted(() => vi.fn());

vi.mock("../auth/auth-context", () => ({
  useAuth: useAuthMock,
}));

import { I18nProvider } from "../../lib/i18n";
import type { BiOverview } from "./admin-bi-api";
import { AdminBiPage } from "./admin-bi-page";

const overview: BiOverview = {
  range: {
    from: "2026-10-08T00:00:00.000Z",
    to: "2026-11-06T04:30:00.000Z",
  },
  definitions: {
    operational: "Operational metrics are not accounting statements.",
    accounting: "Accounting figures come from posted journals.",
  },
  operational: {
    transactionActivity: [
      {
        day: "2026-11-05",
        type: "TRANSFER",
        currency: "USD",
        count: 4,
        completed: 3,
        failed: 1,
        volume: "37.00",
        fees: "0.00",
      },
    ],
    kpis: [
      {
        currency: "USD",
        completed: 3,
        failed: 1,
        pending: 0,
        reversed: 0,
        depositVolume: "100.00",
        withdrawalVolume: "0.00",
        transferVolume: "37.00",
        fees: "0.00",
        averageTicket: "34.00",
        successRate: 75,
      },
    ],
    customers: {
      newCustomers: 2,
      activeCustomers: 5,
      loggedInCustomers: 4,
    },
    customerSignupsByDay: [{ day: "2026-11-05", newCustomers: 2 }],
    fraud: {
      assessments: 6,
      highRisk: 1,
      flagged: 1,
      cleared: 5,
      pending: 0,
      averageScore: "34.50",
    },
    aml: { open: 1, criticalOpen: 0 },
    complianceCases: { open: 2, overdue: 1 },
    refunds: {
      total: 3,
      requested: 1,
      awaitingSecondApproval: 1,
      approved: 1,
      processed: 1,
      rejected: 0,
      expired: 0,
    },
    privacyRequests: {
      pending: 1,
      processing: 0,
      completed: 2,
      rejected: 0,
    },
    events: { pending: 4, failed: 0, deadLetter: 0 },
    webhookDeliveries: { delivered: 12, failed: 1, deadLetter: 0 },
    failedLogins: { failedLogins: 3 },
  },
  accounting: {
    trialBalance: [
      { currency: "USD", debits: "137.00", credits: "137.00", balanced: true },
    ],
    feeIncome: [{ currency: "USD", feeIncome: "2.50" }],
  },
  cache: { hit: true, ttlSeconds: 30 },
};

function renderPage() {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <AdminBiPage />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe("AdminBiPage", () => {
  beforeEach(() => {
    useBiOverviewMock.mockReset();
    featureDisabledMock.mockReset();
    useAuthMock.mockReset();

    useAuthMock.mockReturnValue({
      user: {
        id: "staff-1",
        email: "analyst@example.com",
        role: "FINANCE",
        status: "ACTIVE",
        email_verified_at: "2026-01-01T00:00:00.000Z",
        created_at: "2026-01-01T00:00:00.000Z",
        permissions: ["bi:read", "reports:export"],
      },
    });

    featureDisabledMock.mockReturnValue(false);
    useBiOverviewMock.mockReturnValue({
      overview,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  it("separates operational KPIs from ledger accounting figures", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Business intelligence" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Service cached result")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Transactional KPIs" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/75%/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Accounting · trial balance" }),
    ).toBeInTheDocument();

    const trialBalance = screen
      .getByRole("heading", { name: "Accounting · trial balance" })
      .closest("section") as HTMLElement;
    expect(within(trialBalance).getByText("Balanced")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Fee income · ledger" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$2.50")).toBeInTheDocument();
  });

  it("renders the feature-flag disabled state instead of empty analytics", () => {
    featureDisabledMock.mockReturnValue(true);
    useBiOverviewMock.mockReturnValue({
      overview: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: new Error("disabled"),
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByRole("heading", { name: "Analytics feature is disabled" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/bi\.advanced_analytics feature flag/),
    ).toBeInTheDocument();
  });
});

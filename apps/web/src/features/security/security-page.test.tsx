import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useSecurityEventsMock = vi.hoisted(() => vi.fn());
const useSessionsMock = vi.hoisted(() => vi.fn());
const useNotificationPreferencesMock = vi.hoisted(() => vi.fn());
const useUpdateNotificationPreferencesMock = vi.hoisted(() =>
  vi.fn().mockReturnValue({ isPending: false, mutate: vi.fn() }),
);

vi.mock("./security-api", () => ({
  useSecurityEvents: useSecurityEventsMock,
}));

vi.mock("./mfa-panel", () => ({
  MfaPanel: () => <div>Two-factor authentication panel</div>,
}));

vi.mock("./transaction-pin-panel", () => ({
  TransactionPinPanel: () => <div>Transaction PIN panel</div>,
}));

vi.mock("./devices-panel", () => ({
  DevicesPanel: () => <div>Trusted devices panel</div>,
}));

vi.mock("../profile/profile-api", () => ({
  useSessions: useSessionsMock,
  useUpdateProfile: () => ({ isPending: false, mutate: vi.fn() }),
}));

vi.mock("../profile/sessions-panel", () => ({
  SessionsPanel: () => <div>Active sessions panel</div>,
}));

vi.mock("../profile/password-panel", () => ({
  PasswordPanel: () => <div>Change password panel</div>,
}));

vi.mock("../notifications/use-notifications", () => ({
  useNotificationPreferences: useNotificationPreferencesMock,
  useUpdateNotificationPreferences: useUpdateNotificationPreferencesMock,
}));

vi.mock("../auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      email: "customer@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
      email_verified_at: "2026-01-02T00:00:00.000Z",
      created_at: "2026-01-01T00:00:00.000Z",
      permissions: [],
    },
  }),
}));

import { SecurityPage } from "./security-page";

const historyPage = {
  items: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      eventType: "LOGIN_SUCCESS",
      ipAddress: "203.0.113.10",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36",
      metadata: {},
      createdAt: "2026-11-05T03:00:00.000Z",
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      eventType: "PASSWORD_CHANGED",
      ipAddress: null,
      userAgent: null,
      metadata: {},
      createdAt: "2026-11-04T03:00:00.000Z",
    },
  ],
  page: 1,
  pageSize: 25,
  total: 2,
  totalPages: 1,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <SecurityPage />
    </MemoryRouter>,
  );
}

describe("SecurityPage", () => {
  beforeEach(() => {
    useSecurityEventsMock.mockReset();
    useSessionsMock.mockReset();
    useNotificationPreferencesMock.mockReset();

    useSessionsMock.mockReturnValue({
      sessions: [
        { id: "s1", revokedAt: null, current: true },
        { id: "s2", revokedAt: "2026-11-01T00:00:00.000Z", current: false },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    useNotificationPreferencesMock.mockReturnValue({
      preferences: {
        transferInApp: true,
        securityInApp: true,
        loginAlerts: true,
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
  });

  it("renders the security overview and recorded sign-in history", () => {
    useSecurityEventsMock.mockReturnValue({
      history: historyPage,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByRole("heading", { name: "Security Center" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Active sessions")).toBeInTheDocument();
    expect(screen.getByText("Successful sign-in")).toBeInTheDocument();
    expect(screen.getByText("Password changed")).toBeInTheDocument();
    expect(screen.getByText(/Chrome on Windows/)).toBeInTheDocument();
    expect(
      screen.getByText("Two-factor authentication panel"),
    ).toBeInTheDocument();
    expect(screen.getByText("Transaction PIN panel")).toBeInTheDocument();
    expect(screen.getByText("Trusted devices panel")).toBeInTheDocument();
    expect(screen.getByText("Change password panel")).toBeInTheDocument();
    expect(screen.getByText("Active sessions panel")).toBeInTheDocument();
  });

  it("shows an empty state when no security events exist", () => {
    useSecurityEventsMock.mockReturnValue({
      history: { ...historyPage, items: [], total: 0, totalPages: 1 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByText("No security events recorded yet."),
    ).toBeInTheDocument();
  });

  it("shows an error state when security history cannot be loaded", () => {
    useSecurityEventsMock.mockReturnValue({
      history: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });

    renderPage();

    expect(
      screen.getByText("Unable to load your security history."),
    ).toBeInTheDocument();
  });
});

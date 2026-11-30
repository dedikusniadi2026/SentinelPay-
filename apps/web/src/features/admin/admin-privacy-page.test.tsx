import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useAuthMock = vi.hoisted(() => vi.fn());
const summaryMock = vi.hoisted(() => vi.fn());
const requestsMock = vi.hoisted(() => vi.fn());
const retentionMock = vi.hoisted(() => vi.fn());
const accessLogsMock = vi.hoisted(() => vi.fn());
const decideMock = vi.hoisted(() => vi.fn());
const runRetentionMock = vi.hoisted(() => vi.fn());

vi.mock("../auth/auth-context", () => ({
  useAuth: useAuthMock,
}));

vi.mock("./admin-privacy-api", () => ({
  usePrivacySummary: summaryMock,
  useAdminPrivacyRequests: requestsMock,
  useRetentionPolicies: retentionMock,
  useAccessLogs: accessLogsMock,
  useDecideErasure: () => ({ mutateAsync: decideMock, isPending: false }),
  useRunRetention: () => ({ mutateAsync: runRetentionMock, isPending: false }),
}));

import { I18nProvider } from "../../lib/i18n";
import { AdminPrivacyPage } from "./admin-privacy-page";

const request = {
  id: "3f0a4a44-6f1f-4a54-9a4d-0f9d6d9b6c11",
  reference: "PRV-2026-0007",
  userId: "user-9",
  userEmail: "customer@example.com",
  requestType: "ERASURE" as const,
  status: "PENDING" as const,
  reason: "Remove marketing profile data",
  resolutionNote: null,
  processedBy: null,
  processedAt: null,
  createdAt: "2026-11-05T02:00:00.000Z",
  updatedAt: "2026-11-05T02:00:00.000Z",
};

function renderPage() {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <AdminPrivacyPage />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe("AdminPrivacyPage", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    summaryMock.mockReset();
    requestsMock.mockReset();
    retentionMock.mockReset();
    accessLogsMock.mockReset();
    decideMock.mockReset();
    runRetentionMock.mockReset();

    useAuthMock.mockReturnValue({
      user: {
        id: "staff-1",
        email: "privacy@example.com",
        role: "COMPLIANCE_MANAGER",
        status: "ACTIVE",
        email_verified_at: "2026-01-01T00:00:00.000Z",
        created_at: "2026-01-01T00:00:00.000Z",
        permissions: ["privacy:read", "privacy:manage"],
      },
    });

    summaryMock.mockReturnValue({
      summary: {
        pendingErasure: 1,
        pendingExport: 0,
        completedLast30Days: 2,
        accessEvents24h: 4,
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    requestsMock.mockReturnValue({
      items: [request],
      page: 1,
      total: 1,
      totalPages: 1,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    });

    retentionMock.mockReturnValue({
      policies: [
        {
          dataCategory: "NOTIFICATIONS",
          description: "In-app notifications",
          legalBasis: "Operational necessity",
          retentionDays: 180,
          action: "DELETE",
          enabled: true,
          lastRunAt: null,
          lastRunDeleted: null,
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    accessLogsMock.mockReturnValue({
      items: [
        {
          id: "log-1",
          actorUserId: "staff-1",
          actorRole: "COMPLIANCE_MANAGER",
          subjectUserId: "user-9",
          resource: "USER",
          action: "PRIVACY_EXPORT_CREATED",
          purpose: "Data subject request",
          recordCount: 12,
          metadata: null,
          created_at: "2026-11-05T02:30:00.000Z",
        },
      ],
      page: 1,
      total: 1,
      totalPages: 1,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
  });

  it("shows request counters, retention policies and access evidence", () => {
    renderPage();

    expect(screen.getByText("Pending erasure")).toBeInTheDocument();
    expect(screen.getByText("PRV-2026-0007")).toBeInTheDocument();
    expect(screen.getByText("NOTIFICATIONS")).toBeInTheDocument();
    expect(screen.getByText("PRIVACY_EXPORT_CREATED")).toBeInTheDocument();
  });

  it("requires a note and confirmation before processing erasure", async () => {
    decideMock.mockResolvedValue({});

    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Process" }));

    const panel = screen
      .getByRole("heading", { name: /PRV-2026-0007/ })
      .closest("div.pg-panel") as HTMLElement;
    const processButtons = within(panel).getAllByRole("button", {
      name: "Process",
    });
    const confirmButton = processButtons[processButtons.length - 1];
    expect(confirmButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Decision note"), {
      target: { value: "Identity verified via support ticket" },
    });
    fireEvent.click(
      screen.getByLabelText(
        /I confirm the requester identity was verified/i,
      ),
    );

    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(decideMock).toHaveBeenCalledWith({
        requestId: request.id,
        action: "PROCESS",
        note: "Identity verified via support ticket",
      });
    });
  });

  it("requires confirmation before executing retention", () => {
    renderPage();

    const runButton = screen.getByRole("button", {
      name: "Run retention now",
    });
    expect(runButton).toBeDisabled();

    fireEvent.click(
      screen.getByLabelText(
        /Confirm retention execution for enabled policies/i,
      ),
    );
    expect(runButton).toBeEnabled();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useConsentsMock = vi.hoisted(() => vi.fn());
const usePrivacyRequestsMock = vi.hoisted(() => vi.fn());
const recordConsentMock = vi.hoisted(() => vi.fn());
const erasureMock = vi.hoisted(() => vi.fn());
const exportMock = vi.hoisted(() => vi.fn());

vi.mock("./privacy-api", () => ({
  CONSENT_TYPES: [
    "TERMS_OF_SERVICE",
    "PRIVACY_POLICY",
    "MARKETING",
    "ANALYTICS",
    "DATA_SHARING",
  ],
  CONSENT_LABELS: {
    TERMS_OF_SERVICE: "Terms of service",
    PRIVACY_POLICY: "Privacy policy",
    MARKETING: "Marketing communication",
    ANALYTICS: "Product analytics",
    DATA_SHARING: "Data sharing with partners",
  },
  CURRENT_DOCUMENT_VERSION: "2026-11",
  downloadDataExport: exportMock,
  useConsents: useConsentsMock,
  usePrivacyRequests: usePrivacyRequestsMock,
  useRecordConsent: () => ({
    mutateAsync: recordConsentMock,
    isPending: false,
  }),
  useRequestErasure: () => ({
    mutateAsync: erasureMock,
    isPending: false,
  }),
}));

import { I18nProvider } from "../../lib/i18n";
import { PrivacyPage } from "./privacy-page";

function renderPage() {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe("PrivacyPage", () => {
  beforeEach(() => {
    useConsentsMock.mockReset();
    usePrivacyRequestsMock.mockReset();
    recordConsentMock.mockReset();
    erasureMock.mockReset();
    exportMock.mockReset();

    useConsentsMock.mockReturnValue({
      consents: [
        {
          consentType: "TERMS_OF_SERVICE",
          documentVersion: "2026-11",
          granted: true,
          createdAt: "2026-11-01T03:00:00.000Z",
        },
        {
          consentType: "MARKETING",
          documentVersion: "2026-11",
          granted: false,
          createdAt: "2026-11-02T03:00:00.000Z",
        },
      ],
      historyCount: 2,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    usePrivacyRequestsMock.mockReturnValue({
      items: [
        {
          id: "0d1c5c53-0d3d-4f5d-9b40-9aa4e4c7f8b1",
          reference: "PRV-2026-0001",
          userId: "user-1",
          requestType: "EXPORT",
          status: "COMPLETED",
          reason: "Download my data",
          resolutionNote: "Export generated",
          processedBy: "user-1",
          processedAt: "2026-11-03T04:00:00.000Z",
          createdAt: "2026-11-03T03:00:00.000Z",
          updatedAt: "2026-11-03T04:00:00.000Z",
        },
      ],
      page: 1,
      total: 1,
      totalPages: 1,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    });
  });

  it("shows recorded consent state and own privacy requests", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Privacy & Data" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Terms of service").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Granted")).toHaveLength(1);
    expect(screen.getByText("Withdrawn")).toBeInTheDocument();
    expect(screen.getByText("PRV-2026-0001")).toBeInTheDocument();
    expect(screen.getByText("Export generated")).toBeInTheDocument();
  });

  it("withdraws an optional consent", async () => {
    recordConsentMock.mockResolvedValue({});

    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));

    await waitFor(() => {
      expect(recordConsentMock).toHaveBeenCalledWith({
        consentType: "TERMS_OF_SERVICE",
        documentVersion: "2026-11",
        granted: false,
      });
    });
  });

  it("requires a reason and explicit confirmation before erasure", async () => {
    erasureMock.mockResolvedValue({});

    renderPage();

    const submit = screen.getByRole("button", { name: "Request erasure" });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Reason for erasure request"), {
      target: { value: "Please remove my marketing profile data" },
    });
    expect(submit).toBeDisabled();

    fireEvent.click(
      screen.getByLabelText(
        /I understand financial records are retained and that erasure cannot be undone/i,
      ),
    );

    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);

    await waitFor(() => {
      expect(erasureMock).toHaveBeenCalledWith(
        "Please remove my marketing profile data",
      );
    });
  });
});

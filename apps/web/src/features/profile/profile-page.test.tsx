import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateProfileMock = vi.hoisted(() => vi.fn());

vi.mock("./profile-api", () => ({
  useUpdateProfile: () => ({
    isPending: false,
    mutate: updateProfileMock,
  }),
  useRequestEmailVerification: () => ({
    isPending: false,
    mutate: vi.fn(),
  }),
}));

vi.mock("./password-panel", () => ({
  PasswordPanel: () => null,
}));

vi.mock("./sessions-panel", () => ({
  SessionsPanel: () => null,
}));

vi.mock("../auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      email: "customer@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
      email_verified_at: null,
      created_at: "2026-01-01T00:00:00.000Z",
      permissions: [],
    },
  }),
}));

import { ProfilePage } from "./profile-page";

describe("ProfilePage email change", () => {
  beforeEach(() => {
    updateProfileMock.mockReset();
  });

  function renderPage() {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );
  }

  it("requires the current password before submitting a new email", () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "next@example.com" },
    });
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Update email" })
        .closest("form") as HTMLFormElement,
    );

    expect(updateProfileMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Enter your current password to change your email address.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/current password/i), {
      target: { value: "correct-horse-battery" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Update email" }),
    );

    expect(updateProfileMock).toHaveBeenCalledWith(
      {
        email: "next@example.com",
        currentPassword: "correct-horse-battery",
      },
      expect.anything(),
    );
  });
});

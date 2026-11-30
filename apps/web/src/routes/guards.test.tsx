import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthUser } from "../types/auth";

const authState = vi.hoisted(() => ({
  user: null as AuthUser | null,
  isLoading: false,
}));

vi.mock("../features/auth/auth-context", () => ({
  useAuth: () => ({
    user: authState.user,
    isLoading: authState.isLoading,
    isAuthenticated: Boolean(authState.user),
  }),
}));

import { GuestRoute } from "./guest-route";
import { PermissionRoute } from "./permission-route";
import { ProtectedRoute } from "./protected-route";
import { RoleRoute } from "./role-route";

const adminUser: AuthUser = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.com",
  role: "ADMIN",
  status: "ACTIVE",
  email_verified_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  permissions: ["customers:read", "roles:manage"],
};

const regularUser: AuthUser = {
  ...adminUser,
  id: "22222222-2222-4222-8222-222222222222",
  email: "user@example.com",
  role: "CUSTOMER",
};

const superAdminUser: AuthUser = {
  ...adminUser,
  id: "33333333-3333-4333-8333-333333333333",
  email: "super@example.com",
  role: "SUPER_ADMIN",
};

const auditorUser: AuthUser = {
  ...adminUser,
  id: "44444444-4444-4444-8444-444444444444",
  email: "auditor@example.com",
  role: "AUDITOR",
  permissions: ["audit:read", "customers:read"],
};

function renderPrivateRoute() {
  return render(
    <MemoryRouter initialEntries={["/private"]}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/private" element={<div>Private area</div>} />
        </Route>
        <Route path="/login" element={<div>Login screen</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("route guards", () => {
  beforeEach(() => {
    authState.user = null;
    authState.isLoading = false;
  });

  it("redirects unauthenticated visitors to the login screen", () => {
    renderPrivateRoute();

    expect(screen.getByText("Login screen")).toBeInTheDocument();
    expect(screen.queryByText("Private area")).not.toBeInTheDocument();
  });

  it("renders the protected content for authenticated users", () => {
    authState.user = regularUser;

    renderPrivateRoute();

    expect(screen.getByText("Private area")).toBeInTheDocument();
  });

  it("shows the session check while authentication is loading", () => {
    authState.isLoading = true;

    renderPrivateRoute();

    expect(screen.getByText("Checking your session...")).toBeInTheDocument();
  });

  it("redirects authenticated users away from guest routes", () => {
    authState.user = regularUser;

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<div>Login screen</div>} />
          </Route>
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });

  it("allows admins into role-protected routes", () => {
    authState.user = adminUser;

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            element={<RoleRoute allowedRoles={["ADMIN", "SUPER_ADMIN"]} />}
          >
            <Route path="/admin" element={<div>Admin area</div>} />
          </Route>
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin area")).toBeInTheDocument();
  });

  it("allows super admins into role-protected routes", () => {
    authState.user = superAdminUser;

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            element={<RoleRoute allowedRoles={["ADMIN", "SUPER_ADMIN"]} />}
          >
            <Route path="/admin" element={<div>Admin area</div>} />
          </Route>
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin area")).toBeInTheDocument();
  });

  it("allows staff with the permission into a permission-protected route", () => {
    authState.user = auditorUser;

    render(
      <MemoryRouter initialEntries={["/admin/audit"]}>
        <Routes>
          <Route element={<PermissionRoute permission="audit:read" />}>
            <Route path="/admin/audit" element={<div>Audit area</div>} />
          </Route>
          <Route path="/admin" element={<div>Admin overview</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Audit area")).toBeInTheDocument();
  });

  it("redirects staff without the permission to the admin overview", () => {
    authState.user = auditorUser;

    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <Routes>
          <Route element={<PermissionRoute permission="customers:manage" />}>
            <Route path="/admin/users" element={<div>User controls</div>} />
          </Route>
          <Route path="/admin" element={<div>Admin overview</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin overview")).toBeInTheDocument();
    expect(screen.queryByText("User controls")).not.toBeInTheDocument();
  });

  it("redirects non-admins away from admin routes", () => {
    authState.user = regularUser;

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            element={<RoleRoute allowedRoles={["ADMIN", "SUPER_ADMIN"]} />}
          >
            <Route path="/admin" element={<div>Admin area</div>} />
          </Route>
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Admin area")).not.toBeInTheDocument();
  });
});

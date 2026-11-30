import { Navigate, Outlet } from "react-router";
import { useAuth } from "../features/auth/auth-context";
import { isStaffRole } from "../lib/permissions";

export function GuestRoute() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Checking your session...</p>
      </div>
    );
  }

  if (user) {
    return <Navigate to={isStaffRole(user.role) ? "/admin" : "/"} replace />;
  }

  return <Outlet />;
}
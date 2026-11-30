import { Navigate, Outlet } from "react-router";

import { useAuth } from "../features/auth/auth-context";
import { can } from "../lib/permissions";
import type { Permission } from "../types/auth";
import { UnauthorizedState } from "./unauthorized-state";

export function PermissionRoute({
  permission,
}: {
  permission: Permission;
}) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!can(user, permission)) {
    return <UnauthorizedState />;
  }

  return <Outlet />;
}
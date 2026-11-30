import { useAuth } from "../features/auth/auth-context";
import { DashboardLayout } from "../components/layout/DashboardLayout";

export function AppLayout() {
  const { user, logoutUser, isLoggingOut } = useAuth();

  return (
    <DashboardLayout
      onLogout={logoutUser}
      userName={user?.email ?? "User"}
      user={user}
      isLoggingOut={isLoggingOut}
    />
  );
}

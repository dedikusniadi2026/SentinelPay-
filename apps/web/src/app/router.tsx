import { createBrowserRouter } from "react-router";

import { DashboardPage } from "../features/dashboard/dashboard-page";
import { WalletsPage } from "../features/wallets/wallets-page";
import { WalletDetailPage } from "../features/wallets/wallet-detail-page";
import { TransfersPage } from "../features/transactions/transfers-page";
import { TransactionsPage } from "../features/transactions/transactions-page";
import { TransactionDetailPage } from "../features/transactions/transaction-detail-page";
import { NotificationsPage } from "../features/notifications/notifications-page";
import { ProfilePage } from "../features/profile/profile-page";
import { SecurityPage } from "../features/security/security-page";
import { SavingsGoalsPage } from "../features/savings-goals/savings-goals-page";
import { PaymentMethodsPage } from "../features/payment-methods/payment-methods-page";
import { TransferTemplatesPage } from "../features/transfer-templates/transfer-templates-page";
import { InsightsPage } from "../features/insights/insights-page";
import { KycPage } from "../features/kyc/kyc-page";
import { StatementsPage } from "../features/statements/statements-page";
import { PrivacyPage } from "../features/privacy/privacy-page";
import { SupportPage } from "../features/support/support-page";
import { HelpPage } from "../features/help/help-page";
import { NotFoundPage } from "../features/not-found/not-found-page";
import { AdminLayout } from "../features/admin/admin-layout";
import { AdminOverviewPage } from "../features/admin/admin-overview-page";
import { AdminUsersPage } from "../features/admin/admin-users-page";
import { AdminUserDetailPage } from "../features/admin/admin-user-detail-page";
import { AdminWalletsPage } from "../features/admin/admin-wallets-page";
import { AdminTransactionsPage } from "../features/admin/admin-transactions-page";
import { AdminTransactionDetailPage } from "../features/admin/admin-transaction-detail-page";
import { AdminAuditPage } from "../features/admin/admin-audit-page";
import { AdminSecurityPage } from "../features/admin/admin-security-page";
import { AdminReconciliationPage } from "../features/admin/admin-reconciliation-page";
import { AdminReportsPage } from "../features/admin/admin-reports-page";
import { AdminBiPage } from "../features/admin/admin-bi-page";
import { AdminPrivacyPage } from "../features/admin/admin-privacy-page";
import { AdminSystemPage } from "../features/admin/admin-system-page";
import { AdminSupportPage } from "../features/admin/admin-support-page";
import { AdminSupportDetailPage } from "../features/admin/admin-support-detail-page";
import { AdminRefundsPage } from "../features/admin/admin-refunds-page";
import { AdminRolesPage } from "../features/admin/admin-roles-page";
import { AdminFraudPage } from "../features/admin/admin-fraud-page";
import { AdminProfilePage } from "../features/admin/admin-profile-page";
import { AdminKycPage } from "../features/admin/admin-kyc-page";
import { AdminCompliancePage } from "../features/admin/admin-compliance-page";
import { AdminSettingsPage } from "../features/admin/admin-settings-page";
import { AdminOperationsPage } from "../features/admin/admin-operations-page";
import { AdminSettlementsPage } from "../features/admin/admin-settlements-page";
import { AdminSettlementDetailPage } from "../features/admin/admin-settlement-detail-page";
import { AdminRulesPage } from "../features/admin/admin-rules-page";
import { AdminRuleDetailPage } from "../features/admin/admin-rule-detail-page";
import { AdminConfigurationPage } from "../features/admin/admin-configuration-page";
import { AdminInfrastructurePage } from "../features/admin/admin-infrastructure-page";
import { AdminJobsPage } from "../features/admin/admin-jobs-page";
import { AdminIntegrationsPage } from "../features/admin/admin-integrations-page";
import { AdminIntegrationDetailPage } from "../features/admin/admin-integration-detail-page";
import { LoginPage } from "../features/auth/login-page";
import { RegisterPage } from "../features/auth/register-page";
import { ForgotPasswordPage } from "../features/auth/forgot-password-page";
import { ResetPasswordPage } from "../features/auth/reset-password-page";
import { VerifyEmailPage } from "../features/auth/verify-email-page";

import { GuestRoute } from "../routes/guest-route";
import { ProtectedRoute } from "../routes/protected-route";
import { PermissionRoute } from "../routes/permission-route";
import { RoleRoute } from "../routes/role-route";
import { STAFF_ROLES } from "../lib/permissions";
import { AppLayout } from "./app-layout";

export const router = createBrowserRouter([
  {
    path: "/verify-email",
    element: <VerifyEmailPage />,
  },
  {
    element: <GuestRoute />,
    children: [
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        path: "/register",
        element: <RegisterPage />,
      },
      {
        path: "/forgot-password",
        element: <ForgotPasswordPage />,
      },
      {
        path: "/reset-password",
        element: <ResetPasswordPage />,
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            element: <PermissionRoute permission="self:portal" />,
            children: [
              {
                path: "/",
                element: <DashboardPage />,
              },
              {
                path: "/wallets",
                element: <WalletsPage />,
              },
              {
                path: "/wallets/:walletId",
                element: <WalletDetailPage />,
              },
              {
                path: "/savings-goals",
                element: <SavingsGoalsPage />,
              },
              {
                path: "/transfers",
                element: <TransfersPage />,
              },
              {
                path: "/transactions",
                element: <TransactionsPage />,
              },
              {
                path: "/transactions/:transferId",
                element: <TransactionDetailPage />,
              },
              {
                path: "/payment-methods",
                element: <PaymentMethodsPage />,
              },
              {
                path: "/transfer-templates",
                element: <TransferTemplatesPage />,
              },
              {
                path: "/insights",
                element: <InsightsPage />,
              },
              {
                path: "/kyc",
                element: <KycPage />,
              },
              {
                path: "/statements",
                element: <StatementsPage />,
              },
              {
                path: "/privacy",
                element: <PrivacyPage />,
              },
              {
                path: "/notifications",
                element: <NotificationsPage />,
              },
              {
                path: "/profile",
                element: <ProfilePage />,
              },
              {
                path: "/security",
                element: <SecurityPage />,
              },
              {
                path: "/support",
                element: <SupportPage />,
              },
              {
                path: "/help",
                element: <HelpPage />,
              },
            ],
          },
          {
            element: (
              <RoleRoute allowedRoles={[...STAFF_ROLES]} />
            ),
            children: [
              {
                path: "/admin",
                element: <AdminLayout />,
                children: [
                  {
                    element: (
                      <PermissionRoute permission="reports:read" />
                    ),
                    children: [
                      { index: true, element: <AdminOverviewPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="roles:read" />
                    ),
                    children: [
                      { path: "roles", element: <AdminRolesPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="fraud:read" />
                    ),
                    children: [
                      { path: "fraud", element: <AdminFraudPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="kyc:read" />
                    ),
                    children: [
                      { path: "kyc", element: <AdminKycPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="compliance:read" />
                    ),
                    children: [
                      {
                        path: "compliance",
                        element: <AdminCompliancePage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="settings:read" />
                    ),
                    children: [
                      { path: "settings", element: <AdminSettingsPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="transactions:read" />
                    ),
                    children: [
                      {
                        path: "operations",
                        element: <AdminOperationsPage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="customers:read" />
                    ),
                    children: [
                      { path: "users", element: <AdminUsersPage /> },
                      {
                        path: "users/:userId",
                        element: <AdminUserDetailPage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="wallets:read" />
                    ),
                    children: [
                      { path: "wallets", element: <AdminWalletsPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="transactions:read" />
                    ),
                    children: [
                      {
                        path: "transfers",
                        element: (
                          <AdminTransactionsPage
                            title="Transfer monitoring"
                            description="Review transfer movements, filter by status and open a transaction for compliance review."
                            defaultType="TRANSFER"
                          />
                        ),
                      },
                      {
                        path: "transactions",
                        element: (
                          <AdminTransactionsPage
                            title="Transactions"
                            description="Every ledger movement across deposits, withdrawals, transfers and reversals."
                            emphasizeReview={false}
                          />
                        ),
                      },
                      {
                        path: "transactions/:transactionId",
                        element: <AdminTransactionDetailPage />,
                      },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="refunds:read" />,
                    children: [
                      { path: "refunds", element: <AdminRefundsPage /> },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="audit:read" />,
                    children: [
                      { path: "audit", element: <AdminAuditPage /> },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="security:read" />,
                    children: [
                      { path: "security", element: <AdminSecurityPage /> },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="reports:read" />,
                    children: [
                      {
                        path: "reports",
                        element: <AdminReportsPage />,
                      },
                      {
                        path: "reconciliation",
                        element: <AdminReconciliationPage />,
                      },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="bi:read" />,
                    children: [{ path: "bi", element: <AdminBiPage /> }],
                  },
                  {
                    element: <PermissionRoute permission="privacy:read" />,
                    children: [
                      { path: "privacy", element: <AdminPrivacyPage /> },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="system:read" />,
                    children: [
                      { path: "system", element: <AdminSystemPage /> },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="support:read" />,
                    children: [
                      { path: "support", element: <AdminSupportPage /> },
                      {
                        path: "support/:ticketId",
                        element: <AdminSupportDetailPage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="settlements:read" />
                    ),
                    children: [
                      {
                        path: "settlements",
                        element: <AdminSettlementsPage />,
                      },
                      {
                        path: "settlements/:settlementId",
                        element: <AdminSettlementDetailPage />,
                      },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="rules:read" />,
                    children: [
                      { path: "rules", element: <AdminRulesPage /> },
                      {
                        path: "rules/:ruleId",
                        element: <AdminRuleDetailPage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="infrastructure:read" />
                    ),
                    children: [
                      {
                        path: "infrastructure",
                        element: <AdminInfrastructurePage />,
                      },
                    ],
                  },
                  {
                    element: <PermissionRoute permission="jobs:read" />,
                    children: [
                      { path: "jobs", element: <AdminJobsPage /> },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="integrations:read" />
                    ),
                    children: [
                      {
                        path: "integrations",
                        element: <AdminIntegrationsPage />,
                      },
                      {
                        path: "integrations/:providerId",
                        element: <AdminIntegrationDetailPage />,
                      },
                    ],
                  },
                  {
                    element: (
                      <PermissionRoute permission="settings:read" />
                    ),
                    children: [
                      {
                        path: "configuration",
                        element: <AdminConfigurationPage />,
                      },
                    ],
                  },
                  { path: "profile", element: <AdminProfilePage /> },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
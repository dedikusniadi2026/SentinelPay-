import { describe, expect, it } from "vitest";

import type { AuthUser, Permission, UserRole } from "../../types/auth";
import {
  isNavItemActive,
  resolveBreadcrumbs,
  visibleNavGroups,
} from "./navigation";

function userWith(
  role: UserRole,
  permissions: Permission[],
): AuthUser {
  return {
    id: "user-1",
    email: "test@example.com",
    role,
    status: "ACTIVE",
    email_verified_at: "2026-01-01T00:00:00.000Z",
    created_at: "2026-01-01T00:00:00.000Z",
    permissions,
  };
}

const labels = (role: UserRole, permissions: Permission[]) =>
  visibleNavGroups(userWith(role, permissions)).map((group) => ({
    label: group.label,
    items: group.items.map((item) => item.label),
  }));

const items = (role: UserRole, permissions: Permission[]) =>
  labels(role, permissions).flatMap((group) => group.items);

describe("permission-aware navigation", () => {
  it("shows only the customer portal to customers", () => {
    const groups = labels("CUSTOMER", ["self:portal"]);

    expect(groups.map((group) => group.label)).toEqual([
      "Overview",
      "Money Management",
      "Personal",
    ]);
    expect(items("CUSTOMER", ["self:portal"])).toEqual(
      expect.arrayContaining([
        "Payment Methods",
        "Statements & Reports",
        "Privacy & Data",
      ]),
    );
  });

  it("hides every navigation group when the user has no permissions", () => {
    expect(visibleNavGroups(null)).toEqual([]);
    expect(labels("CUSTOMER", [])).toEqual([]);
  });

  it("gives support agents administration access without risk tools", () => {
    const permissions: Permission[] = [
      "customers:read",
      "transactions:read",
      "refunds:read",
      "refunds:request",
      "support:read",
      "support:manage",
      "reports:read",
    ];
    const navItems = items("SUPPORT_AGENT", permissions);

    expect(navItems).toContain("User Management");
    expect(navItems).toContain("Transfer Monitoring");
    expect(navItems).toContain("Refunds");
    expect(navItems).toContain("Support Desk");
    expect(navItems).not.toContain("Fraud & Risk Monitoring");
    expect(navItems).not.toContain("Roles & Permissions");
    expect(navItems).not.toContain("System Configuration");
  });

  it("gives risk analysts the fraud workspace", () => {
    const permissions: Permission[] = [
      "customers:read",
      "wallets:read",
      "transactions:read",
      "kyc:read",
      "fraud:read",
      "fraud:manage",
      "reports:read",
      "reports:export",
      "audit:read",
    ];
    const navItems = items("RISK_ANALYST", permissions);

    expect(navItems).toContain("Fraud & Risk Monitoring");
    expect(navItems).toContain("Audit Logs");
    expect(navItems).toContain("User Management");
    expect(navItems).not.toContain("Security Events");
    expect(navItems).not.toContain("System Configuration");
  });

  it("keeps administrator navigation complete", () => {
    const permissions: Permission[] = [
      "customers:read",
      "wallets:read",
      "transactions:read",
      "refunds:read",
      "audit:read",
      "security:read",
      "reports:read",
      "reports:export",
      "system:read",
      "settings:read",
      "support:read",
      "support:manage",
      "roles:read",
      "fraud:read",
      "kyc:read",
      "compliance:read",
      "settlements:read",
      "rules:read",
      "infrastructure:read",
      "jobs:read",
      "integrations:read",
    ];
    const navItems = items("SUPER_ADMIN", permissions);

    expect(navItems).toEqual(
      expect.arrayContaining([
        "User Management",
        "Identity Review",
        "Support Desk",
        "Wallet Management",
        "Transfer Monitoring",
        "Transactions",
        "Settlement & Reconciliation",
        "Financial Reports",
        "Fraud & Risk Monitoring",
        "Compliance Cases",
        "Transaction Rules & Limits",
        "Roles & Permissions",
        "Audit Logs",
        "Security Events",
        "Operations & Monitoring",
        "Infrastructure & Observability",
        "Background Jobs & Queues",
        "Bank & Payment Integrations",
        "System Configuration",
      ]),
    );
  });

  it("keeps legacy administration pages out of the sidebar", () => {
    const navItems = items("SUPER_ADMIN", [
      "reports:read",
      "bi:read",
      "privacy:read",
      "settings:read",
      "system:read",
    ]);

    expect(navItems).not.toContain("Business Intelligence");
    expect(navItems).not.toContain("Privacy & Retention");
    expect(navItems).not.toContain("Platform Settings");
    expect(navItems).not.toContain("System Health");
    expect(navItems).toContain("System Configuration");
  });
});

describe("breadcrumbs", () => {
  it("resolves nested customer routes", () => {
    expect(resolveBreadcrumbs("/")).toEqual(["Overview", "Dashboard"]);
    expect(resolveBreadcrumbs("/wallets")).toEqual([
      "Money Management",
      "My Wallets",
    ]);
    expect(resolveBreadcrumbs("/wallets/wallet-1")).toEqual([
      "Money Management",
      "My Wallets",
      "Details",
    ]);
    expect(resolveBreadcrumbs("/payment-methods")).toEqual([
      "Money Management",
      "Payment Methods",
    ]);
  });

  it("resolves administration routes", () => {
    expect(resolveBreadcrumbs("/admin/fraud")).toEqual([
      "Risk & Compliance",
      "Fraud & Risk Monitoring",
    ]);
    expect(resolveBreadcrumbs("/admin/roles")).toEqual([
      "Security & Governance",
      "Roles & Permissions",
    ]);
    expect(resolveBreadcrumbs("/admin/bi")).toEqual([
      "Financial Operations",
      "Business Intelligence",
    ]);
    expect(resolveBreadcrumbs("/admin/privacy")).toEqual([
      "Security & Governance",
      "Privacy & Retention",
    ]);
    expect(resolveBreadcrumbs("/admin/settlements/settlement-1")).toEqual([
      "Financial Operations",
      "Settlement & Reconciliation",
      "Details",
    ]);
    expect(resolveBreadcrumbs("/admin/jobs")).toEqual([
      "Platform Operations",
      "Background Jobs & Queues",
    ]);
    expect(resolveBreadcrumbs("/privacy")).toEqual([
      "Personal",
      "Privacy & Data",
    ]);
  });

  it("falls back for unknown routes", () => {
    expect(resolveBreadcrumbs("/unknown")).toEqual(["SentinelPay"]);
  });
});

describe("active navigation items", () => {
  const dashboard = visibleNavGroups(
    userWith("CUSTOMER", ["self:portal"]),
  )[0].items[0];

  it("matches exact routes for end items", () => {
    expect(isNavItemActive(dashboard, "/")).toBe(true);
    expect(isNavItemActive(dashboard, "/wallets")).toBe(false);
  });

  it("matches child routes for section items", () => {
    const wallets = visibleNavGroups(
      userWith("CUSTOMER", ["self:portal"]),
    )[1].items[0];

    expect(isNavItemActive(wallets, "/wallets")).toBe(true);
    expect(isNavItemActive(wallets, "/wallets/wallet-1")).toBe(true);
    expect(isNavItemActive(wallets, "/transfers")).toBe(false);
  });
});

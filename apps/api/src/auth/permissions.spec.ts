import { describe, expect, it } from "vitest";
import {
  ALL_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasPermission,
  isStaffRole,
  permissionsForRole,
} from "./permissions.js";

describe("permission matrix", () => {
  it("grants customers only the customer portal entitlement", () => {
    expect(permissionsForRole("CUSTOMER")).toEqual(["self:portal"]);
    expect(isStaffRole("CUSTOMER")).toBe(false);
  });

  it("treats every non-customer role as staff", () => {
    for (const role of ALL_ROLES.filter((role) => role !== "CUSTOMER")) {
      expect(isStaffRole(role)).toBe(true);
    }
  });

  it("gives SUPER_ADMIN the complete staff catalog", () => {
    expect([...ROLE_PERMISSIONS.SUPER_ADMIN].sort()).toEqual(
      PERMISSIONS.filter((permission) => permission !== "self:portal").sort(),
    );
  });

  it("keeps the customer portal entitlement off every staff role", () => {
    for (const role of ALL_ROLES.filter((role) => role !== "CUSTOMER")) {
      expect(hasPermission(role, "self:portal")).toBe(false);
    }
  });

  it("grants the enterprise roles least-privilege permissions", () => {
    expect(hasPermission("SUPPORT_AGENT", "customers:read")).toBe(true);
    expect(hasPermission("SUPPORT_AGENT", "wallets:read")).toBe(false);
    expect(hasPermission("SUPPORT_AGENT", "roles:manage")).toBe(false);

    expect(hasPermission("FINANCE_OFFICER", "wallets:manage")).toBe(true);
    expect(hasPermission("FINANCE_OFFICER", "fraud:read")).toBe(true);
    expect(hasPermission("FINANCE_OFFICER", "roles:read")).toBe(false);

    expect(hasPermission("RISK_ANALYST", "fraud:manage")).toBe(true);
    expect(hasPermission("RISK_ANALYST", "security:read")).toBe(false);
    expect(hasPermission("RISK_ANALYST", "roles:manage")).toBe(false);
  });

  it("keeps role management exclusive to SUPER_ADMIN", () => {
    for (const role of ALL_ROLES) {
      if (role === "SUPER_ADMIN") continue;
      expect(hasPermission(role, "roles:manage")).toBe(false);
    }
  });

  it("separates refund requesting from refund approval", () => {
    for (const role of ALL_ROLES) {
      if (role === "SUPER_ADMIN") continue;

      const canRequest = hasPermission(role, "refunds:request");
      const canApprove = hasPermission(role, "refunds:approve");

      expect(canRequest && canApprove).toBe(false);
    }
  });

  it("lets support raise refunds while finance approves them", () => {
    expect(hasPermission("SUPPORT", "refunds:request")).toBe(true);
    expect(hasPermission("SUPPORT", "refunds:approve")).toBe(false);
    expect(hasPermission("FINANCE", "refunds:approve")).toBe(true);
    expect(hasPermission("FINANCE", "refunds:request")).toBe(false);
  });

  it("lets operations process refunds but not approve them", () => {
    expect(hasPermission("OPERATIONS", "refunds:process")).toBe(true);
    expect(hasPermission("OPERATIONS", "refunds:approve")).toBe(false);
  });

  it("leaves administrators without refund approval", () => {
    expect(hasPermission("ADMIN", "refunds:approve")).toBe(false);
  });

  it("does not expose mutable permission arrays", () => {
    const permissions = permissionsForRole("AUDITOR");
    permissions.length = 0;

    expect(permissionsForRole("AUDITOR").length).toBeGreaterThan(0);
  });
});
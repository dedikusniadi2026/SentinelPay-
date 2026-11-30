import type { AuthUser, Permission, UserRole } from "../types/auth";

export const STAFF_ROLES: readonly UserRole[] = [
  "ADMIN",
  "SUPER_ADMIN",
  "SECURITY_ADMIN",
  "SUPPORT",
  "SUPPORT_AGENT",
  "SUPPORT_MANAGER",
  "FINANCE",
  "FINANCE_OFFICER",
  "FINANCE_MANAGER",
  "TREASURY",
  "OPERATIONS",
  "OPERATIONS_MANAGER",
  "COMPLIANCE",
  "COMPLIANCE_MANAGER",
  "FRAUD_ANALYST",
  "RISK_ANALYST",
  "RISK_MANAGER",
  "AUDITOR",
  "SYSTEM_ADMIN",
  "DEVELOPER",
];

export const ALL_ROLES: readonly UserRole[] = ["CUSTOMER", ...STAFF_ROLES];

export const roleLabels: Record<UserRole, string> = {
  CUSTOMER: "Customer",
  ADMIN: "Administrator",
  SUPER_ADMIN: "Super admin",
  SECURITY_ADMIN: "Security administrator",
  SUPPORT: "Customer support",
  SUPPORT_AGENT: "Support agent",
  SUPPORT_MANAGER: "Support manager",
  FINANCE: "Finance officer",
  FINANCE_OFFICER: "Finance officer",
  FINANCE_MANAGER: "Finance manager",
  TREASURY: "Treasury officer",
  OPERATIONS: "Operations officer",
  OPERATIONS_MANAGER: "Operations manager",
  COMPLIANCE: "Compliance officer",
  COMPLIANCE_MANAGER: "Compliance manager",
  FRAUD_ANALYST: "Fraud analyst",
  RISK_ANALYST: "Risk analyst",
  RISK_MANAGER: "Risk manager",
  AUDITOR: "Auditor",
  SYSTEM_ADMIN: "System administrator",
  DEVELOPER: "Developer / API operator",
};

// The server remains authoritative; this drives UI gating only.
export const roleLevel: Record<UserRole, number> = {
  CUSTOMER: 0,
  AUDITOR: 10,
  DEVELOPER: 15,
  SUPPORT: 20,
  SUPPORT_AGENT: 20,
  SUPPORT_MANAGER: 25,
  OPERATIONS: 30,
  OPERATIONS_MANAGER: 35,
  FINANCE: 40,
  FINANCE_OFFICER: 40,
  FINANCE_MANAGER: 45,
  TREASURY: 45,
  COMPLIANCE: 50,
  FRAUD_ANALYST: 50,
  COMPLIANCE_MANAGER: 55,
  RISK_ANALYST: 55,
  RISK_MANAGER: 55,
  SECURITY_ADMIN: 60,
  SYSTEM_ADMIN: 60,
  ADMIN: 70,
  SUPER_ADMIN: 100,
};

export function isStaffRole(role: UserRole | undefined): boolean {
  return role !== undefined && STAFF_ROLES.includes(role);
}

export function can(
  user: AuthUser | null | undefined,
  permission: Permission,
): boolean {
  return user?.permissions?.includes(permission) ?? false;
}
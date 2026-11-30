import type { Permission } from "./permissions.js";

export type UserRole =
  | "CUSTOMER"
  | "ADMIN"
  | "SUPER_ADMIN"
  | "SECURITY_ADMIN"
  | "SUPPORT"
  | "SUPPORT_AGENT"
  | "SUPPORT_MANAGER"
  | "FINANCE"
  | "FINANCE_OFFICER"
  | "FINANCE_MANAGER"
  | "TREASURY"
  | "OPERATIONS"
  | "OPERATIONS_MANAGER"
  | "COMPLIANCE"
  | "COMPLIANCE_MANAGER"
  | "FRAUD_ANALYST"
  | "RISK_ANALYST"
  | "RISK_MANAGER"
  | "AUDITOR"
  | "SYSTEM_ADMIN"
  | "DEVELOPER";

export type UserStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  email_verified_at: Date | null;
  created_at: Date;
  permissions: Permission[];
}
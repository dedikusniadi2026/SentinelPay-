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

export type Permission =
  | "self:portal"
  | "customers:read"
  | "customers:manage"
  | "wallets:read"
  | "wallets:manage"
  | "transactions:read"
  | "transactions:manage"
  | "refunds:read"
  | "refunds:request"
  | "refunds:approve"
  | "refunds:process"
  | "kyc:read"
  | "kyc:review"
  | "fraud:read"
  | "fraud:manage"
  | "compliance:read"
  | "compliance:manage"
  | "support:read"
  | "support:manage"
  | "reports:read"
  | "reports:export"
  | "audit:read"
  | "security:read"
  | "security:manage"
  | "sessions:manage"
  | "system:read"
  | "system:manage"
  | "settings:read"
  | "settings:manage"
  | "roles:read"
  | "roles:manage"
  | "api:manage"
  | "privacy:read"
  | "privacy:manage"
  | "events:read"
  | "events:manage"
  | "bi:read"
  | "governance:read"
  | "governance:manage"
  | "releases:read"
  | "releases:manage"
  | "webhooks:read"
  | "webhooks:manage"
  | "settlements:read"
  | "settlements:reconcile"
  | "rules:read"
  | "rules:manage"
  | "infrastructure:read"
  | "jobs:read"
  | "jobs:retry"
  | "integrations:read"
  | "integrations:manage"
  | "system:configure";

export type UserStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  email_verified_at: string | null;
  created_at: string;
  permissions?: Permission[];
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface AuthMeResponse {
  user: AuthUser;
}
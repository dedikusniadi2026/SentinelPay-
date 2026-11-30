-- Expand the role vocabulary for granular staff access control.
-- Customer-facing roles stay unchanged; staff roles map to permissions in
-- apps/api/src/auth/permissions.ts and are enforced server-side.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN (
        'CUSTOMER',
        'ADMIN',
        'SUPER_ADMIN',
        'SECURITY_ADMIN',
        'SUPPORT',
        'SUPPORT_MANAGER',
        'FINANCE',
        'FINANCE_MANAGER',
        'TREASURY',
        'OPERATIONS',
        'OPERATIONS_MANAGER',
        'COMPLIANCE',
        'COMPLIANCE_MANAGER',
        'FRAUD_ANALYST',
        'RISK_MANAGER',
        'AUDITOR',
        'SYSTEM_ADMIN',
        'DEVELOPER'
    ));

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
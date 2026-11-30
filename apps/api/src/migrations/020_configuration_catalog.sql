-- Additional allow-listed configuration entries used by the admin console.
-- Values remain JSONB in system_settings; no environment variable is ever
-- modified by the application. Entries marked advisory in the API catalog are
-- stored administrative references and are not read by the transaction
-- runtime.

INSERT INTO system_settings (key, value, category)
VALUES
    ('platform.display_name', '"SentinelPay"'::jsonb, 'GENERAL'),
    ('platform.support_phone', '""'::jsonb, 'GENERAL'),
    ('session.idle_timeout_minutes', '30'::jsonb, 'SESSION'),
    ('session.absolute_timeout_hours', '12'::jsonb, 'SESSION'),
    ('notifications.email_enabled', 'true'::jsonb, 'NOTIFICATIONS'),
    ('notifications.security_alerts', 'true'::jsonb, 'NOTIFICATIONS'),
    ('operations.maintenance_mode', 'false'::jsonb, 'OPERATIONS'),
    ('integrations.webhook_timeout_seconds', '10'::jsonb, 'INTEGRATIONS'),
    ('integrations.settlement_provider_code', '"LEDGER_SANDBOX"'::jsonb, 'INTEGRATIONS')
ON CONFLICT (key) DO NOTHING;

UPDATE system_settings
SET category = CASE
    WHEN key LIKE 'refund.%' THEN 'OPERATIONS'
    WHEN key LIKE 'risk.%' THEN 'SECURITY'
    WHEN key = 'support.contact_email' THEN 'NOTIFICATIONS'
    WHEN key = 'platform.maintenance_notice' THEN 'OPERATIONS'
    ELSE category
END
WHERE category = 'GENERAL';

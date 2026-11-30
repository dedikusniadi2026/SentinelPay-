-- Registration inserts users without an explicit role, so the column default
-- must match the role vocabulary introduced in 006.
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'CUSTOMER';

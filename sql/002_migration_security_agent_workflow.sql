-- Diamond Memorial Care Plans, Inc.
-- Migration SQL: Security Upgrades, Public Lookup Rate-Limiting, Agent Module & Audit Trail
-- Run AFTER 001_schema.sql

-- 1. Extend payment_status_enum outside transaction so new enum values are committed before index creation
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'Pending';
ALTER TYPE payment_status_enum ADD VALUE IF NOT EXISTS 'Rejected';

BEGIN;

-- 2. Upgrade admin.password_hash to VARCHAR(255) for bcrypt hashes
ALTER TABLE admin
    ALTER COLUMN password_hash TYPE VARCHAR(255);

-- 3. Add agent login credentials
ALTER TABLE agent
    ADD COLUMN IF NOT EXISTS username VARCHAR(80),
    ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_agent_username'
    ) THEN
        ALTER TABLE agent ADD CONSTRAINT uq_agent_username UNIQUE (username);
    END IF;
END $$;

-- 4. Update remittance to track expected vs actual cash received
ALTER TABLE remittance
    ADD COLUMN IF NOT EXISTS expected_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

-- 5. Update payment for agent collection -> admin acceptance/rejection workflow
ALTER TABLE payment
    ALTER COLUMN admin_id DROP NOT NULL;

ALTER TABLE payment
    ADD COLUMN IF NOT EXISTS collected_by_agent_id INT NULL REFERENCES agent(agent_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS rejection_reason VARCHAR(100) NULL,
    ADD COLUMN IF NOT EXISTS note TEXT NULL,
    ADD COLUMN IF NOT EXISTS date_recorded TIMESTAMP NULL;

-- Backfill date_recorded for existing Paid rows
UPDATE payment
SET date_recorded = COALESCE(date_recorded, created_at)
WHERE status = 'Paid' AND date_recorded IS NULL;

-- Prevent duplicate Paid or Pending payments for the same plan holder and month
-- (Rejected payments do not block re-collection)
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_holder_month_active
    ON payment (planholder_id, month_covered)
    WHERE status IN ('Paid', 'Pending');

CREATE INDEX IF NOT EXISTS idx_payment_status_agent
    ON payment (status, collected_by_agent_id);

-- 6. Public lookup rate-limiting & tracking table
CREATE TABLE IF NOT EXISTS lookup_attempt (
    id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    planholder_id   INT NULL REFERENCES plan_holder(planholder_id) ON DELETE SET NULL,
    ip_address      VARCHAR(45) NOT NULL,
    attempted_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    success         BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_lookup_attempt_rate
    ON lookup_attempt (planholder_id, ip_address, attempted_at DESC);

-- 7. Notifications table (Admin & Agent)
CREATE TABLE IF NOT EXISTS notification (
    notification_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recipient_role  VARCHAR(20) NOT NULL CHECK (recipient_role IN ('admin', 'agent')),
    recipient_id    INT NULL,
    type            VARCHAR(50) NOT NULL,
    message         TEXT NOT NULL,
    reference_id    INT NULL,
    is_read         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notification_recipient
    ON notification (recipient_role, recipient_id, is_read, created_at DESC);

-- 8. Audit log table
CREATE TABLE IF NOT EXISTS audit_log (
    audit_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_type       VARCHAR(20) NOT NULL CHECK (user_type IN ('admin', 'agent', 'public')),
    user_id         INT NULL,
    action          VARCHAR(80) NOT NULL,
    target_table    VARCHAR(60) NOT NULL DEFAULT '',
    target_id       VARCHAR(60) NOT NULL DEFAULT '',
    details_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip_address      VARCHAR(45) NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_audit_log_time
    ON audit_log (timestamp DESC);

COMMIT;

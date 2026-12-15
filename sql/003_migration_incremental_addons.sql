-- Diamond Memorial Care Plans, Inc.
-- Incremental Add-ons Migration (Additive & Backward-Compatible)
-- Run AFTER 001_schema.sql and 002_migration_security_agent_workflow.sql

BEGIN;

-- 1. Plan Holder ID (PH-0001) + Spot Cash snapshot
ALTER TABLE plan_holder
    ADD COLUMN IF NOT EXISTS plan_holder_code VARCHAR(20),
    ADD COLUMN IF NOT EXISTS spot_cash_snapshot NUMERIC(12, 2) NULL;

UPDATE plan_holder
SET plan_holder_code = 'PH-' || LPAD(planholder_id::text, 4, '0')
WHERE plan_holder_code IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_plan_holder_code'
    ) THEN
        ALTER TABLE plan_holder ADD CONSTRAINT uq_plan_holder_code UNIQUE (plan_holder_code);
    END IF;
END $$;

-- 2. Plans: Spot Cash, Archive flag, and Detailed Benefits
ALTER TABLE plan_category
    ADD COLUMN IF NOT EXISTS spot_cash NUMERIC(12, 2) NULL,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS plan_benefit (
    benefit_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_id      INT NOT NULL REFERENCES plan_category(plan_id) ON DELETE CASCADE,
    title        VARCHAR(120) NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    sort_order   INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_plan_benefit_plan
    ON plan_benefit (plan_id, sort_order, benefit_id);

-- 3. Agent Management: ensure existing agents default to ACTIVE
UPDATE agent
SET is_active = TRUE
WHERE is_active IS NULL;

-- 4. Seed default detailed benefits for existing plans that have none yet
INSERT INTO plan_benefit (plan_id, title, description, sort_order)
SELECT p.plan_id, b.title, b.description, b.sort_order
FROM plan_category p
JOIN (
    VALUES
        ('GLORY', 'Casket & Embalming Service', 'Standard metal casket with professional embalming and cosmetic preparation.', 0),
        ('GLORY', 'Viewing & Wake Setup', '5-day chapel or home viewing setup with floral arrangement, lighting, and vigil candles.', 1),
        ('GLORY', 'Hearse & Burial Assistance', 'Ceremonial hearse transport from viewing venue to the cemetery within the service area.', 2),
        ('GLORY', 'Grocery Assistance (₱5,000)', 'One-time ₱5,000 grocery pack support provided to the family during the wake.', 3),
        ('GLORY', 'Memorial Service Coverage (₱55,000)', 'Full memorial package valued at ₱55,000 upon completion of the contestability period.', 4),

        ('STANDARD', 'Junior Elegance Casket', 'Upgraded semi-elegant metal casket with full interior lining and professional embalming.', 0),
        ('STANDARD', 'Extended Viewing & Chapel Setup', '7-day viewing arrangement with floral tribute, guest register, and tarpaulin banner.', 1),
        ('STANDARD', 'Hearse & Escort Service', 'Ceremonial hearse and family coordination from wake to burial site.', 2),
        ('STANDARD', 'Grocery Assistance (₱5,000)', '₱5,000 grocery assistance package delivered to the designated beneficiary.', 3),
        ('STANDARD', 'Memorial Service Coverage (₱65,000)', 'Memorial package valued at ₱65,000 with transferable plan option.', 4),

        ('SAFE', 'Premier Metal Casket', 'Full-glass top metal casket with premium interior and complete restorative embalming.', 0),
        ('SAFE', 'Full Chapel & Floral Package', '7-day air-conditioned chapel or upgraded home setup with fresh floral arrangements.', 1),
        ('SAFE', 'Hearse & Documentation Support', 'Ceremonial hearse transport plus assistance with burial permit and death certificate filing.', 2),
        ('SAFE', 'Grocery Assistance (₱5,000)', '₱5,000 grocery pack support for the bereaved family.', 3),
        ('SAFE', 'Memorial Service Coverage (₱75,000)', 'Comprehensive memorial care worth ₱75,000 with 7-year accelerated payment term.', 4),

        ('HOLIDAY CARE', 'Deluxe Metal Casket', 'Deluxe metal casket with full embalming and viewing preparation.', 0),
        ('HOLIDAY CARE', 'Viewing & Wake Arrangement', '7-day wake setup with lighting, floral stand, and vigil equipment.', 1),
        ('HOLIDAY CARE', 'Hearse & Transfer Service', 'Ceremonial hearse transport to the burial site.', 2),
        ('HOLIDAY CARE', 'Enhanced Grocery Assistance (₱7,500)', 'Increased ₱7,500 grocery assistance package for the family.', 3),
        ('HOLIDAY CARE', 'Memorial Service Coverage (₱68,000)', 'Memorial care package valued at ₱68,000.', 4)
) AS b(plan_name, title, description, sort_order)
    ON UPPER(p.plan_name) = b.plan_name
WHERE NOT EXISTS (
    SELECT 1 FROM plan_benefit pb WHERE pb.plan_id = p.plan_id
);

COMMIT;

-- NULL distinguishes historical records from a confirmed 1.00 membership rate.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS membership_discount NUMERIC(4,2);
ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS membership_level SMALLINT;
-- Historical rows stay NULL. Enforce new writes without scanning retained usage
-- history while holding the schema lock during a candidate startup.
DO $membership$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='usage_logs'::regclass AND conname='usage_logs_membership_discount_check') THEN
        ALTER TABLE usage_logs ADD CONSTRAINT usage_logs_membership_discount_check
            CHECK (membership_discount > 0 AND membership_discount <= 1) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='usage_logs'::regclass AND conname='usage_logs_membership_level_check') THEN
        ALTER TABLE usage_logs ADD CONSTRAINT usage_logs_membership_level_check
            CHECK (membership_level >= 0 AND membership_level <= 5) NOT VALID;
    END IF;
END $membership$;
ALTER TABLE batch_image_jobs ADD COLUMN IF NOT EXISTS membership_discount NUMERIC(4,2);
ALTER TABLE batch_image_jobs ADD COLUMN IF NOT EXISTS membership_level SMALLINT;

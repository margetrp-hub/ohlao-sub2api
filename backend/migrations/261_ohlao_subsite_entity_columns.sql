-- 现有主体表增量挂接分站归属与分销底价字段（无默认值回填锁表，5s lock_timeout 保护）
SET LOCAL lock_timeout = '5s';

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE SET NULL;

ALTER TABLE groups
    ADD COLUMN IF NOT EXISTS subsite_distributable BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE groups
    ADD COLUMN IF NOT EXISTS subsite_min_rate_multiplier NUMERIC(12,6) NULL
        CHECK (subsite_min_rate_multiplier IS NULL OR subsite_min_rate_multiplier > 0);

ALTER TABLE announcements
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE CASCADE;

ALTER TABLE payment_orders
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE SET NULL;

ALTER TABLE redeem_codes
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE SET NULL;

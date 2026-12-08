-- 统一积分权益发放：支持积分直兑与转盘抽奖发放专属订阅分组小时通行证
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
    c_name text;
BEGIN
    FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'user_points_redemptions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ~* 'reward_usd\s*>\s*0'
    LOOP
        EXECUTE format('ALTER TABLE user_points_redemptions DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;
END $$;

ALTER TABLE user_points_redemptions
    ADD COLUMN IF NOT EXISTS kind VARCHAR(32) NOT NULL DEFAULT 'balance',
    ADD COLUMN IF NOT EXISTS group_id BIGINT,
    ADD COLUMN IF NOT EXISTS duration_hours INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS granted_expires_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'user_points_redemptions'::regclass
          AND conname = 'chk_user_points_redemptions_reward_usd_nonneg'
    ) THEN
        ALTER TABLE user_points_redemptions
            ADD CONSTRAINT chk_user_points_redemptions_reward_usd_nonneg CHECK (reward_usd >= 0);
    END IF;
END $$;

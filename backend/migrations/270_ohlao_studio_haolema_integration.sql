-- Studio & 薅乐马深度并入：分站功能授权开关、消费自动返积分增量账本与扭蛋抽奖审计表
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 1. 分站授权与一键启停开关（总站先授权 allow_*，分站站长再自行开关 *_enabled）
ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS allow_studio BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS studio_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS allow_game BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS game_enabled BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. API / 生图消费自动返积分增量账本（1 积分 = 1,000,000 微积分，避免小数精度丢失与热路径锁竞争）
CREATE TABLE IF NOT EXISTS user_points_consumption_accrual (
    user_id BIGINT PRIMARY KEY REFERENCES users(id),
    pending_micros BIGINT NOT NULL DEFAULT 0 CHECK (pending_micros >= 0),
    total_rewarded_points BIGINT NOT NULL DEFAULT 0 CHECK (total_rewarded_points >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION ohlao_accrue_consumption_points() RETURNS TRIGGER AS $$
DECLARE
    rate_raw TEXT;
    rate_val NUMERIC := 0;
BEGIN
    SELECT COALESCE((SELECT value FROM settings WHERE key = 'points_consumption_rate_per_usd'), '0')
    INTO rate_raw;
    rate_raw := btrim(rate_raw);
    IF rate_raw ~ '^[0-9]+(\.[0-9]+)?$' THEN
        rate_val := rate_raw::NUMERIC;
    ELSE
        rate_val := 0;
    END IF;

    IF rate_val <= 0 OR rate_val > 100000 THEN
        RETURN NULL;
    END IF;

    INSERT INTO user_points_consumption_accrual (user_id, pending_micros, updated_at)
    SELECT
        e.user_id,
        ROUND(SUM(e.amount) * rate_val * 1000000)::BIGINT AS delta_micros,
        NOW()
    FROM new_entries e
    WHERE e.amount > 0
    GROUP BY e.user_id
    HAVING ROUND(SUM(e.amount) * rate_val * 1000000)::BIGINT > 0
    ORDER BY e.user_id
    ON CONFLICT (user_id) DO UPDATE SET
        pending_micros = user_points_consumption_accrual.pending_micros + EXCLUDED.pending_micros,
        updated_at = NOW();

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ohlao_consumption_points_accrual ON user_consumption_entries;
CREATE TRIGGER ohlao_consumption_points_accrual
AFTER INSERT ON user_consumption_entries
REFERENCING NEW TABLE AS new_entries
FOR EACH STATEMENT
EXECUTE FUNCTION ohlao_accrue_consumption_points();

-- 3. 幸运扭蛋机抽奖审计表
CREATE TABLE IF NOT EXISTS user_lottery_draws (
    id VARCHAR(80) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    subsite_id BIGINT,
    draw_count INT NOT NULL CHECK (draw_count BETWEEN 1 AND 10),
    cost_points BIGINT NOT NULL CHECK (cost_points >= 0),
    reward_usd NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (reward_usd >= 0),
    reward_points BIGINT NOT NULL DEFAULT 0 CHECK (reward_points >= 0),
    results_json JSONB NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_lottery_draws_user_day
    ON user_lottery_draws (user_id, day, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_lottery_draws_day
    ON user_lottery_draws (day);
CREATE INDEX IF NOT EXISTS idx_user_lottery_draws_created
    ON user_lottery_draws (created_at DESC);

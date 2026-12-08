-- OL.1.22: 分站全链路财务安全加固（自动跟价模式、消费返积分跨站隔离、自营服务费独立账本列）
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 1. 分站分组配置新增自动跟价模式（fixed / markup_percent / markup_delta）
ALTER TABLE subsite_group_configs
    ADD COLUMN IF NOT EXISTS pricing_mode VARCHAR(20) NOT NULL DEFAULT 'fixed',
    ADD COLUMN IF NOT EXISTS markup_value NUMERIC(12,6) NOT NULL DEFAULT 0;

ALTER TABLE subsite_group_configs
    DROP CONSTRAINT IF EXISTS chk_subsite_group_configs_pricing_mode;
ALTER TABLE subsite_group_configs
    ADD CONSTRAINT chk_subsite_group_configs_pricing_mode
    CHECK (pricing_mode IN ('fixed', 'markup_percent', 'markup_delta'));

ALTER TABLE subsite_group_configs
    DROP CONSTRAINT IF EXISTS chk_subsite_group_configs_markup_value;
ALTER TABLE subsite_group_configs
    ADD CONSTRAINT chk_subsite_group_configs_markup_value
    CHECK (markup_value >= 0);

-- 2. 分站支持主站涨价时对固定价分组自动按原差价顺延上调，防止站长利润静默归零
ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS auto_follow_main_price_increase BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. 分站钱包独立记录自营赠金服务费累计额，避免污染 total_withdrawn（已提现总额）
ALTER TABLE subsite_wallets
    ADD COLUMN IF NOT EXISTS total_service_fees NUMERIC(20,8) NOT NULL DEFAULT 0;

ALTER TABLE subsite_wallets
    DROP CONSTRAINT IF EXISTS chk_subsite_wallets_total_service_fees_nonneg;
ALTER TABLE subsite_wallets
    ADD CONSTRAINT chk_subsite_wallets_total_service_fees_nonneg
    CHECK (total_service_fees >= 0);

-- 4. 修复消费自动返积分触发器（P0-8）：隔离分站下级用户与活跃分站站长，防止自营/高溢价消费循环套利主站积分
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
    JOIN users u ON u.id = e.user_id AND u.deleted_at IS NULL
    WHERE e.amount > 0
      AND u.subsite_id IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM subsites s
          WHERE s.owner_user_id = u.id AND s.status = 'active'
      )
    GROUP BY e.user_id
    HAVING ROUND(SUM(e.amount) * rate_val * 1000000)::BIGINT > 0
    ORDER BY e.user_id
    ON CONFLICT (user_id) DO UPDATE SET
        pending_micros = user_points_consumption_accrual.pending_micros + EXCLUDED.pending_micros,
        updated_at = NOW();

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

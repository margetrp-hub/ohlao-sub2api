-- 单分站独立拿货底价折扣率（L1=1.00 / L2=0.97 / L3=0.94）与财务原子/幂等护栏
SET LOCAL lock_timeout = '5s';

ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS discount_rate NUMERIC(6,4) NOT NULL DEFAULT 1.0000;

ALTER TABLE subsites
    DROP CONSTRAINT IF EXISTS chk_subsites_discount_rate;
ALTER TABLE subsites
    ADD CONSTRAINT chk_subsites_discount_rate
    CHECK (discount_rate >= 0.5000 AND discount_rate <= 1.0000);

-- 补齐企业团队建团申请 pending 状态唯一部分索引（对齐 uq_subsite_applications_pending_user，防并发双击双扣费）
WITH ranked_pending AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id ASC) AS rn
    FROM enterprise_team_applications
    WHERE status = 'pending'
)
UPDATE enterprise_team_applications
SET status = 'rejected',
    review_note = 'duplicate pending application auto-closed by migration 267',
    updated_at = NOW()
WHERE id IN (SELECT id FROM ranked_pending WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_enterprise_team_apps_pending_user
    ON enterprise_team_applications (user_id)
    WHERE status = 'pending';

-- 分站充值订单汇总幂等认领表（防重试重复累加 subsite_usage_hourly / subsite_usage_daily.recharge_amount）
CREATE TABLE IF NOT EXISTS subsite_order_stats_claims (
    order_id BIGINT PRIMARY KEY,
    subsite_id BIGINT NOT NULL,
    amount NUMERIC(20,8) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

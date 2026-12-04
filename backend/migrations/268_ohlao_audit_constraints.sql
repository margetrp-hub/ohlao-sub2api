-- 补齐安全审计发现的数据库级非负与业务约束（幂等执行，先清理历史负值避免碰撞）
SET LOCAL lock_timeout = '5s';

UPDATE subsites
SET ticket_min_balance = 0
WHERE ticket_min_balance < 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_subsites_ticket_min_balance_nonneg'
    ) THEN
        ALTER TABLE subsites
            ADD CONSTRAINT chk_subsites_ticket_min_balance_nonneg
            CHECK (ticket_min_balance >= 0);
    END IF;
END $$;

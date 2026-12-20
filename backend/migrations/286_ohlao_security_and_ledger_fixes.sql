-- 安全审计与账本精度修复：
-- 1. enterprise_team_members.status 支持 'invited' 状态，防止未经目标用户同意的强制拉入（需成员接受邀请才激活）
-- 2. subsite_commission_ledger 新增 absorbed_amount 字段，精确记录跨用户/管理员冻结扣回的部分吸收额度，避免剩余冻结佣金永久卡死或提前解冻
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    con_name TEXT;
BEGIN
    FOR con_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'enterprise_team_members'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%status%'
    LOOP
        EXECUTE format('ALTER TABLE enterprise_team_members DROP CONSTRAINT %I', con_name);
    END LOOP;

    ALTER TABLE enterprise_team_members
        ADD CONSTRAINT enterprise_team_members_status_check
        CHECK (status IN ('active', 'disabled', 'invited'));
END $$;

ALTER TABLE subsite_commission_ledger
    ADD COLUMN IF NOT EXISTS absorbed_amount NUMERIC(20,8) NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_subsite_commission_ledger_absorbed_nonneg'
    ) THEN
        ALTER TABLE subsite_commission_ledger
            ADD CONSTRAINT chk_subsite_commission_ledger_absorbed_nonneg
            CHECK (absorbed_amount >= 0);
    END IF;
END $$;

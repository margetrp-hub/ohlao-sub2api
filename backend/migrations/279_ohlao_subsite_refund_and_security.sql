-- OL.1.18: 分站资金安全加固（Batch Image 定价快照）+ 分站退款全流程闭环（多次部分退、余额预冻结、站长48h初审/申诉、站长回收发放余额与赠金）
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 1. batch_image_jobs 持久化提交期分站定价快照，结算严禁回查 API Key 当前分组与实时倍率
ALTER TABLE batch_image_jobs
    ADD COLUMN IF NOT EXISTS group_id BIGINT NULL,
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL,
    ADD COLUMN IF NOT EXISTS subsite_platform_base_rate NUMERIC(20,8) NULL,
    ADD COLUMN IF NOT EXISTS subsite_effective_rate NUMERIC(20,8) NULL,
    ADD COLUMN IF NOT EXISTS image_rate_independent BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_batch_image_jobs_subsite_group
    ON batch_image_jobs (subsite_id, group_id)
    WHERE subsite_id IS NOT NULL;

-- 2. payment_orders 扩展分站退款三方协同审批、余额预冻结、手续费与多次部分退款序号
ALTER TABLE payment_orders
    ADD COLUMN IF NOT EXISTS subsite_review_status VARCHAR(32) NOT NULL DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS subsite_reviewed_by BIGINT NULL,
    ADD COLUMN IF NOT EXISTS subsite_reviewed_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS subsite_review_note TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS subsite_review_deadline_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS user_appealed_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS user_appeal_reason TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS refund_requested_amount NUMERIC(20,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS refund_hold_amount NUMERIC(20,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS refund_fee_rate NUMERIC(10,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS refund_fee_amount NUMERIC(20,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS refund_seq INTEGER NOT NULL DEFAULT 0;

ALTER TABLE payment_orders
    DROP CONSTRAINT IF EXISTS chk_payment_orders_subsite_review_status;
ALTER TABLE payment_orders
    ADD CONSTRAINT chk_payment_orders_subsite_review_status
    CHECK (subsite_review_status IN ('none', 'pending_subsite', 'subsite_approved', 'subsite_rejected', 'escalated_to_admin'));

ALTER TABLE payment_orders
    DROP CONSTRAINT IF EXISTS chk_payment_orders_refund_hold_nonneg;
ALTER TABLE payment_orders
    ADD CONSTRAINT chk_payment_orders_refund_hold_nonneg
    CHECK (refund_hold_amount >= 0 AND refund_requested_amount >= 0 AND refund_fee_rate >= 0 AND refund_fee_rate <= 0.5000 AND refund_fee_amount >= 0 AND refund_seq >= 0);

CREATE INDEX IF NOT EXISTS idx_payment_orders_subsite_review_deadline
    ON payment_orders (subsite_review_deadline_at)
    WHERE subsite_review_status = 'pending_subsite';

CREATE INDEX IF NOT EXISTS idx_payment_orders_subsite_status_created
    ON payment_orders (subsite_id, status, created_at DESC)
    WHERE subsite_id IS NOT NULL;

-- 3. 分站站长回收已发放给下级用户的余额记录（严格限制 <= 站长发码+划拨净额，防误扣用户在线充值余额）
CREATE TABLE IF NOT EXISTS subsite_balance_reclaims (
    id BIGSERIAL PRIMARY KEY,
    subsite_id BIGINT NOT NULL REFERENCES subsites(id) ON DELETE CASCADE,
    owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(20,8) NOT NULL CHECK (amount > 0),
    returned_to_wallet NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (returned_to_wallet >= 0),
    returned_to_balance NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (returned_to_balance >= 0),
    reason TEXT NOT NULL DEFAULT '',
    ref_id VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subsite_balance_reclaims_subsite_target
    ON subsite_balance_reclaims (subsite_id, target_user_id, created_at DESC, id DESC);

-- 4. 扩展 subsite_bonus_ledger.action 约束，纳入站长回收赠金 owner_reclaim
DO $$
DECLARE
    c_name text;
BEGIN
    FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'subsite_bonus_ledger'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ~* 'action'
    LOOP
        EXECUTE format('ALTER TABLE subsite_bonus_ledger DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;
END $$;

ALTER TABLE subsite_bonus_ledger
    ADD CONSTRAINT subsite_bonus_ledger_action_check
    CHECK (action IN ('redeem', 'usage', 'owner_reclaim', 'admin_adjust'));

-- 5. 扩展 subsite_commission_ledger.source_type 约束，纳入站长回收下级余额退回佣金 sub_user_reclaim
DO $$
DECLARE
    c_name text;
BEGIN
    FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'subsite_commission_ledger'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ~* 'source_type'
    LOOP
        EXECUTE format('ALTER TABLE subsite_commission_ledger DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;
END $$;

ALTER TABLE subsite_commission_ledger
    ADD CONSTRAINT subsite_commission_ledger_source_type_check
    CHECK (source_type IN (
        'usage', 'batch_image', 'ws', 'tool',
        'self_operated_usage', 'self_operated_bonus_fee',
        'invite_rebate', 'invite_rebate_reversal',
        'refund_reversal', 'thaw', 'transfer_to_balance',
        'redeem_code_issue', 'redeem_code_revoke', 'sub_user_transfer',
        'sub_user_reclaim', 'admin_adjust'
    ));

-- 分站自营通道（双模式 balance_only / bonus_only + 双轨取高服务费 + 零成本赠金码 + 分站独立赠金钱包）
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 1. subsites 增加自营总开关、双轨服务费覆盖、账号/分组配额上限（活跃分站默认直接开放自营）
ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS self_operated_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS self_operated_balance_fee_rate NUMERIC(6,4) NULL,
    ADD COLUMN IF NOT EXISTS self_operated_bonus_base_fee_rate NUMERIC(6,4) NULL,
    ADD COLUMN IF NOT EXISTS self_operated_max_accounts INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN IF NOT EXISTS self_operated_max_groups INTEGER NOT NULL DEFAULT 5;

ALTER TABLE subsites
    DROP CONSTRAINT IF EXISTS chk_subsites_self_operated_balance_fee_rate;
ALTER TABLE subsites
    ADD CONSTRAINT chk_subsites_self_operated_balance_fee_rate
    CHECK (self_operated_balance_fee_rate IS NULL OR (self_operated_balance_fee_rate >= 0 AND self_operated_balance_fee_rate <= 0.5000));

ALTER TABLE subsites
    DROP CONSTRAINT IF EXISTS chk_subsites_self_operated_bonus_base_fee_rate;
ALTER TABLE subsites
    ADD CONSTRAINT chk_subsites_self_operated_bonus_base_fee_rate
    CHECK (self_operated_bonus_base_fee_rate IS NULL OR (self_operated_bonus_base_fee_rate >= 0 AND self_operated_bonus_base_fee_rate <= 0.5000));

ALTER TABLE subsites
    DROP CONSTRAINT IF EXISTS chk_subsites_self_operated_max_accounts;
ALTER TABLE subsites
    ADD CONSTRAINT chk_subsites_self_operated_max_accounts
    CHECK (self_operated_max_accounts >= 0 AND self_operated_max_accounts <= 500);

ALTER TABLE subsites
    DROP CONSTRAINT IF EXISTS chk_subsites_self_operated_max_groups;
ALTER TABLE subsites
    ADD CONSTRAINT chk_subsites_self_operated_max_groups
    CHECK (self_operated_max_groups >= 0 AND self_operated_max_groups <= 200);

-- 2. groups 增加分站归属与自营消费资金模式，并将组名唯一索引拆分为主站/分站隔离作用域
ALTER TABLE groups
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS self_operated_funding_mode VARCHAR(20) NOT NULL DEFAULT 'balance_only';

ALTER TABLE groups
    DROP CONSTRAINT IF EXISTS chk_groups_self_operated_funding_mode;
ALTER TABLE groups
    ADD CONSTRAINT chk_groups_self_operated_funding_mode
    CHECK (self_operated_funding_mode IN ('balance_only', 'bonus_only'));

CREATE INDEX IF NOT EXISTS idx_groups_subsite_id
    ON groups (subsite_id)
    WHERE subsite_id IS NOT NULL AND deleted_at IS NULL;

DROP INDEX IF EXISTS groups_name_unique_active;
CREATE UNIQUE INDEX IF NOT EXISTS groups_name_unique_active
    ON groups (name)
    WHERE deleted_at IS NULL AND subsite_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS groups_subsite_name_unique_active
    ON groups (subsite_id, name)
    WHERE deleted_at IS NULL AND subsite_id IS NOT NULL;

-- 3. accounts 增加分站归属字段与部分索引
ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_accounts_subsite_id
    ON accounts (subsite_id)
    WHERE subsite_id IS NOT NULL AND deleted_at IS NULL;

-- 4. 分站独立赠金钱包（按 (subsite_id, user_id) 严格隔离，不可跨站、不可用于主站组）
CREATE TABLE IF NOT EXISTS subsite_bonus_wallets (
    subsite_id BIGINT NOT NULL REFERENCES subsites(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    balance NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (balance >= 0),
    total_redeemed NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (total_redeemed >= 0),
    total_consumed NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (total_consumed >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (subsite_id, user_id)
);

-- 5. 分站赠金不可变账本（含 request_id 幂等去重）
CREATE TABLE IF NOT EXISTS subsite_bonus_ledger (
    id BIGSERIAL PRIMARY KEY,
    subsite_id BIGINT NOT NULL REFERENCES subsites(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action VARCHAR(32) NOT NULL CHECK (action IN ('redeem', 'usage', 'admin_adjust')),
    amount NUMERIC(20,8) NOT NULL,
    balance_before NUMERIC(20,8) NOT NULL,
    balance_after NUMERIC(20,8) NOT NULL,
    redeem_code_id BIGINT NULL REFERENCES redeem_codes(id) ON DELETE SET NULL,
    request_id VARCHAR(160) NULL,
    usage_log_id BIGINT NULL,
    group_id BIGINT NULL REFERENCES groups(id) ON DELETE SET NULL,
    remark TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subsite_bonus_ledger_req
    ON subsite_bonus_ledger (subsite_id, user_id, request_id)
    WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subsite_bonus_ledger_wallet_created
    ON subsite_bonus_ledger (subsite_id, user_id, created_at DESC, id DESC);

-- 6. 扩展 subsite_commission_ledger.source_type 约束，纳入自营余额分成与自营赠金服务费扣款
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
        'admin_adjust'
    ));

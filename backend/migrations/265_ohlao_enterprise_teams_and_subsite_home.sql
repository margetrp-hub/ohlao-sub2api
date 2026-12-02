-- 原生企业团队版（Enterprise Team）与分站白标首页主题（flagship / classic / custom）
SET LOCAL lock_timeout = '5s';

ALTER TABLE subsites ADD COLUMN IF NOT EXISTS home_theme VARCHAR(32) NOT NULL DEFAULT 'flagship';
ALTER TABLE subsites ADD COLUMN IF NOT EXISTS home_custom_url VARCHAR(500) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS enterprise_teams (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL DEFAULT 'active'
        CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
    discount_rate DECIMAL(6,4) NOT NULL DEFAULT 1.0000
        CHECK (discount_rate >= 0.5000 AND discount_rate <= 1.0000),
    max_members INT NOT NULL DEFAULT 20 CHECK (max_members >= 1 AND max_members <= 500),
    allowed_group_ids BIGINT[] NOT NULL DEFAULT '{}',
    invite_code VARCHAR(40) NOT NULL UNIQUE,
    qualification_type VARCHAR(32) NOT NULL DEFAULT 'recharge',
    fee_amount DECIMAL(20,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enterprise_team_applications (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_name VARCHAR(120) NOT NULL,
    apply_reason TEXT NOT NULL DEFAULT '',
    qualification_type VARCHAR(32) NOT NULL DEFAULT 'recharge',
    fee_amount DECIMAL(20,2) NOT NULL DEFAULT 0,
    fee_refunded_at TIMESTAMPTZ NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_by BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ NULL,
    team_id BIGINT NULL REFERENCES enterprise_teams(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enterprise_team_apps_user_status
    ON enterprise_team_applications (user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS enterprise_team_members (
    id BIGSERIAL PRIMARY KEY,
    team_id BIGINT NOT NULL REFERENCES enterprise_teams(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(24) NOT NULL DEFAULT 'member'
        CHECK (role IN ('owner', 'admin', 'member')),
    status VARCHAR(24) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'disabled')),
    daily_quota DECIMAL(20,2) NOT NULL DEFAULT 0 CHECK (daily_quota >= 0),
    monthly_quota DECIMAL(20,2) NOT NULL DEFAULT 0 CHECK (monthly_quota >= 0),
    note VARCHAR(120) NOT NULL DEFAULT '',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_enterprise_team_members_user
    ON enterprise_team_members (user_id, status);

CREATE TABLE IF NOT EXISTS enterprise_team_keys (
    id BIGSERIAL PRIMARY KEY,
    team_id BIGINT NOT NULL REFERENCES enterprise_teams(id) ON DELETE CASCADE,
    member_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    api_key_id BIGINT NOT NULL UNIQUE REFERENCES api_keys(id) ON DELETE CASCADE,
    key_name VARCHAR(120) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enterprise_team_keys_team_member
    ON enterprise_team_keys (team_id, member_user_id, id DESC);

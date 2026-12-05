-- 薅乐马互动留存增强：每日任务打卡、工位送咖啡互动、摸鱼练兵榜与积分直兑余额审计表
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 1. 每日轻量任务领取记录（按 user_id + day + quest_key 唯一防刷）
CREATE TABLE IF NOT EXISTS user_game_daily_quests (
    user_id BIGINT NOT NULL REFERENCES users(id),
    day DATE NOT NULL,
    quest_key VARCHAR(40) NOT NULL,
    reward_points BIGINT NOT NULL DEFAULT 0 CHECK (reward_points >= 0),
    meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, day, quest_key)
);

-- 2. 工位「请喝咖啡 / 点赞」互动记录（每人每天限 1 次）
CREATE TABLE IF NOT EXISTS user_game_kudos (
    id BIGSERIAL PRIMARY KEY,
    from_user_id BIGINT NOT NULL REFERENCES users(id),
    to_user_id BIGINT NOT NULL REFERENCES users(id),
    subsite_id BIGINT,
    day DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_game_kudos_from_day UNIQUE (from_user_id, day)
);

CREATE INDEX IF NOT EXISTS idx_user_game_kudos_to
    ON user_game_kudos (to_user_id, created_at DESC);

-- 3. 摸鱼练兵场手速持久化成绩与本周排行榜（按站点隔离）
CREATE TABLE IF NOT EXISTS user_game_practice_scores (
    user_id BIGINT PRIMARY KEY REFERENCES users(id),
    subsite_id BIGINT,
    week_key VARCHAR(16) NOT NULL,
    week_best INT NOT NULL DEFAULT 0 CHECK (week_best >= 0),
    all_time_best INT NOT NULL DEFAULT 0 CHECK (all_time_best >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_game_practice_week
    ON user_game_practice_scores (week_key, subsite_id, week_best DESC);

-- 4. 积分直兑账户余额审计表
CREATE TABLE IF NOT EXISTS user_points_redemptions (
    id VARCHAR(80) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    subsite_id BIGINT,
    item_id VARCHAR(40) NOT NULL,
    cost_points BIGINT NOT NULL CHECK (cost_points > 0),
    reward_usd NUMERIC(24,8) NOT NULL CHECK (reward_usd > 0),
    day DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_points_redemptions_user_day
    ON user_points_redemptions (user_id, day);
CREATE INDEX IF NOT EXISTS idx_user_points_redemptions_day
    ON user_points_redemptions (day);

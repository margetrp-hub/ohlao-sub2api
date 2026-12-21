-- 薅乐马算力地堡（Bunker）持久化表：完整承接原独立容器 engagement.json 的用户档案、全站点赞与每周全服奇观共建
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS game_bunker_profiles (
    actor_key    VARCHAR(64) PRIMARY KEY,
    user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
    display_name VARCHAR(120) NOT NULL DEFAULT '',
    game_points  BIGINT NOT NULL DEFAULT 80 CHECK (game_points >= 0),
    era          INT NOT NULL DEFAULT 1 CHECK (era >= 1),
    prosperity   INT NOT NULL DEFAULT 0 CHECK (prosperity >= 0),
    total_level  INT NOT NULL DEFAULT 0 CHECK (total_level >= 0),
    deepest_code VARCHAR(16) NOT NULL DEFAULT 'B1',
    all_time_best INT NOT NULL DEFAULT 0 CHECK (all_time_best >= 0),
    week_key     VARCHAR(16) NOT NULL DEFAULT '',
    week_best    INT NOT NULL DEFAULT 0 CHECK (week_best >= 0),
    state_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_bunker_profiles_leaderboard
    ON game_bunker_profiles (era DESC, prosperity DESC, total_level DESC, actor_key ASC);

CREATE INDEX IF NOT EXISTS idx_game_bunker_profiles_practice_week
    ON game_bunker_profiles (week_key, week_best DESC)
    WHERE week_best > 0;

CREATE INDEX IF NOT EXISTS idx_game_bunker_profiles_user_id
    ON game_bunker_profiles (user_id)
    WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS game_bunker_globals (
    key        VARCHAR(64) PRIMARY KEY,
    value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

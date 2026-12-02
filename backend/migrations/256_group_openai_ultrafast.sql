SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE groups
    ADD COLUMN IF NOT EXISTS openai_ultrafast JSONB NOT NULL DEFAULT '{}';

COMMENT ON COLUMN groups.openai_ultrafast IS
    'Group-scoped UltraFast request policy and model pricing contract, shared by OAuth and API Key accounts';

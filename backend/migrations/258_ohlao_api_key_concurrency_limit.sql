-- Add per-API-key max concurrency slot limit (0 = unlimited)
ALTER TABLE api_keys
    ADD COLUMN IF NOT EXISTS max_concurrency INT NOT NULL DEFAULT 0;

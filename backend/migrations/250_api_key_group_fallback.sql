-- Opt-in request-scoped fallback keeps the API key's primary group unchanged.
ALTER TABLE api_keys
    ADD COLUMN IF NOT EXISTS group_fallback_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS fallback_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

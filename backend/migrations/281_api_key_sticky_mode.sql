-- Explicit per-API-key sticky routing mode: session (default, preserve prompt cache), turn (60s short turn window), off (pure load-balance).
ALTER TABLE api_keys
    ADD COLUMN IF NOT EXISTS sticky_mode VARCHAR(16) NOT NULL DEFAULT 'session';

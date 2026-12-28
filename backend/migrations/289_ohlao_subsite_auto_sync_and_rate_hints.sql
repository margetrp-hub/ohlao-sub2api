SET LOCAL lock_timeout = '5s';

-- Subsite owner auto-join rule for newly added / revised distributable groups,
-- plus tenant-level switch controlling whether 48h rate-change hints appear.
ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS group_auto_sync_rule JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS show_rate_change_hints BOOLEAN NOT NULL DEFAULT TRUE;

-- Append-only history of main-site & self-operated group base rate_multiplier edits.
-- Feeds read-only 48h rate-change and 24h new-group display hints without impacting billing.
CREATE TABLE IF NOT EXISTS group_rate_history (
    id         BIGSERIAL PRIMARY KEY,
    group_id   BIGINT NOT NULL,
    old_rate   DECIMAL(10, 4) NOT NULL,
    new_rate   DECIMAL(10, 4) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_rate_history_group_changed
    ON group_rate_history (group_id, changed_at DESC);

CREATE OR REPLACE FUNCTION record_group_rate_history()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.rate_multiplier IS DISTINCT FROM OLD.rate_multiplier THEN
        INSERT INTO group_rate_history (group_id, old_rate, new_rate)
        VALUES (NEW.id, OLD.rate_multiplier, NEW.rate_multiplier);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_groups_rate_history ON groups;
CREATE TRIGGER trg_groups_rate_history
AFTER UPDATE OF rate_multiplier ON groups
FOR EACH ROW
WHEN (OLD.rate_multiplier IS DISTINCT FROM NEW.rate_multiplier)
EXECUTE FUNCTION record_group_rate_history();

-- Tenant-isolated append-only history of subsite_group_configs.rate_multiplier edits.
CREATE TABLE IF NOT EXISTS subsite_group_rate_history (
    id         BIGSERIAL PRIMARY KEY,
    subsite_id BIGINT NOT NULL,
    group_id   BIGINT NOT NULL,
    old_rate   DECIMAL(10, 4) NOT NULL,
    new_rate   DECIMAL(10, 4) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subsite_group_rate_history_lookup
    ON subsite_group_rate_history (subsite_id, group_id, changed_at DESC);

CREATE OR REPLACE FUNCTION record_subsite_group_rate_history()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.rate_multiplier IS DISTINCT FROM OLD.rate_multiplier THEN
        INSERT INTO subsite_group_rate_history (subsite_id, group_id, old_rate, new_rate)
        VALUES (NEW.subsite_id, NEW.group_id, OLD.rate_multiplier, NEW.rate_multiplier);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_subsite_group_configs_rate_history ON subsite_group_configs;
CREATE TRIGGER trg_subsite_group_configs_rate_history
AFTER UPDATE OF rate_multiplier ON subsite_group_configs
FOR EACH ROW
WHEN (OLD.rate_multiplier IS DISTINCT FROM NEW.rate_multiplier)
EXECUTE FUNCTION record_subsite_group_rate_history();

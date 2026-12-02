-- Upgrade live ohlao_dirty_usage_analytics() on databases that applied the earlier 253 seed
-- so current-hour inserts skip bucket row locks and historical hours increment generation at most once per publish cycle.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION ohlao_dirty_usage_analytics() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    current_hour timestamptz := date_trunc('hour', CURRENT_TIMESTAMP, 'UTC');
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT DISTINCT date_trunc('hour', created_at, 'UTC')
        FROM new_usage_rows
        WHERE date_trunc('hour', created_at, 'UTC') < current_hour
        ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1
        WHERE usage_analytics_buckets.generation = usage_analytics_buckets.published_generation;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT DISTINCT date_trunc('hour', created_at, 'UTC')
        FROM old_usage_rows
        WHERE date_trunc('hour', created_at, 'UTC') < current_hour
        ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1
        WHERE usage_analytics_buckets.generation = usage_analytics_buckets.published_generation;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT DISTINCT h FROM (
            SELECT date_trunc('hour', created_at, 'UTC') AS h FROM old_usage_rows
            UNION SELECT date_trunc('hour', created_at, 'UTC') AS h FROM new_usage_rows
        ) d
        WHERE h < current_hour
        ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1
        WHERE usage_analytics_buckets.generation = usage_analytics_buckets.published_generation;
    ELSE
        TRUNCATE usage_analytics_hourly, usage_analytics_buckets;
    END IF;
    RETURN NULL;
END;
$$;

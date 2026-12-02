-- Derived analytics only: usage_logs and the billing ledger remain authoritative.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE usage_analytics_buckets (
    created_at timestamptz PRIMARY KEY,
    generation bigint NOT NULL DEFAULT 1,
    published_generation bigint NOT NULL DEFAULT 0,
    computed_at timestamptz
);

CREATE TABLE usage_analytics_hourly AS
SELECT date_trunc('hour', created_at, 'UTC') AS created_at,
    user_id, api_key_id, account_id, group_id, model, requested_model, upstream_model,
    request_type, stream, openai_ws_mode, billing_type, billing_mode, image_count,
    native_compaction_v2, upstream_model_mismatch, inbound_endpoint, upstream_endpoint,
    COUNT(*) AS request_count,
    SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens,
    SUM(cache_creation_tokens) AS cache_creation_tokens, SUM(cache_read_tokens) AS cache_read_tokens,
    SUM(total_cost) AS total_cost, SUM(actual_cost) AS actual_cost,
    SUM(COALESCE(account_stats_cost, total_cost) * COALESCE(account_rate_multiplier, 1)) AS account_cost,
    COALESCE(SUM(duration_ms), 0)::bigint AS duration_sum, COUNT(duration_ms) AS duration_count
FROM usage_logs
GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18
WITH NO DATA;

CREATE INDEX usage_analytics_hourly_time ON usage_analytics_hourly (created_at);
CREATE INDEX usage_analytics_hourly_user_time ON usage_analytics_hourly (user_id, created_at);

CREATE FUNCTION ohlao_dirty_usage_analytics() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT DISTINCT date_trunc('hour', created_at, 'UTC') FROM new_usage_rows ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT DISTINCT date_trunc('hour', created_at, 'UTC') FROM old_usage_rows ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO usage_analytics_buckets (created_at)
        SELECT date_trunc('hour', created_at, 'UTC') FROM old_usage_rows
        UNION SELECT date_trunc('hour', created_at, 'UTC') FROM new_usage_rows ORDER BY 1
        ON CONFLICT (created_at) DO UPDATE
        SET generation = usage_analytics_buckets.generation + 1;
    ELSE
        TRUNCATE usage_analytics_hourly, usage_analytics_buckets;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER ohlao_usage_analytics_insert AFTER INSERT ON usage_logs
REFERENCING NEW TABLE AS new_usage_rows FOR EACH STATEMENT EXECUTE FUNCTION ohlao_dirty_usage_analytics();
CREATE TRIGGER ohlao_usage_analytics_update AFTER UPDATE ON usage_logs
REFERENCING OLD TABLE AS old_usage_rows NEW TABLE AS new_usage_rows
FOR EACH STATEMENT EXECUTE FUNCTION ohlao_dirty_usage_analytics();
CREATE TRIGGER ohlao_usage_analytics_delete AFTER DELETE ON usage_logs
REFERENCING OLD TABLE AS old_usage_rows FOR EACH STATEMENT EXECUTE FUNCTION ohlao_dirty_usage_analytics();
CREATE TRIGGER ohlao_usage_analytics_truncate AFTER TRUNCATE ON usage_logs
FOR EACH STATEMENT EXECUTE FUNCTION ohlao_dirty_usage_analytics();

-- Publication is optimistic: a concurrent source write invalidates this build.
-- The exception subtransaction rolls back replacement rows, then the worker retries.
CREATE FUNCTION ohlao_refresh_usage_analytics(bucket timestamptz) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE revision bigint; published bigint;
BEGIN
    IF bucket <> date_trunc('hour', bucket, 'UTC')
       OR bucket >= date_trunc('hour', CURRENT_TIMESTAMP, 'UTC') THEN
        RETURN false;
    END IF;
    IF NOT pg_try_advisory_xact_lock(721814, (extract(epoch FROM bucket)::bigint / 3600)::int) THEN
        RETURN false;
    END IF;
    INSERT INTO usage_analytics_buckets (created_at) VALUES (bucket) ON CONFLICT DO NOTHING;
    SELECT generation, published_generation INTO revision, published
    FROM usage_analytics_buckets WHERE created_at = bucket;
    IF revision = published THEN RETURN true; END IF;
    BEGIN
        DELETE FROM usage_analytics_hourly WHERE created_at = bucket;
        INSERT INTO usage_analytics_hourly
        SELECT bucket,
            user_id, api_key_id, account_id, group_id, model, requested_model, upstream_model,
            request_type, stream, openai_ws_mode, billing_type, billing_mode, image_count,
            native_compaction_v2, upstream_model_mismatch, inbound_endpoint, upstream_endpoint,
            COUNT(*), SUM(input_tokens), SUM(output_tokens), SUM(cache_creation_tokens), SUM(cache_read_tokens),
            SUM(total_cost), SUM(actual_cost),
            SUM(COALESCE(account_stats_cost, total_cost) * COALESCE(account_rate_multiplier, 1)),
            COALESCE(SUM(duration_ms), 0)::bigint, COUNT(duration_ms)
        FROM usage_logs WHERE created_at >= bucket AND created_at < bucket + interval '1 hour'
        GROUP BY user_id, api_key_id, account_id, group_id, model, requested_model, upstream_model,
            request_type, stream, openai_ws_mode, billing_type, billing_mode, image_count,
            native_compaction_v2, upstream_model_mismatch, inbound_endpoint, upstream_endpoint;
        UPDATE usage_analytics_buckets
        SET published_generation = revision, computed_at = clock_timestamp()
        WHERE created_at = bucket AND generation = revision;
        IF NOT FOUND THEN RAISE EXCEPTION 'usage analytics changed during refresh' USING ERRCODE = '40001'; END IF;
    EXCEPTION WHEN serialization_failure THEN
        RETURN false;
    END;
    RETURN true;
END;
$$;

-- Coverage and rows share one statement snapshot. Dirty/missing/partial/live
-- hours read original records; clean complete hours read the derived rows.
CREATE FUNCTION ohlao_usage_analytics(range_start timestamptz, range_end timestamptz)
RETURNS SETOF usage_analytics_hourly LANGUAGE sql STABLE PARALLEL SAFE AS $$
WITH buckets AS MATERIALIZED (
    SELECT b,
        COALESCE(s.generation = s.published_generation AND s.computed_at IS NOT NULL, false)
        AND b >= range_start AND b + interval '1 hour' <= range_end
        -- Fractional-offset session zones cannot format a whole UTC hour as one local hour.
        AND extract(minute FROM b AT TIME ZONE current_setting('TimeZone')) = 0
        AND extract(second FROM b AT TIME ZONE current_setting('TimeZone')) = 0
        AND b < date_trunc('hour', CURRENT_TIMESTAMP, 'UTC') AS usable
    FROM generate_series(date_trunc('hour', range_start, 'UTC'),
        date_trunc('hour', range_end - interval '1 microsecond', 'UTC'), interval '1 hour') g(b)
    LEFT JOIN usage_analytics_buckets s ON s.created_at = b
    WHERE range_end > range_start
)
SELECT a.* FROM usage_analytics_hourly a JOIN buckets ON a.created_at = b WHERE usable
UNION ALL
SELECT ul.created_at,
    ul.user_id, ul.api_key_id, ul.account_id, ul.group_id, ul.model, ul.requested_model, ul.upstream_model,
    ul.request_type, ul.stream, ul.openai_ws_mode, ul.billing_type, ul.billing_mode, ul.image_count,
    ul.native_compaction_v2, ul.upstream_model_mismatch, ul.inbound_endpoint, ul.upstream_endpoint,
    1::bigint, ul.input_tokens::bigint, ul.output_tokens::bigint,
    ul.cache_creation_tokens::bigint, ul.cache_read_tokens::bigint,
    ul.total_cost, ul.actual_cost,
    COALESCE(ul.account_stats_cost, ul.total_cost) * COALESCE(ul.account_rate_multiplier, 1),
    COALESCE(ul.duration_ms, 0)::bigint, (ul.duration_ms IS NOT NULL)::int::bigint
FROM buckets
CROSS JOIN LATERAL (
    SELECT * FROM usage_logs
    WHERE created_at >= GREATEST(b, range_start)
      AND created_at < LEAST(b + interval '1 hour', range_end)
    OFFSET 0
) ul
WHERE NOT usable;
$$;

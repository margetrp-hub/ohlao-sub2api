SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.ohlao_usage_analytics(range_start timestamptz, range_end timestamptz)
RETURNS SETOF public.usage_analytics_hourly
LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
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
    LEFT JOIN public.usage_analytics_buckets s
           ON s.created_at = b
          AND s.created_at >= date_trunc('hour', range_start, 'UTC')
          AND s.created_at <= date_trunc('hour', range_end - interval '1 microsecond', 'UTC')
    WHERE range_end > range_start
),
dirty_bounds AS MATERIALIZED (
    SELECT array_agg(GREATEST(b, range_start) ORDER BY b) AS starts,
           array_agg(LEAST(b + interval '1 hour', range_end) ORDER BY b) AS ends
    FROM buckets
    WHERE NOT usable
)
SELECT a.*
FROM public.usage_analytics_hourly a
JOIN buckets ON buckets.b = a.created_at
WHERE buckets.usable
  AND a.created_at >= date_trunc('hour', range_start, 'UTC')
  AND a.created_at <= date_trunc('hour', range_end - interval '1 microsecond', 'UTC')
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
FROM dirty_bounds db
CROSS JOIN LATERAL unnest(COALESCE(db.starts, '{}'::timestamptz[]), COALESCE(db.ends, '{}'::timestamptz[])) AS d(s_at, e_at)
JOIN public.usage_logs ul
  ON ul.created_at >= d.s_at
 AND ul.created_at < d.e_at;
$function$;

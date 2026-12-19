CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_api_key_time ON public.usage_analytics_hourly (api_key_id, created_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_group_time ON public.usage_analytics_hourly (group_id, created_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_account_time ON public.usage_analytics_hourly (account_id, created_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_accounts_extra_active_path_gin ON public.accounts USING gin (extra jsonb_path_ops) WHERE (deleted_at IS NULL);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_errors_rollup_group_time ON public.channel_monitor_v2_error_metrics_rollup (bucket_seconds, group_id, bucket_start DESC) INCLUDE (error_category, error_requests);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_logs_created_at_user_id ON public.usage_logs (created_at, user_id);

DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_effective_upstream_model_created;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_created_model_upstream_model;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_billing_type;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_account_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_user_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_model;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_created_at;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_error_logs_error_message_trgm;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_error_logs_request_id_trgm;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_error_logs_client_request_id_trgm;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_error_logs_type_time;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_error_logs_unresolved_time;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_system_logs_host_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_system_logs_user_id_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ops_system_logs_message_search;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_channel_monitor_v2_metrics_group_time;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_channel_monitor_v2_metrics_model_time;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_content_moderation_logs_endpoint_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_content_moderation_logs_api_key_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_content_moderation_logs_group_created_at;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_api_keys_last_used_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_api_keys_quota_quota_used;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_accounts_extra_gin;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_accounts_rate_limited_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_accounts_priority;
DROP INDEX CONCURRENTLY IF EXISTS public.accounts_proxy_fallback_origin_id_idx;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_accounts_overload_until;

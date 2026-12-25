CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_logs_user_group_created_id ON public.usage_logs (user_id, group_id, created_at DESC, id DESC) WHERE (group_id IS NOT NULL);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_hist_rollup_global_time ON public.channel_monitor_v2_latency_histograms_rollup (bucket_seconds, bucket_start DESC, platform, group_id) WHERE (user_id = 0);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_hist_1m_global_time ON public.channel_monitor_v2_latency_histograms_1m (bucket_start DESC, platform, group_id) WHERE (user_id = 0);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payment_orders_user_created_desc ON public.payment_orders (user_id, created_at DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payment_orders_user_pending ON public.payment_orders (user_id, status) WHERE (status = 'PENDING');
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payment_orders_status_created_desc ON public.payment_orders (status, created_at DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_redeem_codes_used_by_used_at ON public.redeem_codes (used_by, used_at DESC, id DESC) WHERE (used_by IS NOT NULL);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_redeem_codes_status_expires ON public.redeem_codes (status, expires_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_api_keys_user_created_active ON public.api_keys (user_id, created_at DESC, id DESC) WHERE (deleted_at IS NULL);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ops_error_logs_user_key_created ON public.ops_error_logs (user_id, api_key_id, created_at DESC, id DESC) WHERE (user_id IS NOT NULL AND api_key_id IS NOT NULL);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_effective_model_time ON public.usage_analytics_hourly ((COALESCE(NULLIF(BTRIM(requested_model), ''), model)), created_at);

DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_api_key_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_group_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_api_key_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_usage_logs_subscription_id;

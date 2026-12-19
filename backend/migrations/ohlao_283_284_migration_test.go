package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOhlao283PerfAndIndexCleanupMigration(t *testing.T) {
	content, err := FS.ReadFile("283_ohlao_perf_and_index_cleanup_notx.sql")
	require.NoError(t, err)

	raw := string(content)
	upper := strings.ToUpper(raw)
	require.NotContains(t, upper, "BEGIN")
	require.NotContains(t, upper, "COMMIT")
	require.NotContains(t, upper, "ROLLBACK")

	normalized := strings.Join(strings.Fields(raw), " ")
	for _, wantCreate := range []string{
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_api_key_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_group_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_account_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_accounts_extra_active_path_gin",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_errors_rollup_group_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_logs_created_at_user_id",
	} {
		require.Contains(t, normalized, wantCreate)
	}
	require.Equal(t, 6, strings.Count(upper, "CREATE INDEX CONCURRENTLY IF NOT EXISTS"))
	require.Equal(t, 27, strings.Count(upper, "DROP INDEX CONCURRENTLY IF EXISTS"))
}

func TestOhlao284UsageAnalyticsPushdownMigration(t *testing.T) {
	content, err := FS.ReadFile("284_ohlao_usage_analytics_pushdown.sql")
	require.NoError(t, err)

	normalized := strings.Join(strings.Fields(string(content)), " ")
	require.Contains(t, normalized, "CREATE OR REPLACE FUNCTION public.ohlao_usage_analytics(range_start timestamptz, range_end timestamptz) RETURNS SETOF public.usage_analytics_hourly LANGUAGE sql STABLE PARALLEL SAFE")
	require.Contains(t, normalized, "LEFT JOIN public.usage_analytics_buckets s ON s.created_at = b AND s.created_at >= date_trunc('hour', range_start, 'UTC')")
	require.Contains(t, normalized, "WHERE buckets.usable AND a.created_at >= date_trunc('hour', range_start, 'UTC')")
	require.Contains(t, normalized, "JOIN public.usage_logs ul ON ul.created_at >= d.s_at AND ul.created_at < d.e_at")
}

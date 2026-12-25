package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOhlao288PerfCompositeIndexesMigration(t *testing.T) {
	content, err := FS.ReadFile("288_ohlao_perf_composite_indexes_notx.sql")
	require.NoError(t, err)

	raw := string(content)
	upper := strings.ToUpper(raw)
	require.NotContains(t, upper, "BEGIN")
	require.NotContains(t, upper, "COMMIT")
	require.NotContains(t, upper, "ROLLBACK")

	normalized := strings.Join(strings.Fields(raw), " ")
	for _, wantCreate := range []string{
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_logs_user_group_created_id",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_hist_rollup_global_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cm_v2_hist_1m_global_time",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payment_orders_user_created_desc",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_redeem_codes_used_by_used_at",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_api_keys_user_created_active",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ops_error_logs_user_key_created",
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_usage_analytics_hourly_effective_model_time",
	} {
		require.Contains(t, normalized, wantCreate)
	}
	require.Equal(t, 11, strings.Count(upper, "CREATE INDEX CONCURRENTLY IF NOT EXISTS"))
	require.Equal(t, 4, strings.Count(upper, "DROP INDEX CONCURRENTLY IF EXISTS"))
}

package repository

import (
	"context"
	"fmt"
	"time"
)

// usageAnalyticsSource retains the raw path for unbounded queries. Bounded
// statistics can combine published hours and exact live/dirty/partial hours.
func usageAnalyticsSource(startArg, endArg int) string {
	if startArg > 0 && endArg > 0 {
		return fmt.Sprintf("ohlao_usage_analytics($%d, $%d)", startArg, endArg)
	}
	return `(SELECT *, 1::bigint AS request_count,
		COALESCE(duration_ms, 0)::bigint AS duration_sum,
		(duration_ms IS NOT NULL)::int::bigint AS duration_count,
		COALESCE(account_stats_cost, total_cost) * COALESCE(account_rate_multiplier, 1) AS account_cost
		FROM usage_logs)`
}

// SyncUsageAnalytics publishes closed hours in bounded transactions. Each
// refresh is idempotent and concurrent source mutations leave it retryable.
func (r *dashboardAggregationRepository) SyncUsageAnalytics(ctx context.Context) error {
	_, err := r.sql.ExecContext(ctx, `
		INSERT INTO usage_analytics_buckets (created_at)
		SELECT generate_series(
			COALESCE(
				(SELECT MAX(created_at) FROM usage_analytics_buckets) - interval '24 hours',
				date_trunc('hour', (SELECT MIN(created_at) FROM usage_logs), 'UTC')
			),
			date_trunc('hour', CURRENT_TIMESTAMP, 'UTC') - interval '1 hour', interval '1 hour')
		ON CONFLICT DO NOTHING`)
	if err != nil {
		return fmt.Errorf("seed usage analytics hours: %w", err)
	}
	rows, err := r.sql.QueryContext(ctx, `SELECT created_at FROM usage_analytics_buckets
		WHERE generation <> published_generation
		AND created_at < date_trunc('hour', CURRENT_TIMESTAMP, 'UTC')
		ORDER BY created_at DESC`)
	if err != nil {
		return err
	}
	var hours []time.Time
	for rows.Next() {
		var hour time.Time
		if err := rows.Scan(&hour); err != nil {
			_ = rows.Close()
			return err
		}
		hours = append(hours, hour)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return err
	}
	for _, hour := range hours {
		var published bool
		if err := scanSingleRow(ctx, r.sql, `SELECT ohlao_refresh_usage_analytics($1)`, []any{hour}, &published); err != nil {
			return fmt.Errorf("refresh usage analytics %s: %w", hour.Format(time.RFC3339), err)
		}
	}
	if len(hours) > 0 {
		_, err = r.sql.ExecContext(ctx, "ANALYZE usage_analytics_hourly")
	}
	return err
}

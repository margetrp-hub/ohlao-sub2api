//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUsageAnalytics_PublicationInvalidationAndRecovery(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	user := mustCreateUser(t, client, &service.User{Email: "analytics-hourly@test.com"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-analytics-hourly", Name: "analytics"})
	account := mustCreateAccount(t, client, &service.Account{Name: "analytics-hourly"})
	group := mustCreateGroup(t, client, &service.Group{Name: "analytics-group", Platform: "openai"})
	start := time.Now().UTC().Add(-48 * time.Hour).Truncate(time.Hour)
	end := start.Add(3 * time.Hour)
	endpoint, upstream, requested := " /v1/responses ", "upstream-model", "requested-model"
	duration := 100
	base, multiplier := 0.25, 2.0
	for i := 0; i < 8; i++ {
		d := &duration
		if i%3 == 0 {
			d = nil
		}
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, GroupID: &group.ID,
			Model: "stored-model", RequestedModel: requested, UpstreamModel: &upstream,
			InputTokens: 2, OutputTokens: 3, CacheReadTokens: 5, CacheCreationTokens: 7,
			TotalCost: .4, ActualCost: .2, AccountStatsCost: &base, AccountRateMultiplier: &multiplier,
			DurationMs: d, InboundEndpoint: &endpoint, Stream: true,
			CreatedAt: start.Add(time.Duration(i) * 20 * time.Minute),
		})
		require.NoError(t, err)
	}
	type snapshot struct {
		stats  *UsageStats
		trend  []TrendDataPoint
		models []ModelStat
		groups []usagestats.GroupStat
	}
	read := func(from, to time.Time, filters UsageLogFilters) snapshot {
		filters.StartTime, filters.EndTime = &from, &to
		stats, err := repo.GetStatsWithFilters(ctx, filters)
		require.NoError(t, err)
		trend, err := repo.GetUsageTrendWithUsageFilters(ctx, from, to, "hour", filters)
		require.NoError(t, err)
		models, err := repo.GetModelStatsWithUsageFiltersBySource(ctx, from, to, filters, "mapping")
		require.NoError(t, err)
		groups, err := repo.GetGroupStatsWithUsageFilters(ctx, from, to, filters)
		require.NoError(t, err)
		return snapshot{stats, trend, models, groups}
	}
	filters := []UsageLogFilters{
		{UserID: user.ID}, {APIKeyID: key.ID}, {AccountID: account.ID}, {GroupID: group.ID},
		{UserID: user.ID, Model: requested, ModelFilterSource: "requested"},
		{UserID: user.ID, Model: "nonexistent"},
	}
	var expected []snapshot
	for _, filter := range filters {
		expected = append(expected, read(start, end, filter))
	}
	partialStart, partialEnd := start.Add(10*time.Minute), end.Add(-30*time.Minute)
	partial := read(partialStart, partialEnd, filters[0])
	publish := func() {
		for hour := start; hour.Before(end); hour = hour.Add(time.Hour) {
			var ok bool
			require.NoError(t, scanSingleRow(ctx, tx, "SELECT ohlao_refresh_usage_analytics($1)", []any{hour}, &ok))
			require.True(t, ok)
		}
	}
	publish()
	for i, filter := range filters {
		require.Equal(t, expected[i], read(start, end, filter))
	}
	require.Equal(t, partial, read(partialStart, partialEnd, filters[0]))
	publish() // retry is a no-op, never doubles amounts
	require.Equal(t, expected[0], read(start, end, filters[0]))
	_, err := tx.ExecContext(ctx, "UPDATE usage_logs SET actual_cost=actual_cost+0.3 WHERE user_id=$1", user.ID)
	require.NoError(t, err)
	dirty := read(start, end, filters[0])
	require.InDelta(t, 4.0, dirty.stats.TotalActualCost, 1e-9)
	// Inject a revision change during construction. Failed publication must roll
	// back the replacement rows while the reader keeps returning exact raw data.
	_, err = tx.ExecContext(ctx, `CREATE FUNCTION analytics_test_conflict() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN UPDATE usage_analytics_buckets SET generation=generation+1 WHERE created_at=NEW.created_at; RETURN NEW; END $$;
		CREATE TRIGGER analytics_test_conflict BEFORE INSERT ON usage_analytics_hourly
		FOR EACH ROW EXECUTE FUNCTION analytics_test_conflict()`)
	require.NoError(t, err)
	var conflicted bool
	require.NoError(t, scanSingleRow(ctx, tx, "SELECT ohlao_refresh_usage_analytics($1)", []any{start}, &conflicted))
	require.False(t, conflicted)
	require.Equal(t, dirty, read(start, end, filters[0]))
	_, err = tx.ExecContext(ctx, "DROP TRIGGER analytics_test_conflict ON usage_analytics_hourly; DROP FUNCTION analytics_test_conflict()")
	require.NoError(t, err)
	publish()
	require.Equal(t, dirty, read(start, end, filters[0]))
	_, err = tx.ExecContext(ctx, "SET LOCAL TIME ZONE 'Asia/Kolkata'")
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, "UPDATE usage_logs SET actual_cost=actual_cost WHERE user_id=$1", user.ID)
	require.NoError(t, err)
	fractionalZone := read(start, end, filters[0])
	publish()
	require.Equal(t, fractionalZone, read(start, end, filters[0]))
	_, err = tx.ExecContext(ctx, "SET LOCAL TIME ZONE 'UTC'")
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, "UPDATE usage_logs SET created_at=created_at+interval '1 hour' WHERE user_id=$1 AND created_at=$2", user.ID, start)
	require.NoError(t, err)
	moved := read(start, end, filters[0])
	publish()
	require.Equal(t, moved, read(start, end, filters[0]))
	_, err = tx.ExecContext(ctx, "DELETE FROM usage_logs WHERE user_id=$1", user.ID)
	require.NoError(t, err)
	require.Zero(t, read(start, end, filters[0]).stats.TotalRequests)
	publish()
	require.Zero(t, read(start, end, filters[0]).stats.TotalRequests)
	var livePublished bool
	require.NoError(t, scanSingleRow(ctx, tx, "SELECT ohlao_refresh_usage_analytics(date_trunc('hour',CURRENT_TIMESTAMP,'UTC'))", nil, &livePublished))
	require.False(t, livePublished)
}

func TestUsageAnalytics_ConcurrentCommitInvalidatesPublishedHour(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	user := mustCreateUser(t, client, &service.User{Email: "analytics-concurrent@test.com"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-analytics-concurrent", Name: "analytics"})
	account := mustCreateAccount(t, client, &service.Account{Name: "analytics-concurrent"})
	start := time.Now().UTC().Add(-72 * time.Hour).Truncate(time.Hour)
	end := start.Add(time.Hour)
	_, err := repo.Create(ctx, &service.UsageLog{UserID: user.ID, APIKeyID: key.ID,
		AccountID: account.ID, Model: "concurrent-model", TotalCost: 1, ActualCost: 1, CreatedAt: start})
	require.NoError(t, err)
	require.NoError(t, tx.Commit())
	t.Cleanup(func() {
		_, _ = integrationDB.Exec("DELETE FROM usage_logs WHERE user_id=$1", user.ID)
		_, _ = integrationDB.Exec("DELETE FROM api_keys WHERE id=$1", key.ID)
		_, _ = integrationDB.Exec("DELETE FROM accounts WHERE id=$1", account.ID)
		_, _ = integrationDB.Exec("DELETE FROM users WHERE id=$1", user.ID)
	})
	repo = newUsageLogRepositoryWithSQL(integrationEntClient, integrationDB)
	var ok bool
	require.NoError(t, integrationDB.QueryRow("SELECT ohlao_refresh_usage_analytics($1)", start).Scan(&ok))
	require.True(t, ok)
	writer := testTx(t)
	_, err = writer.ExecContext(ctx, "UPDATE usage_logs SET actual_cost=2 WHERE user_id=$1", user.ID)
	require.NoError(t, err)
	filter := UsageLogFilters{UserID: user.ID, StartTime: &start, EndTime: &end}
	before, err := repo.GetStatsWithFilters(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 1.0, before.TotalActualCost, "uncommitted source and invalidation are both invisible")
	refreshDone := make(chan error, 1)
	go func() {
		var published bool
		refreshDone <- integrationDB.QueryRow("SELECT ohlao_refresh_usage_analytics($1)", start).Scan(&published)
	}()
	require.NoError(t, writer.Commit())
	select {
	case err := <-refreshDone:
		require.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("refresh blocked after writer committed")
	}
	after, err := repo.GetStatsWithFilters(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 2.0, after.TotalActualCost, "committed invalidation must select raw data immediately")
	require.NoError(t, integrationDB.QueryRow("SELECT ohlao_refresh_usage_analytics($1)", start).Scan(&ok))
	require.True(t, ok)
	rebuilt, err := repo.GetStatsWithFilters(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, after, rebuilt)
}

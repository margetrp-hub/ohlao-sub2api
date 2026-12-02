//go:build integration

package repository

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUsageLog_UpstreamModelMismatchFilterAndPartialIndex(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)

	user := mustCreateUser(t, client, &service.User{Email: "model-audit@test.com"})
	apiKey := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-model-audit", Name: "model-audit"})
	account := mustCreateAccount(t, client, &service.Account{Name: "model-audit-account"})
	now := time.Now().UTC()
	responseModel := "gpt-5.4"
	for _, mismatch := range []bool{true, false} {
		mismatchValue := mismatch
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: user.ID, APIKeyID: apiKey.ID, AccountID: account.ID,
			Model: "gpt-5.5", InputTokens: 1, OutputTokens: 1,
			UpstreamResponseModel: &responseModel, UpstreamModelMismatch: &mismatchValue,
			CreatedAt: now,
		})
		require.NoError(t, err)
	}

	start := now.Add(-time.Hour)
	end := now.Add(time.Hour)
	trueValue := true
	stats, err := repo.GetStatsWithFilters(ctx, usagestats.UsageLogFilters{
		UserID: user.ID, StartTime: &start, EndTime: &end, UpstreamModelMismatch: &trueValue,
	})
	require.NoError(t, err)
	require.Equal(t, int64(1), stats.TotalRequests)
	require.Equal(t, []usagestats.EndpointStat{{
		Endpoint: "unknown", Requests: 1, TotalTokens: 2,
	}}, stats.Endpoints)
	require.Equal(t, []usagestats.EndpointStat{{
		Endpoint: "unknown", Requests: 1, TotalTokens: 2,
	}}, stats.UpstreamEndpoints)
	require.Equal(t, []usagestats.EndpointStat{{
		Endpoint: "unknown -> unknown", Requests: 1, TotalTokens: 2,
	}}, stats.EndpointPaths)

	trend, err := repo.GetUsageTrendWithUsageFilters(ctx, start, end, "hour", usagestats.UsageLogFilters{
		UserID: user.ID, UpstreamModelMismatch: &trueValue,
	})
	require.NoError(t, err)
	require.Len(t, trend, 1)
	require.Equal(t, int64(1), trend[0].Requests)

	_, err = tx.ExecContext(ctx, "SET LOCAL enable_seqscan = off")
	require.NoError(t, err)
	assertPlanUsesIndex := func(query, indexName string, args ...any) {
		rows, queryErr := tx.QueryContext(ctx, query, args...)
		require.NoError(t, queryErr)
		var planLines []string
		for rows.Next() {
			var line string
			require.NoError(t, rows.Scan(&line))
			planLines = append(planLines, line)
		}
		require.NoError(t, rows.Err())
		require.NoError(t, rows.Close())
		require.Contains(t, strings.Join(planLines, "\n"), indexName)
	}
	assertPlanUsesIndex(`
EXPLAIN (COSTS OFF)
SELECT id
FROM usage_logs
WHERE upstream_model_mismatch IS TRUE
ORDER BY created_at DESC, id DESC
LIMIT 100
`, usageLogsUpstreamModelMismatchIndex)
	assertPlanUsesIndex(`
EXPLAIN (COSTS OFF)
SELECT id
FROM usage_logs
WHERE COALESCE(NULLIF(TRIM(requested_model), ''), model) = $1
  AND created_at >= $2 AND created_at < $3
ORDER BY created_at DESC, id DESC
LIMIT 100
`, usageLogsEffectiveRequestedModelIndex, "gpt-5.5", start, end)
	assertPlanUsesIndex(`
EXPLAIN (COSTS OFF)
SELECT id
FROM usage_logs
WHERE COALESCE(NULLIF(TRIM(upstream_model), ''), model) = $1
  AND created_at >= $2 AND created_at < $3
ORDER BY created_at DESC, id DESC
LIMIT 100
`, usageLogsEffectiveUpstreamModelIndex, "gpt-5.5", start, end)
}

func TestUsageLog_GetStatsWithFilters_AggregatesAndEndpoints(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)

	user := mustCreateUser(t, client, &service.User{Email: "stats@test.com"})
	apiKey := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-stats-1", Name: "k"})
	account := mustCreateAccount(t, client, &service.Account{Name: "acc-stats"})

	now := time.Now().UTC()
	inboundEndpoint := "/v1/messages"
	upstreamEndpoint := "/v1/responses"
	for i := 0; i < 3; i++ {
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: user.ID, APIKeyID: apiKey.ID, AccountID: account.ID,
			Model: "claude-3", InputTokens: 2, OutputTokens: 3,
			CacheCreationTokens: 4, CacheReadTokens: 5,
			TotalCost: 0.5, ActualCost: 0.4, CreatedAt: now,
			InboundEndpoint: &inboundEndpoint, UpstreamEndpoint: &upstreamEndpoint,
		})
		require.NoError(t, err)
	}

	start := now.Add(-1 * time.Hour)
	end := now.Add(1 * time.Hour)
	// 按本测试创建的 user 维度过滤:集成库为共享实例,其它用 testEntClient 的兄弟测试会留下
	// 已提交的 usage_log 行(含零 token 的失败请求),不限定 user 会把它们计入 TotalRequests。
	stats, err := repo.GetStatsWithFilters(ctx, usagestats.UsageLogFilters{UserID: user.ID, StartTime: &start, EndTime: &end})
	require.NoError(t, err)
	require.Equal(t, int64(3), stats.TotalRequests)
	require.Equal(t, int64(6), stats.TotalInputTokens)
	require.Equal(t, int64(9), stats.TotalOutputTokens)
	require.Equal(t, int64(27), stats.TotalCacheTokens)
	require.Equal(t, int64(12), stats.TotalCacheCreationTokens)
	require.Equal(t, int64(15), stats.TotalCacheReadTokens)
	require.InDelta(t, 1.2, stats.TotalActualCost, 1e-9)
	require.NotEmpty(t, stats.Endpoints)
	require.NotEmpty(t, stats.UpstreamEndpoints)
	require.NotEmpty(t, stats.EndpointPaths)
}

func TestUsageLog_GetStatsWithFilters_WeightedDurationAndEmptyRange(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	user := mustCreateUser(t, client, &service.User{Email: "weighted-stats@test.com"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-weighted-stats", Name: "stats"})
	account := mustCreateAccount(t, client, &service.Account{Name: "weighted-stats"})
	start := time.Now().UTC().Truncate(time.Second)
	end := start.Add(time.Hour)
	inbound, x, y, blank := " /v1/messages ", "/v1/responses", "/v1/messages", " "
	d100, d300, d900 := 100, 300, 900
	base, zero, half, two := 0.75, 0.0, 0.5, 2.0
	fixtures := []struct {
		inbound, upstream *string
		duration          *int
		base, multiplier  *float64
		actual            float64
	}{
		{&inbound, &x, &d100, &base, &two, 1},
		{&inbound, &x, &d300, nil, &half, .25},
		{&inbound, &y, nil, &zero, &two, 0},
		{&blank, nil, &d900, nil, &zero, .5},
	}
	for _, fixture := range fixtures {
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, Model: "stats-model",
			InputTokens: 2, OutputTokens: 3, CacheCreationTokens: 4, CacheReadTokens: 5,
			TotalCost: 2, ActualCost: fixture.actual, AccountStatsCost: fixture.base,
			AccountRateMultiplier: fixture.multiplier, DurationMs: fixture.duration,
			InboundEndpoint: fixture.inbound, UpstreamEndpoint: fixture.upstream, CreatedAt: start,
		})
		require.NoError(t, err)
	}
	// The upper boundary is exclusive, including for endpoint and cost rollups.
	_, err := repo.Create(ctx, &service.UsageLog{
		UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, Model: "stats-model",
		TotalCost: 99, ActualCost: 99, DurationMs: &d900, CreatedAt: end,
	})
	require.NoError(t, err)
	for _, filter := range []UsageLogFilters{
		{UserID: user.ID, StartTime: &start, EndTime: &end},
		{APIKeyID: key.ID, StartTime: &start, EndTime: &end},
		{AccountID: account.ID, StartTime: &start, EndTime: &end},
	} {
		stats, err := repo.GetStatsWithFilters(ctx, filter)
		require.NoError(t, err)
		require.Equal(t, int64(4), stats.TotalRequests)
		require.Equal(t, int64(56), stats.TotalTokens)
		require.Equal(t, 8.0, stats.TotalCost)
		require.Equal(t, 1.75, stats.TotalActualCost)
		require.Equal(t, 2.5, *stats.TotalAccountCost)
		// Null durations are excluded; endpoint means must not be averaged together.
		require.InDelta(t, 1300.0/3, stats.AverageDurationMs, 1e-9)
		require.Equal(t, "/v1/messages", stats.Endpoints[0].Endpoint)
		require.Equal(t, int64(3), stats.Endpoints[0].Requests)
		require.Equal(t, "unknown", stats.Endpoints[1].Endpoint)
		require.Len(t, stats.EndpointPaths, 3)
		if filter.AccountID > 0 {
			require.Equal(t, 2.5, stats.Endpoints[0].ActualCost)
		} else {
			require.Equal(t, 1.25, stats.Endpoints[0].ActualCost)
		}
	}
	emptyEnd := start
	emptyStart := start.Add(-time.Hour)
	stats, err := repo.GetStatsWithFilters(ctx, UsageLogFilters{UserID: user.ID, StartTime: &emptyStart, EndTime: &emptyEnd})
	require.NoError(t, err)
	require.Zero(t, stats.TotalRequests)
	require.Zero(t, stats.TotalCost)
	require.Zero(t, stats.AverageDurationMs)
	require.Zero(t, *stats.TotalAccountCost)
	require.Empty(t, stats.Endpoints)
	require.Empty(t, stats.UpstreamEndpoints)
	require.Empty(t, stats.EndpointPaths)
}

func TestUsageLog_UserDashboard_PlatformRollupPreservesScope(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)
	user := mustCreateUser(t, client, &service.User{Email: "platform-rollup@test.com"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-platform-rollup", Name: "stats"})
	account := mustCreateAccount(t, client, &service.Account{Name: "platform-rollup", Platform: "anthropic"})
	openai := mustCreateGroup(t, client, &service.Group{Name: "rollup-openai", Platform: "openai"})
	composite := mustCreateGroup(t, client, &service.Group{Name: "rollup-composite", Platform: "composite"})
	today := timezone.Today()
	for _, fixture := range []struct {
		group *int64
		cost  float64
		at    time.Time
	}{
		{&openai.ID, 2, today},
		{&openai.ID, 1, today.Add(-time.Hour)},
		{&composite.ID, 3, today.Add(-time.Hour)},
		{nil, 4, today},
		{&openai.ID, 0, today},
	} {
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, GroupID: fixture.group, Model: "stats-model",
			InputTokens: 2, OutputTokens: 3, CacheCreationTokens: 4, CacheReadTokens: 5,
			TotalCost: fixture.cost, ActualCost: fixture.cost, CreatedAt: fixture.at,
		})
		require.NoError(t, err)
	}
	stats, err := repo.GetUserDashboardStats(ctx, user.ID)
	require.NoError(t, err)
	require.Equal(t, int64(5), stats.TotalRequests)
	require.Equal(t, int64(70), stats.TotalTokens)
	require.Equal(t, 10.0, stats.TotalActualCost)
	require.Equal(t, int64(3), stats.TodayRequests)
	require.Equal(t, 6.0, stats.TodayActualCost)
	require.Equal(t, []PlatformDashboardStats{
		{Platform: "anthropic", TotalRequests: 2, TotalTokens: 28, TotalActualCost: 7, TodayRequests: 1, TodayTokens: 14, TodayActualCost: 4},
		{Platform: "openai", TotalRequests: 2, TotalTokens: 28, TotalActualCost: 3, TodayRequests: 1, TodayTokens: 14, TodayActualCost: 2},
	}, stats.ByPlatform)
	// A user with no records still receives an empty breakdown and zero totals.
	empty := mustCreateUser(t, client, &service.User{Email: "empty-rollup@test.com"})
	stats, err = repo.GetUserDashboardStats(ctx, empty.ID)
	require.NoError(t, err)
	require.Zero(t, stats.TotalRequests)
	require.Empty(t, stats.ByPlatform)
}

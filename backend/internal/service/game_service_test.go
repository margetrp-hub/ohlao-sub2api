package service

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/stretchr/testify/require"
)

type gameRepoStub struct {
	UsageLogRepository
	reads int
	fail  bool
}

func (r *gameRepoStub) GetUserUsageTrend(_ context.Context, start, end time.Time, _ string, _ int, _ string) ([]usagestats.UserUsageTrendPoint, error) {
	r.reads++
	if r.fail {
		return nil, fmt.Errorf("offline")
	}
	if end.Sub(start) < time.Hour {
		return []usagestats.UserUsageTrendPoint{{UserID: 8, Tokens: 3}}, nil
	}
	return []usagestats.UserUsageTrendPoint{{UserID: 8, Username: "private@example.com", Tokens: 40}, {UserID: 7, Username: "test", Tokens: 80}, {UserID: 8, Username: "private@example.com", Tokens: 60}}, nil
}
func (r *gameRepoStub) GetGlobalStats(context.Context, time.Time, time.Time) (*usagestats.UsageStats, error) {
	return &usagestats.UsageStats{TotalTokens: 999}, nil
}
func (r *gameRepoStub) GetUserStatsAggregated(context.Context, int64, time.Time, time.Time) (*usagestats.UsageStats, error) {
	return &usagestats.UsageStats{TotalTokens: 12, TotalRequests: 1}, nil
}
func TestGameSnapshotCacheIdentityTotalsAndRecovery(t *testing.T) {
	r := &gameRepoStub{}
	s := NewGameService(&UsageService{usageRepo: r})
	now := time.Date(2026, 11, 11, 16, 5, 0, 0, time.UTC)
	s.now = func() time.Time { return now }
	r.fail = true
	_, err := s.Snapshot(context.Background(), 7, "week", 10)
	require.Error(t, err)
	r.fail = false
	first, err := s.Snapshot(context.Background(), 7, "week", 1)
	require.NoError(t, err)
	require.Equal(t, int64(999), first.TotalTokens)
	require.Len(t, first.Users, 1)
	require.Equal(t, int64(8), first.Users[0].UserID)
	require.NotContains(t, first.Users[0].Name, "@")
	require.False(t, first.CurrentUser.InTop)
	reads := r.reads
	second, err := s.Snapshot(context.Background(), 99, "week", 10)
	require.NoError(t, err)
	require.Equal(t, reads, r.reads)
	require.Len(t, second.Users, 2)
	require.Equal(t, int64(99), second.CurrentUser.UserID)
	require.Equal(t, int64(12), second.CurrentUser.Tokens)
	require.Nil(t, second.CurrentUser.Rank)
	now = now.Add(16 * time.Second)
	_, err = s.Snapshot(context.Background(), 7, "week", 10)
	require.NoError(t, err)
	require.Greater(t, r.reads, reads)
}
func TestGameShanghaiDay(t *testing.T) {
	start, p := gameRange("today", time.Date(2026, 11, 11, 16, 1, 0, 0, time.UTC))
	require.Equal(t, "today", p)
	require.Equal(t, "2026-11-12T00:00:00+08:00", start.Format(time.RFC3339))
}

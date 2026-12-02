package service

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
)

func (s *DashboardAggregationService) startUsageAnalytics() {
	repo, ok := s.repo.(interface{ SyncUsageAnalytics(context.Context) error })
	if !ok {
		return
	}
	run := func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		release, acquired := tryAcquireSingletonLeaderLock(ctx, s.lockCache, s.db,
			"dashboard:usage-analytics", s.instanceID, 3*time.Minute)
		if !acquired {
			return
		}
		defer release()
		if err := repo.SyncUsageAnalytics(ctx); err != nil {
			logger.LegacyPrintf("service.dashboard_aggregation", "[UsageAnalytics] refresh incomplete; raw data remains available, retry next minute: %v", err)
		}
	}
	go run()
	s.timingWheel.ScheduleRecurring("dashboard:usage-analytics", time.Minute, run)
}

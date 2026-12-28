package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type rateSignalGroupRepoStub struct {
	GroupRepository
	rows  []GroupRateChange
	err   error
	calls int
}

func (r *rateSignalGroupRepoStub) ListGroupRateChangesSince(_ context.Context, _ []int64, _ time.Time) ([]GroupRateChange, error) {
	r.calls++
	return r.rows, r.err
}

type rateSignalSubsiteRepoStub struct {
	SubsiteRepository
	subsites         map[int64]*Subsite
	userSubsite      map[int64]*int64
	views            map[int64]map[int64]SubsiteGroupConfigView
	historyBySubsite map[int64][]GroupRateChange
	historyCalls     int
}

func (r *rateSignalSubsiteRepoStub) GetSubsiteByID(_ context.Context, id int64) (*Subsite, error) {
	if s, ok := r.subsites[id]; ok {
		cp := *s
		return &cp, nil
	}
	return nil, ErrSubsiteNotFound
}

func (r *rateSignalSubsiteRepoStub) GetUserSubsiteID(_ context.Context, uid int64) (*int64, error) {
	return r.userSubsite[uid], nil
}

func (r *rateSignalSubsiteRepoStub) ListEffectiveSubsiteRatesForUser(_ context.Context, subsiteID, _ int64) (map[int64]SubsiteGroupConfigView, error) {
	return r.views[subsiteID], nil
}

func (r *rateSignalSubsiteRepoStub) ListSubsiteGroupRateChangesSince(_ context.Context, subsiteID int64, _ []int64, _ time.Time) ([]GroupRateChange, error) {
	r.historyCalls++
	return r.historyBySubsite[subsiteID], nil
}

func TestGetGroupSignals_MainSiteAndSubsiteTenantIsolation(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	old := 30 * 24 * time.Hour

	t.Run("main site emits 48h rate change and 24h new group", func(t *testing.T) {
		grpRepo := &rateSignalGroupRepoStub{
			rows: []GroupRateChange{
				{ID: 1, GroupID: 10, OldRate: 0.08, NewRate: 0.06, ChangedAt: now.Add(-2 * time.Hour)},
			},
		}
		svc := &APIKeyService{groupRepo: grpRepo}
		groups := []Group{
			{ID: 10, RateMultiplier: 0.06, CreatedAt: now.Add(-old)},
			{ID: 11, RateMultiplier: 0.09, CreatedAt: now.Add(-3 * time.Hour)},
		}
		got := svc.GetGroupSignals(context.Background(), 5, groups, now)
		require.NotNil(t, got[10].RecentRateChange)
		require.Equal(t, GroupRateDown, got[10].RecentRateChange.Direction)
		require.InDelta(t, 0.02, got[10].RecentRateChange.Delta, 1e-9)
		require.InDelta(t, 0.08, got[10].RecentRateChange.PreviousRate, 1e-9)
		require.True(t, got[11].IsNew)
		require.NotNil(t, got[11].LaunchRate)
		require.InDelta(t, 0.09, *got[11].LaunchRate, 1e-9)
	})

	t.Run("subsite respects show_rate_change_hints toggle and projects dynamic markup", func(t *testing.T) {
		subID := int64(2)
		userID := int64(88)
		showTrue := true
		showFalse := false

		subRepo := &rateSignalSubsiteRepoStub{
			subsites: map[int64]*Subsite{
				subID: {
					ID:                  subID,
					Status:              SubsiteStatusActive,
					DiscountRate:        1.0,
					MaxMarkupRatio:      3.0,
					ShowRateChangeHints: &showTrue,
				},
			},
			userSubsite: map[int64]*int64{userID: &subID},
			views: map[int64]map[int64]SubsiteGroupConfigView{
				subID: {
					10: {GroupID: 10, Enabled: true, PricingMode: SubsitePricingModeFixed, RateMultiplier: 0.10},
					11: {GroupID: 11, Enabled: true, PricingMode: SubsitePricingModeMarkupPercent, MarkupValue: 25, RateMultiplier: 0.125},
				},
			},
			historyBySubsite: map[int64][]GroupRateChange{
				subID: {
					{ID: 50, GroupID: 10, OldRate: 0.11, NewRate: 0.10, ChangedAt: now.Add(-time.Hour)},
				},
			},
		}
		grpRepo := &rateSignalGroupRepoStub{
			rows: []GroupRateChange{
				// Main group 11 dropped from 0.12 -> 0.10 => +25% subsite rate dropped 0.15 -> 0.125
				{ID: 60, GroupID: 11, OldRate: 0.12, NewRate: 0.10, ChangedAt: now.Add(-30 * time.Minute)},
			},
		}
		subSvc := NewSubsiteService(subRepo, nil, nil, nil)
		svc := &APIKeyService{groupRepo: grpRepo, subsiteService: subSvc}
		groups := []Group{
			{ID: 10, RateMultiplier: 0.10, CreatedAt: now.Add(-old)},
			{ID: 11, RateMultiplier: 0.125, CreatedAt: now.Add(-old)},
		}

		// Enabled: fixed group 10 uses subsite history (0.11 -> 0.10); dynamic group 11 projects (0.15 -> 0.125).
		got := svc.GetGroupSignals(context.Background(), userID, groups, now)
		require.NotNil(t, got[10].RecentRateChange)
		require.Equal(t, GroupRateDown, got[10].RecentRateChange.Direction)
		require.InDelta(t, 0.01, got[10].RecentRateChange.Delta, 1e-9)
		require.InDelta(t, 0.11, got[10].RecentRateChange.PreviousRate, 1e-9)

		require.NotNil(t, got[11].RecentRateChange)
		require.Equal(t, GroupRateDown, got[11].RecentRateChange.Direction)
		require.InDelta(t, 0.025, got[11].RecentRateChange.Delta, 1e-9)
		require.InDelta(t, 0.15, got[11].RecentRateChange.PreviousRate, 1e-9)

		// Disabled: hides all recent_rate_change and skips history queries completely.
		subRepo.subsites[subID].ShowRateChangeHints = &showFalse
		subRepo.historyCalls = 0
		grpRepo.calls = 0
		subSvc.InvalidateLocalCaches()
		hidden := svc.GetGroupSignals(context.Background(), userID, groups, now)
		require.Zero(t, subRepo.historyCalls)
		require.Zero(t, grpRepo.calls)
		require.Empty(t, hidden)
	})
}

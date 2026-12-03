//go:build unit

package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/stretchr/testify/require"
)

type fallbackWindowRepo struct {
	UserSubscriptionRepository
	sub                             *UserSubscription
	resetErr                        error
	resets, activations, freshReads int
	winnerDailyUsage                float64
}

func (r *fallbackWindowRepo) GetActiveByUserIDAndGroupID(_ context.Context, userID, groupID int64) (*UserSubscription, error) {
	if r.sub == nil || r.sub.UserID != userID || r.sub.GroupID != groupID {
		return nil, ErrSubscriptionNotFound
	}
	clone := *r.sub
	return &clone, nil
}

func (r *fallbackWindowRepo) GetByID(context.Context, int64) (*UserSubscription, error) {
	r.freshReads++
	clone := *r.sub
	return &clone, nil
}

func (r *fallbackWindowRepo) ActivateWindows(_ context.Context, _ int64, daily, periodic time.Time) error {
	r.activations++
	if r.resetErr != nil {
		return r.resetErr
	}
	r.sub.DailyWindowStart, r.sub.WeeklyWindowStart, r.sub.MonthlyWindowStart = &daily, &periodic, &periodic
	return nil
}

func (r *fallbackWindowRepo) ResetDailyUsage(_ context.Context, _ int64, _ *time.Time, at time.Time) error {
	r.resets++
	if r.resetErr != nil {
		return r.resetErr
	}
	r.sub.DailyWindowStart, r.sub.DailyUsageUSD = &at, r.winnerDailyUsage
	return nil
}

func (r *fallbackWindowRepo) ResetWeeklyUsage(_ context.Context, _ int64, _ *time.Time, at time.Time) error {
	r.resets++
	if r.resetErr != nil {
		return r.resetErr
	}
	r.sub.WeeklyWindowStart, r.sub.WeeklyUsageUSD = &at, 0
	return nil
}

func (r *fallbackWindowRepo) ResetMonthlyUsage(_ context.Context, _ int64, _ *time.Time, at time.Time) error {
	r.resets++
	if r.resetErr != nil {
		return r.resetErr
	}
	r.sub.MonthlyWindowStart, r.sub.MonthlyUsageUSD = &at, 0
	return nil
}

type fallbackSubscriptionCache struct {
	BillingCache
	data          *SubscriptionCacheData
	invalidateErr error
	invalidations int
}

func (c *fallbackSubscriptionCache) InvalidateSubscriptionCache(context.Context, int64, int64) error {
	c.invalidations++
	if c.invalidateErr != nil {
		return c.invalidateErr
	}
	c.data = nil
	return nil
}

func (c *fallbackSubscriptionCache) GetSubscriptionCache(context.Context, int64, int64) (*SubscriptionCacheData, error) {
	if c.data == nil {
		return nil, errors.New("cache miss")
	}
	return c.data, nil
}

func fallbackWindowFixture() (*SubscriptionService, APIKeyGroupFallbackCandidate, *fallbackWindowRepo, *fallbackSubscriptionCache, time.Time) {
	now := time.Date(2026, 11, 10, 12, 0, 0, 0, timezone.Location())
	daily, weekly, monthly := now.AddDate(0, 0, -1), now.AddDate(0, 0, -8), now.AddDate(0, 0, -31)
	limit := 10.0
	group := &Group{ID: 2, Status: StatusActive, SubscriptionType: SubscriptionTypeSubscription, DailyLimitUSD: &limit, WeeklyLimitUSD: &limit, MonthlyLimitUSD: &limit}
	sub := &UserSubscription{ID: 22, UserID: 7, GroupID: 2, Status: SubscriptionStatusActive, StartsAt: now.AddDate(0, 0, -40), ExpiresAt: now.AddDate(0, 0, 20),
		DailyWindowStart: &daily, WeeklyWindowStart: &weekly, MonthlyWindowStart: &monthly, DailyUsageUSD: 10, WeeklyUsageUSD: 10, MonthlyUsageUSD: 10}
	repo := &fallbackWindowRepo{sub: sub}
	cache := &fallbackSubscriptionCache{data: &SubscriptionCacheData{Status: SubscriptionStatusActive, ExpiresAt: sub.ExpiresAt, DailyUsage: 10, WeeklyUsage: 10, MonthlyUsage: 10}}
	billing := &BillingCacheService{cache: cache, subRepo: repo, now: func() time.Time { return now }}
	svc := &SubscriptionService{userSubRepo: repo, billingCacheService: billing, now: func() time.Time { return now }}
	candidate := APIKeyGroupFallbackCandidate{Group: group, APIKey: &APIKey{UserID: 7, GroupID: &group.ID}, Subscription: sub}
	return svc, candidate, repo, cache, now
}

func TestPrepareGroupFallbackSubscriptionMaintainsWindowsBeforeBilling(t *testing.T) {
	svc, candidate, repo, cache, now := fallbackWindowFixture()
	got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.NoError(t, err)
	require.Equal(t, 3, repo.resets)
	require.Equal(t, 1, repo.freshReads)
	require.Zero(t, got.DailyUsageUSD)
	require.Zero(t, got.WeeklyUsageUSD)
	require.Zero(t, got.MonthlyUsageUSD)
	require.Equal(t, timezone.StartOfDay(now), *got.DailyWindowStart)
	require.Greater(t, cache.invalidations, 0)
	require.Nil(t, cache.data, "billing must not read yesterday's cached exhaustion")
	require.NoError(t, svc.billingCacheService.checkSubscriptionEligibility(context.Background(), 7, candidate.Group, got))
}

func TestPrepareGroupFallbackSubscriptionActivatesFirstUse(t *testing.T) {
	svc, candidate, repo, _, _ := fallbackWindowFixture()
	repo.sub.DailyWindowStart, repo.sub.WeeklyWindowStart, repo.sub.MonthlyWindowStart = nil, nil, nil
	repo.sub.DailyUsageUSD, repo.sub.WeeklyUsageUSD, repo.sub.MonthlyUsageUSD = 0, 0, 0
	got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.NoError(t, err)
	require.Equal(t, 1, repo.activations)
	require.True(t, got.IsWindowActivated())
}

func TestPrepareGroupFallbackSubscriptionRejectsConcurrentWindowExhaustion(t *testing.T) {
	svc, candidate, repo, _, _ := fallbackWindowFixture()
	repo.winnerDailyUsage = 10
	got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.ErrorIs(t, err, ErrDailyLimitExceeded)
	require.Nil(t, got)
	require.Equal(t, 1, repo.freshReads, "must re-read after the conditional reset")
	require.Equal(t, 10.0, repo.sub.DailyUsageUSD)
}

func TestPrepareGroupFallbackSubscriptionSkipsFullyConsumedQuota(t *testing.T) {
	for _, tc := range []struct {
		name string
		set  func(*UserSubscription)
		err  error
	}{
		{"daily", func(s *UserSubscription) { s.DailyUsageUSD = 10 }, ErrDailyLimitExceeded},
		{"weekly", func(s *UserSubscription) { s.WeeklyUsageUSD = 10 }, ErrWeeklyLimitExceeded},
		{"monthly", func(s *UserSubscription) { s.MonthlyUsageUSD = 10 }, ErrMonthlyLimitExceeded},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc, candidate, repo, _, now := fallbackWindowFixture()
			repo.sub.DailyWindowStart, repo.sub.WeeklyWindowStart, repo.sub.MonthlyWindowStart = &now, &now, &now
			repo.sub.DailyUsageUSD, repo.sub.WeeklyUsageUSD, repo.sub.MonthlyUsageUSD = 0, 0, 0
			tc.set(repo.sub)
			got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
			require.ErrorIs(t, err, tc.err)
			require.Nil(t, got)
			require.Zero(t, repo.resets)
		})
	}
}

func TestPrepareGroupFallbackSubscriptionMaintenanceFailureCanRecover(t *testing.T) {
	svc, candidate, repo, _, _ := fallbackWindowFixture()
	failure := errors.New("reset unavailable")
	repo.resetErr = failure
	got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.ErrorIs(t, err, failure)
	require.Nil(t, got)
	require.Equal(t, 10.0, repo.sub.DailyUsageUSD)
	repo.resetErr = nil
	got, err = svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.NoError(t, err)
	require.Zero(t, got.DailyUsageUSD)
}

func TestPrepareGroupFallbackSubscriptionRetriesFailedCacheInvalidation(t *testing.T) {
	svc, candidate, repo, cache, _ := fallbackWindowFixture()
	cache.invalidateErr = errors.New("cache temporarily unavailable")
	got, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.ErrorIs(t, err, ErrBillingServiceUnavailable)
	require.Nil(t, got)
	require.Equal(t, 3, repo.resets, "DB maintenance has committed")
	require.NotNil(t, cache.data)
	cache.invalidateErr = nil
	got, err = svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.NoError(t, err)
	require.Zero(t, got.DailyUsageUSD)
	require.Equal(t, 3, repo.resets, "retry must not reset the maintained windows twice")
	require.Nil(t, cache.data)
}

func TestPrepareGroupFallbackSubscriptionRechecksOwnershipAndRevocation(t *testing.T) {
	svc, candidate, repo, _, _ := fallbackWindowFixture()
	repo.sub.Status = SubscriptionStatusSuspended
	_, err := svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.ErrorIs(t, err, ErrSubscriptionInvalid)
	require.Zero(t, repo.resets)
	repo.sub.Status, repo.sub.UserID = SubscriptionStatusActive, 8
	_, err = svc.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.ErrorIs(t, err, ErrSubscriptionNotFound)
	require.Zero(t, repo.resets)
	candidate.Group.SubscriptionType = SubscriptionTypeStandard
	var absent *SubscriptionService
	sub, err := absent.PrepareGroupFallbackSubscription(context.Background(), candidate)
	require.NoError(t, err)
	require.Nil(t, sub)
}

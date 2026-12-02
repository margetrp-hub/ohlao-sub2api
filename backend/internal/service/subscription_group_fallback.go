package service

import (
	"context"
	"fmt"
)

// PrepareGroupFallbackSubscription repeats the normal authentication admission
// path for the actual group, including synchronous window maintenance. It reads
// the current subscription so a revoked or consumed candidate cannot be admitted
// from the earlier routing-plan snapshot. It does not reserve or charge money.
func (s *SubscriptionService) PrepareGroupFallbackSubscription(ctx context.Context, candidate APIKeyGroupFallbackCandidate) (*UserSubscription, error) {
	group, key := candidate.Group, candidate.APIKey
	if group == nil || key == nil || key.GroupID == nil || *key.GroupID != group.ID || key.UserID <= 0 {
		return nil, ErrGroupNotAllowed
	}
	if !group.IsSubscriptionType() {
		return nil, nil
	}
	if s == nil || s.userSubRepo == nil {
		return nil, ErrBillingServiceUnavailable
	}
	sub, err := s.userSubRepo.GetActiveByUserIDAndGroupID(ctx, key.UserID, group.ID)
	if err != nil {
		return nil, err
	}
	if !groupFallbackSubscriptionOwned(sub, key.UserID, group.ID) {
		return nil, ErrSubscriptionInvalid
	}
	// ValidateAndCheckLimits mutates expired-window usage in memory. Never
	// mutate a repository/cache object or the earlier candidate snapshot.
	current := *sub
	sub = &current
	needsMaintenance, validateErr := s.ValidateAndCheckLimits(sub, group)
	if needsMaintenance {
		sub, err = s.EnsureWindowMaintenance(ctx, sub)
		if err != nil {
			return nil, fmt.Errorf("maintain fallback subscription windows: %w", err)
		}
		if !groupFallbackSubscriptionOwned(sub, key.UserID, group.ID) {
			return nil, ErrSubscriptionInvalid
		}
		current = *sub
		sub = &current
		_, validateErr = s.ValidateAndCheckLimits(sub, group)
	}
	if validateErr != nil {
		return nil, validateErr
	}
	// The auth precheck permits usage equal to the limit, while billing admits
	// only strictly remaining quota. Skip an exhausted backup here so it cannot
	// terminate routing before another eligible backup is considered.
	if group.HasDailyLimit() && sub.DailyUsageUSD >= *group.DailyLimitUSD {
		return nil, ErrDailyLimitExceeded
	}
	if group.HasWeeklyLimit() && sub.WeeklyUsageUSD >= *group.WeeklyLimitUSD {
		return nil, ErrWeeklyLimitExceeded
	}
	if group.HasMonthlyLimit() && sub.MonthlyUsageUSD >= *group.MonthlyLimitUSD {
		return nil, ErrMonthlyLimitExceeded
	}
	// Reset helpers invalidate caches best-effort. Also invalidate on a later
	// retry that sees an already-maintained DB row: the previous invalidation
	// may have failed after that row was committed.
	if err := s.invalidateSubscriptionCaches(key.UserID, group.ID); err != nil {
		return nil, ErrBillingServiceUnavailable.WithCause(err)
	}
	return sub, nil
}

func groupFallbackSubscriptionOwned(sub *UserSubscription, userID, groupID int64) bool {
	return sub != nil && sub.UserID == userID && sub.GroupID == groupID && sub.Status == SubscriptionStatusActive && sub.DeletedAt == nil
}

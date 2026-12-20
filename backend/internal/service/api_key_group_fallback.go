package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

// APIKeyGroupFallbackCandidate is a request-local authorization and price snapshot.
// It never changes the persisted primary group or the cached API key object.
// The handler must still check model policies, billing limits and reservations
// when activating a candidate. An active subscription alone does not imply quota.
type APIKeyGroupFallbackCandidate struct {
	APIKey                  *APIKey
	Group                   *Group
	Subscription            *UserSubscription
	BaseRateMultiplier      float64
	EffectiveRateMultiplier float64
	SubsiteBilling          *SubsiteBillingResolution
}

func invalidGroupFallback(message string) error {
	return infraerrors.BadRequest("API_KEY_GROUP_FALLBACK_INVALID", message)
}

func (s *APIKeyService) validateGroupFallbackConfig(ctx context.Context, user *User, primaryID *int64, enabled bool, ids []int64) error {
	if !enabled && len(ids) == 0 {
		return nil
	}
	if primaryID == nil || *primaryID <= 0 {
		return invalidGroupFallback("Group fallback requires a primary group")
	}
	if enabled && len(ids) == 0 {
		return invalidGroupFallback("Select at least one fallback group")
	}
	if s.groupRepo == nil || user == nil {
		return invalidGroupFallback("Group fallback authorization is unavailable")
	}
	primary, err := s.groupRepo.GetByIDLite(ctx, *primaryID)
	if err != nil && !errors.Is(err, ErrGroupNotFound) {
		return fmt.Errorf("get primary group: %w", err)
	}
	if err != nil || primary == nil || !primary.IsActive() {
		return invalidGroupFallback("The primary group is unavailable")
	}
	if _, ok := s.groupFallbackSubscription(ctx, user, primary); !ok {
		return ErrGroupNotAllowed
	}
	seen := map[int64]struct{}{*primaryID: {}}
	for _, id := range ids {
		if id <= 0 {
			return invalidGroupFallback("Fallback group IDs must be positive")
		}
		if _, exists := seen[id]; exists {
			return invalidGroupFallback("Fallback groups must be unique and cannot include the primary group")
		}
		seen[id] = struct{}{}
		group, err := s.groupRepo.GetByIDLite(ctx, id)
		if err != nil && !errors.Is(err, ErrGroupNotFound) {
			return fmt.Errorf("get fallback group: %w", err)
		}
		if err != nil || group == nil || !group.IsActive() {
			return invalidGroupFallback(fmt.Sprintf("Fallback group %d is unavailable", id))
		}
		if group.Platform != primary.Platform {
			return invalidGroupFallback("Fallback groups must use the same platform as the primary group")
		}
		if group.IsSelfOperated() != primary.IsSelfOperated() {
			return invalidGroupFallback("Cannot mix platform groups and subsite self-operated groups in fallback")
		}
		if primary.IsSelfOperated() && (group.SubsiteID == nil || primary.SubsiteID == nil || *group.SubsiteID != *primary.SubsiteID || group.NormalizedSelfOperatedFundingMode() != primary.NormalizedSelfOperatedFundingMode()) {
			return invalidGroupFallback("Self-operated fallback groups must share the same subsite and funding mode")
		}
		if _, ok := s.groupFallbackSubscription(ctx, user, group); !ok {
			return ErrGroupNotAllowed
		}
	}
	return nil
}

// validateGroupFallbackUpdate validates the resulting configuration before any
// field is changed. Disabling or renaming remains possible after a saved target
// is revoked; an explicitly submitted list or an enable action is always checked.
func (s *APIKeyService) validateGroupFallbackUpdate(ctx context.Context, key *APIKey, userID int64, req UpdateAPIKeyRequest) error {
	primaryID := key.GroupID
	groupChanged := req.GroupID != nil && (key.GroupID == nil || *req.GroupID != *key.GroupID)
	if req.GroupID != nil {
		primaryID = req.GroupID
	}
	enabled := key.GroupFallbackEnabled
	if req.GroupFallbackEnabled != nil {
		enabled = *req.GroupFallbackEnabled
	}
	ids := key.FallbackGroupIDs
	if req.FallbackGroupIDs != nil {
		ids = *req.FallbackGroupIDs
	}
	enabling := req.GroupFallbackEnabled != nil && *req.GroupFallbackEnabled
	if req.FallbackGroupIDs == nil && !enabling && !groupChanged {
		return nil
	}
	if !enabled && len(ids) == 0 {
		return nil
	}
	if s.userRepo == nil {
		return invalidGroupFallback("Group fallback authorization is unavailable")
	}
	user, err := s.userRepo.GetByID(ctx, userID)
	if err != nil {
		return fmt.Errorf("get fallback group owner: %w", err)
	}
	return s.validateGroupFallbackConfig(ctx, user, primaryID, enabled, ids)
}

func (s *APIKeyService) groupFallbackSubscription(ctx context.Context, user *User, group *Group) (*UserSubscription, bool) {
	if user == nil || group == nil {
		return nil, false
	}
	if !group.IsSubscriptionType() {
		if group.IsSelfOperated() {
			if s == nil || s.subsiteSelfOperatedService == nil {
				return nil, false
			}
			allowed, _, err := s.subsiteSelfOperatedService.IsSelfOperatedGroupAvailableForUser(ctx, user.ID, group.ID)
			return nil, err == nil && allowed
		}
		if !user.CanBindGroup(group.ID, group.IsExclusive) {
			return nil, false
		}
		if s != nil && s.subsiteService != nil {
			allowed, isSub, err := s.subsiteService.IsGroupAvailableForUser(ctx, user.ID, group.ID)
			if err != nil || (isSub && !allowed) {
				return nil, false
			}
		}
		return nil, true
	}
	if s == nil || s.userSubRepo == nil {
		return nil, false
	}
	// P0-6：分站下级用户禁止通过 FallbackGroupIDs 绑定主站订阅组。
	if s.subsiteService != nil {
		if sid, err := s.subsiteService.GetUserSubsiteID(ctx, user.ID); err != nil || sid > 0 {
			return nil, false
		}
	}
	sub, err := s.userSubRepo.GetActiveByUserIDAndGroupID(ctx, user.ID, group.ID)
	if err != nil || sub == nil || sub.UserID != user.ID || sub.GroupID != group.ID || !sub.IsActive() {
		return nil, false
	}
	return sub, true
}

// ResolveGroupFallbackCandidates always starts a new plan at the primary group.
// Only backups are sorted, at the caller's frozen pricing time. Revoked, deleted,
// cross-platform or otherwise unavailable backups are skipped. No upstream call,
// reservation, persistence or request-context mutation happens here.
func (s *APIKeyService) ResolveGroupFallbackCandidates(ctx context.Context, key *APIKey, pricingAt time.Time) ([]APIKeyGroupFallbackCandidate, error) {
	if key == nil || key.GroupID == nil || key.Group == nil || key.User == nil {
		return nil, invalidGroupFallback("An authenticated API key with a primary group is required")
	}
	if pricingAt.IsZero() {
		pricingAt = time.Now()
	}
	user, primary := key.User, key.Group
	if key.GroupFallbackEnabled {
		if s == nil || s.userRepo == nil || s.groupRepo == nil {
			return nil, invalidGroupFallback("Group fallback authorization is unavailable")
		}
		var err error
		user, err = s.userRepo.GetByID(ctx, key.UserID)
		if err != nil {
			return nil, fmt.Errorf("get fallback group owner: %w", err)
		}
		if user == nil || !user.IsActive() {
			return nil, ErrUserNotActive
		}
		primary, err = s.groupRepo.GetByIDLite(ctx, *key.GroupID)
		if err != nil {
			return nil, fmt.Errorf("get primary group: %w", err)
		}
	}
	if primary == nil || !primary.IsActive() {
		return nil, ErrGroupNotAllowed
	}
	primarySubscription, allowed := s.groupFallbackSubscription(ctx, user, primary)
	if !allowed {
		return nil, ErrGroupNotAllowed
	}
	rates := map[int64]float64{}
	if s != nil && s.userGroupRateRepo != nil {
		var err error
		rates, err = s.userGroupRateRepo.GetByUserID(ctx, user.ID)
		if err != nil {
			return nil, fmt.Errorf("get fallback group rates: %w", err)
		}
	}
	isSubsiteUser := false
	var subsiteRates map[int64]float64
	if s != nil && s.subsiteService != nil {
		var subErr error
		subsiteRates, isSubsiteUser, subErr = s.subsiteService.GetEffectiveGroupRatesForUser(ctx, user.ID)
		if isSubsiteUser && subErr != nil {
			return nil, fmt.Errorf("get subsite fallback group rates: %w", subErr)
		}
	}
	makeCandidate := func(group *Group, subscription *UserSubscription) (APIKeyGroupFallbackCandidate, bool) {
		base := group.RateMultiplier
		var subsiteBilling *SubsiteBillingResolution
		if group.IsSelfOperated() {
			base = group.RateMultiplier
		} else if isSubsiteUser && !group.IsSubscriptionType() {
			effectiveRate, res, isSub := s.subsiteService.ResolveUserEffectiveGroupRate(ctx, user.ID, group.ID, group.RateMultiplier)
			if isSub {
				if !subsiteResolutionAllowsCustomRate(res) {
					return APIKeyGroupFallbackCandidate{}, false
				}
				base = effectiveRate
				subsiteBilling = res
			} else if subRate, exists := subsiteRates[group.ID]; exists {
				base = subRate
			}
		} else if override, exists := rates[group.ID]; exists {
			base = override
		}
		effective := base * group.PeakMultiplierAt(pricingAt)
		if base < 0 || effective < 0 || math.IsNaN(base) || math.IsInf(base, 0) || math.IsNaN(effective) || math.IsInf(effective, 0) {
			return APIKeyGroupFallbackCandidate{}, false
		}
		clone := *key
		groupID := group.ID
		candidateUser := *user
		// Auth snapshots may carry a primary-group RPM override. The billing
		// checker must resolve the override for the actual candidate group.
		candidateUser.UserGroupRPMOverride = nil
		candidateUser.UserGroupRPMOverrideGroupID = 0
		clone.GroupID, clone.Group, clone.User = &groupID, group, &candidateUser
		clone.FallbackGroupIDs = append([]int64{}, key.FallbackGroupIDs...)
		return APIKeyGroupFallbackCandidate{
			APIKey:                  &clone,
			Group:                   group,
			Subscription:            subscription,
			BaseRateMultiplier:      base,
			EffectiveRateMultiplier: effective,
			SubsiteBilling:          subsiteBilling,
		}, true
	}
	first, valid := makeCandidate(primary, primarySubscription)
	if !valid {
		return nil, invalidGroupFallback("The primary group multiplier is invalid")
	}
	candidates := []APIKeyGroupFallbackCandidate{first}
	if !key.GroupFallbackEnabled {
		return candidates, nil
	}
	seen := map[int64]struct{}{primary.ID: {}}
	for _, id := range key.FallbackGroupIDs {
		if _, exists := seen[id]; exists || id <= 0 {
			continue
		}
		seen[id] = struct{}{}
		group, err := s.groupRepo.GetByIDLite(ctx, id)
		if err != nil || group == nil || !group.IsActive() || group.Platform != primary.Platform {
			continue
		}
		if group.IsSelfOperated() != primary.IsSelfOperated() {
			continue
		}
		if primary.IsSelfOperated() && (group.SubsiteID == nil || primary.SubsiteID == nil || *group.SubsiteID != *primary.SubsiteID || group.NormalizedSelfOperatedFundingMode() != primary.NormalizedSelfOperatedFundingMode()) {
			continue
		}
		subscription, allowed := s.groupFallbackSubscription(ctx, user, group)
		if !allowed {
			continue
		}
		if candidate, valid := makeCandidate(group, subscription); valid {
			candidates = append(candidates, candidate)
		}
	}
	backups := candidates[1:]
	sort.SliceStable(backups, func(i, j int) bool {
		if backups[i].EffectiveRateMultiplier == backups[j].EffectiveRateMultiplier {
			return backups[i].Group.ID < backups[j].Group.ID
		}
		return backups[i].EffectiveRateMultiplier < backups[j].EffectiveRateMultiplier
	})
	return candidates, nil
}

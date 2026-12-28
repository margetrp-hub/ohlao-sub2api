package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
)

// SubsiteGroupAutoSyncRule controls whether a subsite automatically enlists
// newly opened or revised distributable platform groups without touching any
// group row that the owner has already configured (enabled or disabled).
type SubsiteGroupAutoSyncRule struct {
	Enabled     bool    `json:"enabled"`
	PricingMode string  `json:"pricing_mode"` // "markup_percent" | "markup_delta" | "fixed"
	MarkupValue float64 `json:"markup_value"`
}

// SubsiteGroupAutoSyncUpdateInput is the owner payload for updating auto-sync rules.
type SubsiteGroupAutoSyncUpdateInput struct {
	Enabled       bool    `json:"enabled"`
	PricingMode   string  `json:"pricing_mode"`
	MarkupValue   float64 `json:"markup_value"`
	ApplyExisting bool    `json:"apply_existing"`
}

// SubsiteGroupAutoSyncResult reports the saved rule and immediate backfill counts.
type SubsiteGroupAutoSyncResult struct {
	Rule         SubsiteGroupAutoSyncRule `json:"rule"`
	AddedCount   int                      `json:"added_count"`
	SkippedCount int                      `json:"skipped_count"`
}

type subsiteGroupAutoSyncRepo interface {
	UpdateSubsiteGroupAutoSyncRule(ctx context.Context, subsiteID int64, rule SubsiteGroupAutoSyncRule) (*Subsite, error)
	ListActiveAutoSyncSubsites(ctx context.Context) ([]Subsite, error)
	InsertSubsiteGroupConfigIfAbsent(ctx context.Context, subsiteID, groupID int64, input SubsiteGroupConfigUpsertInput) (bool, error)
}

// NormalizeSubsiteGroupAutoSyncRule canonicalizes persisted/input auto-sync rules.
// Defaults pricing_mode to markup_percent (bidirectional follow) when empty.
func NormalizeSubsiteGroupAutoSyncRule(rule SubsiteGroupAutoSyncRule) SubsiteGroupAutoSyncRule {
	rawMode := strings.ToLower(strings.TrimSpace(rule.PricingMode))
	mode := SubsitePricingModeMarkupPercent
	switch rawMode {
	case SubsitePricingModeMarkupPercent, SubsitePricingModeMarkupDelta, SubsitePricingModeFixed:
		mode = rawMode
	}
	val := rule.MarkupValue
	if math.IsNaN(val) || math.IsInf(val, 0) || val < 0 {
		val = 0
	}
	switch mode {
	case SubsitePricingModeMarkupPercent:
		val = math.Round(val*100) / 100
	case SubsitePricingModeMarkupDelta, SubsitePricingModeFixed:
		val = QuantizeUsageBillingAmount(val)
	}
	return SubsiteGroupAutoSyncRule{
		Enabled:     rule.Enabled,
		PricingMode: mode,
		MarkupValue: val,
	}
}

func validateSubsiteGroupAutoSyncRule(rule SubsiteGroupAutoSyncRule) (SubsiteGroupAutoSyncRule, error) {
	if math.IsNaN(rule.MarkupValue) || math.IsInf(rule.MarkupValue, 0) || rule.MarkupValue < 0 {
		return SubsiteGroupAutoSyncRule{}, ErrSubsiteRateOutOfRange
	}
	rawMode := strings.ToLower(strings.TrimSpace(rule.PricingMode))
	if rawMode != "" &&
		rawMode != SubsitePricingModeMarkupPercent &&
		rawMode != SubsitePricingModeMarkupDelta &&
		rawMode != SubsitePricingModeFixed {
		return SubsiteGroupAutoSyncRule{}, ErrSubsiteInvalidInput
	}
	norm := NormalizeSubsiteGroupAutoSyncRule(rule)
	if norm.PricingMode == SubsitePricingModeMarkupPercent && norm.MarkupValue > 10000 {
		return SubsiteGroupAutoSyncRule{}, ErrSubsiteRateOutOfRange
	}
	if (norm.PricingMode == SubsitePricingModeMarkupDelta || norm.PricingMode == SubsitePricingModeFixed) && norm.MarkupValue > subsiteMaxDBRateMultiplier {
		return SubsiteGroupAutoSyncRule{}, ErrSubsiteRateOutOfRange
	}
	return norm, nil
}

// computeAutoSyncGroupUpsertInput translates a subsite's auto-sync rule into a
// valid SubsiteGroupConfigUpsertInput clamped safely inside [ownerFloor, maxAllowed].
// Dynamic pricing modes (markup_percent / markup_delta) are preserved natively so
// auto-joined groups follow main-site price changes bidirectionally.
func computeAutoSyncGroupUpsertInput(target DistributableGroupItem, subsite *Subsite, rule SubsiteGroupAutoSyncRule) (SubsiteGroupConfigUpsertInput, bool) {
	if subsite == nil || !target.SubsiteDistributable || target.EffectiveBaseRate <= 0 {
		return SubsiteGroupConfigUpsertInput{}, false
	}
	norm := NormalizeSubsiteGroupAutoSyncRule(rule)
	ownerFloor := EffectiveSubsiteBaseRate(target.EffectiveBaseRate, subsite.DiscountRate)
	if ownerFloor <= 0 {
		return SubsiteGroupConfigUpsertInput{}, false
	}
	maxMarkup := subsite.MaxMarkupRatio
	if maxMarkup < 1 {
		maxMarkup = 1
	}
	capBase := math.Max(target.EffectiveBaseRate, ownerFloor)
	maxAllowed := QuantizeUsageBillingAmount(capBase * maxMarkup)
	if maxAllowed < ownerFloor {
		maxAllowed = ownerFloor
	}

	input := SubsiteGroupConfigUpsertInput{
		Enabled:     true,
		PricingMode: norm.PricingMode,
	}
	switch norm.PricingMode {
	case SubsitePricingModeMarkupPercent:
		candidate := QuantizeUsageBillingAmount(ownerFloor * (1.0 + norm.MarkupValue/100.0))
		effectivePct := norm.MarkupValue
		if candidate > maxAllowed {
			candidate = maxAllowed
			effectivePct = math.Floor(((maxAllowed/ownerFloor)-1.0)*10000.0) / 100.0
			if effectivePct < 0 {
				effectivePct = 0
			}
		}
		if candidate < ownerFloor {
			candidate = ownerFloor
			effectivePct = 0
		}
		input.MarkupValue = effectivePct
		input.RateMultiplier = candidate
	case SubsitePricingModeMarkupDelta:
		candidate := QuantizeUsageBillingAmount(ownerFloor + norm.MarkupValue)
		effectiveDelta := norm.MarkupValue
		if candidate > maxAllowed {
			candidate = maxAllowed
			effectiveDelta = QuantizeUsageBillingAmount(math.Max(0, maxAllowed-ownerFloor))
		}
		if candidate < ownerFloor {
			candidate = ownerFloor
			effectiveDelta = 0
		}
		input.MarkupValue = effectiveDelta
		input.RateMultiplier = candidate
	default: // SubsitePricingModeFixed
		candidate := norm.MarkupValue
		if candidate <= 0 || candidate < ownerFloor {
			candidate = ownerFloor
		}
		if candidate > maxAllowed {
			candidate = maxAllowed
		}
		input.PricingMode = SubsitePricingModeFixed
		input.MarkupValue = 0
		input.RateMultiplier = QuantizeUsageBillingAmount(candidate)
	}
	return input, true
}

// UpdateOwnerGroupAutoSyncRule saves a subsite owner's auto-join rule for newly
// opened/revised distributable groups and optionally backfills existing unconfigured groups
// using ON CONFLICT DO NOTHING (never overwriting existing enabled/disabled rows).
func (s *SubsiteService) UpdateOwnerGroupAutoSyncRule(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteGroupAutoSyncUpdateInput,
	ip string,
) (*SubsiteGroupAutoSyncResult, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	rule, err := validateSubsiteGroupAutoSyncRule(SubsiteGroupAutoSyncRule{
		Enabled:     input.Enabled,
		PricingMode: input.PricingMode,
		MarkupValue: input.MarkupValue,
	})
	if err != nil {
		return nil, err
	}
	autoRepo, ok := s.repo.(subsiteGroupAutoSyncRepo)
	if !ok {
		return nil, ErrSubsiteInvalidInput
	}
	updatedSub, err := autoRepo.UpdateSubsiteGroupAutoSyncRule(ctx, subsite.ID, rule)
	if err != nil {
		return nil, err
	}
	if updatedSub != nil {
		subsite = updatedSub
	}

	res := &SubsiteGroupAutoSyncResult{Rule: rule}
	if rule.Enabled && input.ApplyExisting {
		groups, listErr := s.repo.ListAdminDistributableGroups(ctx)
		if listErr != nil {
			return nil, listErr
		}
		for _, g := range groups {
			if !g.SubsiteDistributable {
				continue
			}
			upsertIn, valid := computeAutoSyncGroupUpsertInput(g, subsite, rule)
			if !valid {
				res.SkippedCount++
				continue
			}
			inserted, insErr := autoRepo.InsertSubsiteGroupConfigIfAbsent(ctx, subsite.ID, g.ID, upsertIn)
			if insErr != nil {
				logger.LegacyPrintf("service.subsite", "InsertSubsiteGroupConfigIfAbsent failed: subsite=%d group=%d err=%v", subsite.ID, g.ID, insErr)
				res.SkippedCount++
				continue
			}
			if inserted {
				res.AddedCount++
			} else {
				res.SkippedCount++
			}
		}
	}

	s.recordAudit(ctx, subsite.ID, actorID, "owner.group.auto_sync_rule", "subsite", fmt.Sprintf("%d", subsite.ID), map[string]any{
		"enabled":        rule.Enabled,
		"pricing_mode":   rule.PricingMode,
		"markup_value":   rule.MarkupValue,
		"apply_existing": input.ApplyExisting,
		"added_count":    res.AddedCount,
		"skipped_count":  res.SkippedCount,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return res, nil
}

// AutoSyncDistributableGroupToSubsites enlists a newly opened or revised active
// distributable group into every active subsite that enabled group_auto_sync_rule,
// strictly using ON CONFLICT DO NOTHING so existing owner edits are never touched.
func (s *SubsiteService) AutoSyncDistributableGroupToSubsites(ctx context.Context, groupID int64) int {
	if s == nil || s.repo == nil || groupID <= 0 {
		return 0
	}
	autoRepo, ok := s.repo.(subsiteGroupAutoSyncRepo)
	if !ok {
		return 0
	}
	groups, err := s.repo.ListAdminDistributableGroups(ctx)
	if err != nil {
		logger.LegacyPrintf("service.subsite", "AutoSyncDistributableGroupToSubsites list groups failed: group=%d err=%v", groupID, err)
		return 0
	}
	var target *DistributableGroupItem
	for i := range groups {
		if groups[i].ID == groupID {
			target = &groups[i]
			break
		}
	}
	if target == nil || !target.SubsiteDistributable {
		return 0
	}
	subsites, err := autoRepo.ListActiveAutoSyncSubsites(ctx)
	if err != nil {
		logger.LegacyPrintf("service.subsite", "AutoSyncDistributableGroupToSubsites list subsites failed: group=%d err=%v", groupID, err)
		return 0
	}
	added := 0
	for i := range subsites {
		sub := &subsites[i]
		if !sub.GroupAutoSyncRule.Enabled {
			continue
		}
		upsertIn, valid := computeAutoSyncGroupUpsertInput(*target, sub, sub.GroupAutoSyncRule)
		if !valid {
			continue
		}
		inserted, insErr := autoRepo.InsertSubsiteGroupConfigIfAbsent(ctx, sub.ID, target.ID, upsertIn)
		if insErr != nil {
			logger.LegacyPrintf("service.subsite", "AutoSyncDistributableGroupToSubsites insert failed: subsite=%d group=%d err=%v", sub.ID, target.ID, insErr)
			continue
		}
		if inserted {
			added++
			s.recordAudit(ctx, sub.ID, 0, "system.group.auto_sync_join", "group", fmt.Sprintf("%d", target.ID), map[string]any{
				"pricing_mode":    upsertIn.PricingMode,
				"markup_value":    upsertIn.MarkupValue,
				"rate_multiplier": upsertIn.RateMultiplier,
			}, "")
		}
	}
	if added > 0 {
		s.invalidateClusterCaches(ctx)
	}
	return added
}

// OnMainGroupCreated auto-enlists newly created distributable groups for opted-in subsites.
func (s *SubsiteService) OnMainGroupCreated(ctx context.Context, groupID int64) {
	if s == nil || groupID <= 0 {
		return
	}
	s.AutoSyncDistributableGroupToSubsites(ctx, groupID)
}

// ListSubsiteGroupRateChangesSince reads tenant-isolated 48h rate-change rows for a subsite.
func (s *SubsiteService) ListSubsiteGroupRateChangesSince(
	ctx context.Context,
	subsiteID int64,
	groupIDs []int64,
	since time.Time,
) ([]GroupRateChange, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 || len(groupIDs) == 0 {
		return []GroupRateChange{}, nil
	}
	reader, ok := s.repo.(SubsiteGroupRateHistoryReader)
	if !ok {
		return nil, fmt.Errorf("subsite rate history reader unavailable")
	}
	return reader.ListSubsiteGroupRateChangesSince(ctx, subsiteID, groupIDs, since)
}

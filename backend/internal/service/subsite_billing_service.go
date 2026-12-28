package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

type DistributableGroupItem struct {
	ID                       int64    `json:"id"`
	Name                     string   `json:"name"`
	Description              string   `json:"description"`
	Platform                 string   `json:"platform"`
	Status                   string   `json:"status"`
	RateMultiplier           float64  `json:"rate_multiplier"`
	SubsiteDistributable     bool     `json:"subsite_distributable"`
	SubsiteMinRateMultiplier *float64 `json:"subsite_min_rate_multiplier,omitempty"`
	EffectiveBaseRate        float64  `json:"effective_base_rate"`
}

type SubsiteGroupConfigView struct {
	GroupID                 int64    `json:"group_id"`
	GroupName               string   `json:"group_name"`
	Platform                string   `json:"platform"`
	PlatformBaseRate        float64  `json:"platform_base_rate"`
	MaxAllowedRate          float64  `json:"max_allowed_rate"`
	Enabled                 bool     `json:"enabled"`
	DisplayName             string   `json:"display_name"`
	Description             string   `json:"description"`
	PricingMode             string   `json:"pricing_mode"`
	MarkupValue             float64  `json:"markup_value"`
	ConfiguredRate          float64  `json:"configured_rate"`
	RateMultiplier          float64  `json:"rate_multiplier"`
	FloorBreached           bool     `json:"floor_breached"`
	SortOrder               int      `json:"sort_order"`
	ImageRateIndependent    bool     `json:"image_rate_independent"`
	ImageRateMultiplier     float64  `json:"image_rate_multiplier"`
	VideoRateIndependent    bool     `json:"video_rate_independent"`
	VideoRateMultiplier     float64  `json:"video_rate_multiplier"`
	PeakRateEnabled         bool     `json:"peak_rate_enabled"`
	PeakStart               string   `json:"peak_start"`
	PeakEnd                 string   `json:"peak_end"`
	PeakRateMultiplier      float64  `json:"peak_rate_multiplier"`
	HasCustomDisplayName    bool     `json:"-"`
	HasCustomDescription    bool     `json:"-"`
	UserRateMultiplier      *float64 `json:"-"`
	EffectiveRateMultiplier float64  `json:"-"`
}

type BatchGroupDistributionInput struct {
	GroupID                  int64    `json:"group_id"`
	SubsiteDistributable     bool     `json:"subsite_distributable"`
	SubsiteMinRateMultiplier *float64 `json:"subsite_min_rate_multiplier"`
}

type BatchSubsiteGroupConfigInput struct {
	GroupID int64 `json:"group_id"`
	SubsiteGroupConfigUpsertInput
}

type SubsiteGroupConfigUpsertInput struct {
	Enabled        bool    `json:"enabled"`
	DisplayName    string  `json:"display_name"`
	Description    string  `json:"description"`
	PricingMode    string  `json:"pricing_mode"`
	MarkupValue    float64 `json:"markup_value"`
	RateMultiplier float64 `json:"rate_multiplier"`
	SortOrder      int     `json:"sort_order"`
}

type SubsiteDownstreamUserItem struct {
	ID              int64     `json:"id"`
	Email           string    `json:"email"`
	Username        string    `json:"username"`
	Status          string    `json:"status"`
	Balance         float64   `json:"balance"`
	BonusBalance    float64   `json:"bonus_balance"`
	TotalRecharged  float64   `json:"total_recharged"`
	CustomRateCount int64     `json:"custom_rate_count"`
	CreatedAt       time.Time `json:"created_at"`
}

type SubsiteUserGroupRateItem struct {
	UserID           int64     `json:"user_id"`
	GroupID          int64     `json:"group_id"`
	GroupName        string    `json:"group_name"`
	Platform         string    `json:"platform"`
	PlatformBaseRate float64   `json:"platform_base_rate"`
	SubsiteRate      float64   `json:"subsite_rate"`
	RateMultiplier   float64   `json:"rate_multiplier"`
	MaxAllowedRate   float64   `json:"max_allowed_rate"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type SubsiteCommissionLedgerItem struct {
	ID             int64      `json:"id"`
	SubsiteID      int64      `json:"subsite_id"`
	SourceType     string     `json:"source_type"`
	SourceRefID    string     `json:"source_ref_id"`
	UserID         *int64     `json:"user_id,omitempty"`
	UserEmail      string     `json:"user_email,omitempty"`
	GroupID        *int64     `json:"group_id,omitempty"`
	OrderID        *int64     `json:"order_id,omitempty"`
	FundingScope   string     `json:"funding_scope"`
	BilledAmount   float64    `json:"billed_amount"`
	PlatformCost   float64    `json:"platform_cost"`
	SpreadAmount   float64    `json:"spread_amount"`
	ReversedAmount float64    `json:"reversed_amount"`
	AbsorbedAmount float64    `json:"absorbed_amount"`
	Status         string     `json:"status"`
	ThawAt         *time.Time `json:"thaw_at,omitempty"`
	ThawedAt       *time.Time `json:"thawed_at,omitempty"`
	Note           string     `json:"note"`
	CreatedAt      time.Time  `json:"created_at"`
}

type SubsiteCommissionLedgerFilter struct {
	SubsiteID  int64
	SourceType string
	Status     string
	Search     string
	Params     pagination.PaginationParams
}

type SubsiteUsageDailyItem struct {
	BucketDate     string  `json:"bucket_date"`
	Requests       int64   `json:"requests"`
	Tokens         int64   `json:"tokens"`
	BilledAmount   float64 `json:"billed_amount"`
	PlatformCost   float64 `json:"platform_cost"`
	SpreadAmount   float64 `json:"spread_amount"`
	RechargeAmount float64 `json:"recharge_amount"`
	NewUsers       int64   `json:"new_users"`
}

type SubsiteBillingResolution struct {
	SubsiteID               int64
	OwnerUserID             int64
	SubsiteStatus           string
	MaxMarkupRatio          float64
	Distributable           bool
	GroupEnabled            bool
	PlatformBaseRate        float64
	PricingMode             string
	MarkupValue             float64
	SubsiteRate             float64
	EffectiveRate           float64
	FreezeDays              int
	InviteRebateRatePercent *float64
	RebateMode              string
	InviteRebateEnabled     *bool
	DisplayName             string
	Description             string
	HasCustomDisplayName    bool
	HasCustomDescription    bool
}

type SubsiteUsageCommissionInput struct {
	RequestID                       string
	UserID                          int64
	GroupID                         int64
	BilledAmount                    float64
	TotalTokens                     int64
	OccurredAt                      time.Time
	SnapshotSubsiteID               int64
	SnapshotPlatformBaseRate        float64
	SnapshotEffectiveRate           float64
	SnapshotFreezeDays              int
	SnapshotInviteRebateRatePercent *float64
}

type SubsiteAutoPriceFollowChange struct {
	SubsiteID int64
	OldRate   float64
	NewRate   float64
}

type subsiteAutoPriceFollowRepo interface {
	SyncFixedSubsitePricesOnMainRateIncrease(ctx context.Context, groupID int64, oldMainRate, newMainRate float64) ([]SubsiteAutoPriceFollowChange, error)
}

type subsiteDistributionFloorFollowRepo interface {
	SyncFixedSubsitePricesOnDistributionFloorIncrease(ctx context.Context, groupID int64, oldRawFloor, newRawFloor float64) ([]SubsiteAutoPriceFollowChange, error)
}

type subsiteNonStandardDistributionCleanupRepo interface {
	ClearGroupDistributionIfNonStandard(ctx context.Context, groupID int64) error
}

type subsiteMainGroupDistributionReader interface {
	GetMainGroupDistributionFloor(ctx context.Context, groupID int64) (distributable bool, rawBaseRate float64, found bool, err error)
}

// --- User Attribution & Login Isolation ---

func (s *SubsiteService) GetUserSubsiteID(ctx context.Context, userID int64) (int64, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return 0, nil
	}
	cacheKey := fmt.Sprintf("u:%d", userID)
	if s.userCache != nil {
		if cached, hit := s.userCache.Get(cacheKey); hit {
			if entry, ok := cached.(cachedUserSubsiteEntry); ok {
				return entry.subsiteID, nil
			}
		}
	}
	gen := s.userCacheGen.Load()
	val, err, _ := s.sf.Do("subsite:user:"+cacheKey, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		sidPtr, repoErr := s.repo.GetUserSubsiteID(lookupCtx, userID)
		if repoErr != nil {
			return int64(0), repoErr
		}
		var sid int64
		if sidPtr != nil && *sidPtr > 0 {
			sid = *sidPtr
		}
		if s.userCache != nil && s.userCacheGen.Load() == gen {
			s.userCache.Set(cacheKey, cachedUserSubsiteEntry{subsiteID: sid}, subsitePricingCacheTTL)
		}
		return sid, nil
	})
	if err != nil {
		return 0, err
	}
	sid, _ := val.(int64)
	return sid, nil
}

func (s *SubsiteService) BindNewUserToSubsite(ctx context.Context, userID, subsiteID int64) {
	if s == nil || s.repo == nil || userID <= 0 || subsiteID <= 0 {
		return
	}
	bound, err := s.repo.BindUserToSubsiteIfEmpty(ctx, userID, subsiteID)
	if err != nil {
		logger.LegacyPrintf("service.subsite", "BindNewUserToSubsite failed: user=%d subsite=%d err=%v", userID, subsiteID, err)
		return
	}
	if bound && s.userCache != nil {
		s.userCache.Set(fmt.Sprintf("u:%d", userID), cachedUserSubsiteEntry{subsiteID: subsiteID}, subsitePricingCacheTTL)
	}
}

// ValidateLoginTenant enforces site login & request tenant isolation:
//  1. On a subsite domain: only active subsite downstream users or the subsite owner may access.
//  2. On the main-site domain: downstream users bound to a subsite (users.subsite_id > 0) may not
//     log in or present a JWT on the main site (admins and subsite owners have subsite_id = NULL).
func (s *SubsiteService) ValidateLoginTenant(ctx context.Context, user *User) error {
	if s == nil || user == nil || user.ID <= 0 {
		return nil
	}
	tenant, ok := SubsiteTenantFromContext(ctx)
	if !ok || tenant == nil {
		if user.IsAdmin() {
			return nil
		}
		sid, err := s.GetUserSubsiteID(ctx, user.ID)
		if err != nil {
			return err
		}
		if sid > 0 {
			return ErrSubsiteAccountMismatch
		}
		return nil
	}
	if !tenant.IsActive() {
		return ErrSubsiteInactive
	}
	if user.ID == tenant.OwnerUserID {
		return nil
	}
	sid, err := s.GetUserSubsiteID(ctx, user.ID)
	if err != nil {
		return err
	}
	if sid == tenant.ID {
		return nil
	}
	return ErrSubsiteAccountMismatch
}

// --- Admin L0 Distribution & Freeze Management ---

func (s *SubsiteService) ListAdminDistributableGroups(ctx context.Context) ([]DistributableGroupItem, error) {
	if s == nil || s.repo == nil {
		return nil, ErrSubsiteNotFound
	}
	return s.repo.ListAdminDistributableGroups(ctx)
}

func (s *SubsiteService) AdminUpdateGroupDistribution(
	ctx context.Context,
	groupID int64,
	adminID int64,
	distributable bool,
	minRate *float64,
	ip string,
) (*DistributableGroupItem, error) {
	if s == nil || s.repo == nil || groupID <= 0 {
		return nil, ErrSubsiteInvalidInput
	}
	if minRate != nil {
		if math.IsNaN(*minRate) || math.IsInf(*minRate, 0) || *minRate <= 0 || *minRate > subsiteMaxDBRateMultiplier {
			return nil, ErrSubsiteRateOutOfRange
		}
	}
	var oldFloor float64
	var hadOldFloor bool
	if reader, ok := s.repo.(subsiteMainGroupDistributionReader); ok {
		if _, rawFloor, found, fErr := reader.GetMainGroupDistributionFloor(ctx, groupID); fErr == nil && found {
			oldFloor = rawFloor
			hadOldFloor = true
		}
	}
	updated, err := s.repo.UpdateGroupDistribution(ctx, groupID, distributable, minRate)
	if err != nil {
		return nil, err
	}
	if hadOldFloor && updated != nil && updated.EffectiveBaseRate > oldFloor+1e-9 {
		s.syncSubsitePricesOnDistributionFloorIncrease(ctx, groupID, oldFloor, updated.EffectiveBaseRate)
	}
	if distributable {
		s.AutoSyncDistributableGroupToSubsites(ctx, groupID)
	}
	s.invalidateClusterCaches(ctx)
	_ = adminID
	_ = ip
	return updated, nil
}

func (s *SubsiteService) AdminBatchUpdateGroupDistribution(
	ctx context.Context,
	adminID int64,
	items []BatchGroupDistributionInput,
	ip string,
) ([]DistributableGroupItem, error) {
	if s == nil || s.repo == nil || len(items) == 0 || len(items) > 500 {
		return nil, ErrSubsiteInvalidInput
	}
	for i := range items {
		if items[i].GroupID <= 0 {
			return nil, ErrSubsiteInvalidInput
		}
		if items[i].SubsiteMinRateMultiplier != nil {
			v := *items[i].SubsiteMinRateMultiplier
			if math.IsNaN(v) || math.IsInf(v, 0) || v <= 0 || v > subsiteMaxDBRateMultiplier {
				return nil, ErrSubsiteRateOutOfRange
			}
		}
	}
	reader, hasReader := s.repo.(subsiteMainGroupDistributionReader)
	for i := range items {
		var oldFloor float64
		var hadOldFloor bool
		if hasReader {
			if _, rawFloor, found, fErr := reader.GetMainGroupDistributionFloor(ctx, items[i].GroupID); fErr == nil && found {
				oldFloor = rawFloor
				hadOldFloor = true
			}
		}
		updated, err := s.repo.UpdateGroupDistribution(ctx, items[i].GroupID, items[i].SubsiteDistributable, items[i].SubsiteMinRateMultiplier)
		if err != nil {
			return nil, err
		}
		if hadOldFloor && updated != nil && updated.EffectiveBaseRate > oldFloor+1e-9 {
			s.syncSubsitePricesOnDistributionFloorIncrease(ctx, items[i].GroupID, oldFloor, updated.EffectiveBaseRate)
		}
		if items[i].SubsiteDistributable {
			s.AutoSyncDistributableGroupToSubsites(ctx, items[i].GroupID)
		}
	}
	s.invalidateClusterCaches(ctx)
	_ = adminID
	_ = ip
	return s.repo.ListAdminDistributableGroups(ctx)
}

func (s *SubsiteService) AdminThawSubsiteCommissions(ctx context.Context, subsiteID, adminID int64, force bool, note, ip string) (int64, float64, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return 0, 0, ErrSubsiteInvalidInput
	}
	var cnt int64
	var amt float64
	var err error
	if force {
		cnt, amt, err = s.repo.ForceThawCommissionsAtomic(ctx, subsiteID)
	} else {
		cnt, amt, err = s.repo.ThawDueCommissionsAtomic(ctx, subsiteID)
	}
	if err != nil {
		return 0, 0, err
	}
	if cnt > 0 {
		action := "admin.commission.thaw"
		if force {
			action = "admin.commission.force_thaw"
		}
		meta := map[string]any{
			"count":  cnt,
			"amount": amt,
			"force":  force,
		}
		if cleanNote := SanitizeSubsitePlainText(note, 300); cleanNote != "" {
			meta["note"] = cleanNote
		}
		s.recordAudit(ctx, subsiteID, adminID, action, "subsite", fmt.Sprintf("%d", subsiteID), meta, ip)
	}
	return cnt, amt, nil
}

// --- Owner L1/L2 Pricing & User Management ---

func formatSubsiteRateOutOfRangeError(groupName string, minBaseRate, capBaseRate, maxMarkup, candidate float64) error {
	if minBaseRate <= 0 || capBaseRate <= 0 {
		return ErrSubsiteRateOutOfRange
	}
	if maxMarkup < 1 {
		maxMarkup = 1
	}
	if capBaseRate < minBaseRate {
		capBaseRate = minBaseRate
	}
	maxAllowed := QuantizeUsageBillingAmount(capBaseRate * maxMarkup)
	name := strings.TrimSpace(groupName)
	if name == "" {
		return infraerrors.BadRequest(
			ErrSubsiteRateOutOfRange.Reason,
			fmt.Sprintf("售价倍率 %gx 超出允许范围（底价 %gx ~ 上限 %gx）", candidate, minBaseRate, maxAllowed),
		)
	}
	return infraerrors.BadRequest(
		ErrSubsiteRateOutOfRange.Reason,
		fmt.Sprintf("分组「%s」售价倍率 %gx 超出允许范围（底价 %gx ~ 上限 %gx）", name, candidate, minBaseRate, maxAllowed),
	)
}

func validateSubsiteMarkupRateWithCap(minBaseRate, capBaseRate, maxMarkup, candidate float64) error {
	if minBaseRate <= 0 || capBaseRate <= 0 || math.IsNaN(candidate) || math.IsInf(candidate, 0) {
		return ErrSubsiteRateOutOfRange
	}
	if maxMarkup < 1 {
		maxMarkup = 1
	}
	if capBaseRate < minBaseRate {
		capBaseRate = minBaseRate
	}
	maxAllowed := QuantizeUsageBillingAmount(capBaseRate * maxMarkup)
	if candidate+1e-9 < minBaseRate || candidate-1e-9 > maxAllowed {
		return ErrSubsiteRateOutOfRange
	}
	return nil
}

func (s *SubsiteService) ListOwnerGroups(ctx context.Context, subsite *Subsite) ([]SubsiteGroupConfigView, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	return s.repo.ListSubsiteGroupConfigs(ctx, subsite.ID)
}

func normalizeAndValidateSubsiteGroupUpsertInput(
	target DistributableGroupItem,
	subsite *Subsite,
	input *SubsiteGroupConfigUpsertInput,
) error {
	ownerFloor := EffectiveSubsiteBaseRate(target.EffectiveBaseRate, subsite.DiscountRate)
	capBase := math.Max(target.EffectiveBaseRate, ownerFloor)
	mode := NormalizeSubsitePricingMode(input.PricingMode)
	input.PricingMode = mode
	if mode == SubsitePricingModeMarkupPercent || mode == SubsitePricingModeMarkupDelta {
		if math.IsNaN(input.MarkupValue) || math.IsInf(input.MarkupValue, 0) || input.MarkupValue < 0 {
			return ErrSubsiteRateOutOfRange
		}
		var candidate float64
		if mode == SubsitePricingModeMarkupPercent {
			if input.MarkupValue > 10000 {
				return ErrSubsiteRateOutOfRange
			}
			input.MarkupValue = math.Round(input.MarkupValue*100) / 100
			candidate = QuantizeUsageBillingAmount(ownerFloor * (1.0 + input.MarkupValue/100.0))
		} else {
			input.MarkupValue = QuantizeUsageBillingAmount(input.MarkupValue)
			candidate = QuantizeUsageBillingAmount(ownerFloor + input.MarkupValue)
		}
		if err := validateSubsiteMarkupRateWithCap(ownerFloor, capBase, subsite.MaxMarkupRatio, candidate); err != nil {
			return formatSubsiteRateOutOfRangeError(target.Name, ownerFloor, capBase, subsite.MaxMarkupRatio, candidate)
		}
		input.RateMultiplier = candidate
		return nil
	}
	input.MarkupValue = 0
	if err := validateSubsiteMarkupRateWithCap(ownerFloor, capBase, subsite.MaxMarkupRatio, input.RateMultiplier); err != nil {
		return formatSubsiteRateOutOfRangeError(target.Name, ownerFloor, capBase, subsite.MaxMarkupRatio, input.RateMultiplier)
	}
	return nil
}

func (s *SubsiteService) UpsertOwnerGroupConfig(
	ctx context.Context,
	subsite *Subsite,
	actorID, groupID int64,
	input SubsiteGroupConfigUpsertInput,
	ip string,
) (*SubsiteGroupConfigView, error) {
	if s == nil || s.repo == nil || subsite == nil || groupID <= 0 {
		return nil, ErrSubsiteInvalidInput
	}
	groups, err := s.repo.ListAdminDistributableGroups(ctx)
	if err != nil {
		return nil, err
	}
	var target *DistributableGroupItem
	for i := range groups {
		if groups[i].ID == groupID {
			target = &groups[i]
			break
		}
	}
	if target == nil || !target.SubsiteDistributable {
		return nil, ErrSubsiteGroupNotDistributable
	}
	if err := normalizeAndValidateSubsiteGroupUpsertInput(*target, subsite, &input); err != nil {
		return nil, err
	}
	input.DisplayName = SanitizeSubsitePlainText(input.DisplayName, 120)
	input.Description = SanitizeSubsitePlainText(input.Description, 2000)

	updated, err := s.repo.UpsertSubsiteGroupConfig(ctx, subsite.ID, groupID, input)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.group.upsert", "group", fmt.Sprintf("%d", groupID), map[string]any{
		"enabled":         updated.Enabled,
		"pricing_mode":    updated.PricingMode,
		"markup_value":    updated.MarkupValue,
		"rate_multiplier": updated.RateMultiplier,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

func (s *SubsiteService) BatchUpsertOwnerGroupConfigs(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	items []BatchSubsiteGroupConfigInput,
	ip string,
) ([]SubsiteGroupConfigView, error) {
	if s == nil || s.repo == nil || subsite == nil || len(items) == 0 || len(items) > 500 {
		return nil, ErrSubsiteInvalidInput
	}
	groups, err := s.repo.ListAdminDistributableGroups(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[int64]DistributableGroupItem, len(groups))
	for i := range groups {
		byID[groups[i].ID] = groups[i]
	}
	for i := range items {
		if items[i].GroupID <= 0 {
			return nil, ErrSubsiteInvalidInput
		}
		target, ok := byID[items[i].GroupID]
		if !ok || !target.SubsiteDistributable {
			return nil, ErrSubsiteGroupNotDistributable
		}
		if err := normalizeAndValidateSubsiteGroupUpsertInput(target, subsite, &items[i].SubsiteGroupConfigUpsertInput); err != nil {
			return nil, err
		}
	}
	for i := range items {
		clean := items[i].SubsiteGroupConfigUpsertInput
		clean.DisplayName = SanitizeSubsitePlainText(clean.DisplayName, 120)
		clean.Description = SanitizeSubsitePlainText(clean.Description, 2000)
		if _, err := s.repo.UpsertSubsiteGroupConfig(ctx, subsite.ID, items[i].GroupID, clean); err != nil {
			return nil, err
		}
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.group.batch_upsert", "group", "batch", map[string]any{
		"count": len(items),
	}, ip)
	s.invalidateClusterCaches(ctx)
	return s.repo.ListSubsiteGroupConfigs(ctx, subsite.ID)
}

func (s *SubsiteService) ListOwnerUsers(ctx context.Context, subsite *Subsite, search, status string, params pagination.PaginationParams) ([]SubsiteDownstreamUserItem, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.repo.ListSubsiteUsers(ctx, subsite.ID, search, status, params)
}

func (s *SubsiteService) UpdateOwnerUserStatus(ctx context.Context, subsite *Subsite, actorID, targetUserID int64, status, ip string) error {
	if s == nil || s.repo == nil || subsite == nil || targetUserID <= 0 {
		return ErrSubsiteInvalidInput
	}
	clean := strings.ToLower(strings.TrimSpace(status))
	if clean != StatusActive && clean != StatusDisabled {
		return ErrSubsiteInvalidInput
	}
	if targetUserID == subsite.OwnerUserID {
		return ErrSubsiteInvalidInput
	}
	if err := s.repo.UpdateSubsiteUserStatus(ctx, subsite.ID, targetUserID, clean); err != nil {
		return err
	}
	if s.authCacheInvalidator != nil {
		s.authCacheInvalidator.InvalidateAuthCacheByUserID(ctx, targetUserID)
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.user.status", "user", fmt.Sprintf("%d", targetUserID), map[string]any{
		"status": clean,
	}, ip)
	return nil
}

func (s *SubsiteService) ListOwnerUserGroupRates(ctx context.Context, subsite *Subsite, targetUserID int64) ([]SubsiteUserGroupRateItem, error) {
	if s == nil || s.repo == nil || subsite == nil || targetUserID <= 0 {
		return nil, ErrSubsiteInvalidInput
	}
	sid, err := s.GetUserSubsiteID(ctx, targetUserID)
	if err != nil {
		return nil, err
	}
	if sid != subsite.ID {
		return nil, ErrSubsiteTargetUserNotFound
	}
	return s.repo.ListSubsiteUserGroupRates(ctx, subsite.ID, targetUserID)
}

func (s *SubsiteService) SetOwnerUserGroupRate(ctx context.Context, subsite *Subsite, actorID, targetUserID, groupID int64, rate float64, ip string) error {
	if s == nil || s.repo == nil || subsite == nil || targetUserID <= 0 || groupID <= 0 {
		return ErrSubsiteInvalidInput
	}
	sid, err := s.GetUserSubsiteID(ctx, targetUserID)
	if err != nil {
		return err
	}
	if sid != subsite.ID {
		return ErrSubsiteTargetUserNotFound
	}
	groups, err := s.repo.ListAdminDistributableGroups(ctx)
	if err != nil {
		return err
	}
	var target *DistributableGroupItem
	for i := range groups {
		if groups[i].ID == groupID {
			target = &groups[i]
			break
		}
	}
	if target == nil || !target.SubsiteDistributable {
		return ErrSubsiteGroupNotDistributable
	}
	ownerFloor := EffectiveSubsiteBaseRate(target.EffectiveBaseRate, subsite.DiscountRate)
	if err := validateSubsiteMarkupRateWithCap(ownerFloor, target.EffectiveBaseRate, subsite.MaxMarkupRatio, rate); err != nil {
		return formatSubsiteRateOutOfRangeError(target.Name, ownerFloor, target.EffectiveBaseRate, subsite.MaxMarkupRatio, rate)
	}
	if err := s.repo.UpsertSubsiteUserGroupRate(ctx, subsite.ID, targetUserID, groupID, rate); err != nil {
		return err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.user_rate.set", "user_group_rate", fmt.Sprintf("%d:%d", targetUserID, groupID), map[string]any{
		"rate_multiplier": rate,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return nil
}

func (s *SubsiteService) DeleteOwnerUserGroupRate(ctx context.Context, subsite *Subsite, actorID, targetUserID, groupID int64, ip string) error {
	if s == nil || s.repo == nil || subsite == nil || targetUserID <= 0 || groupID <= 0 {
		return ErrSubsiteInvalidInput
	}
	if err := s.repo.DeleteSubsiteUserGroupRate(ctx, subsite.ID, targetUserID, groupID); err != nil {
		return err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.user_rate.delete", "user_group_rate", fmt.Sprintf("%d:%d", targetUserID, groupID), nil, ip)
	s.invalidateClusterCaches(ctx)
	return nil
}

// --- Gateway Billing Pricing Resolution & Spread Commission ---

func (s *SubsiteService) ResolveUserEffectiveGroupRate(ctx context.Context, userID, groupID int64, groupDefaultMultiplier float64) (float64, *SubsiteBillingResolution, bool) {
	if s == nil || s.repo == nil || userID <= 0 || groupID <= 0 {
		return groupDefaultMultiplier, nil, false
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil || subsiteID <= 0 {
		return groupDefaultMultiplier, nil, false
	}

	cacheKey := fmt.Sprintf("%d:%d:%d", subsiteID, userID, groupID)
	if s.pricingCache != nil {
		if cached, hit := s.pricingCache.Get(cacheKey); hit {
			if entry, ok := cached.(cachedSubsitePricingEntry); ok {
				if !entry.found || entry.res == nil {
					return groupDefaultMultiplier, nil, true
				}
				cp := *entry.res
				if !subsiteResolutionAllowsCustomRate(&cp) || cp.EffectiveRate <= 0 {
					return groupDefaultMultiplier, &cp, true
				}
				return cp.EffectiveRate, &cp, true
			}
		}
	}

	gen := s.pricingGen.Load()
	val, resErr, _ := s.sf.Do("subsite:price:"+cacheKey, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		res, repoErr := s.repo.ResolveSubsiteGroupPricing(lookupCtx, subsiteID, userID, groupID)
		if repoErr != nil {
			return nil, repoErr
		}
		entry := cachedSubsitePricingEntry{found: res != nil, res: res}
		if s.pricingCache != nil && s.pricingGen.Load() == gen {
			s.pricingCache.Set(cacheKey, entry, subsitePricingCacheTTL)
		}
		return entry, nil
	})
	if resErr != nil {
		return groupDefaultMultiplier, nil, true
	}
	entry, _ := val.(cachedSubsitePricingEntry)
	if !entry.found || entry.res == nil {
		return groupDefaultMultiplier, nil, true
	}
	cp := *entry.res
	if !subsiteResolutionAllowsCustomRate(&cp) {
		return groupDefaultMultiplier, &cp, true
	}
	if cp.EffectiveRate <= 0 {
		return groupDefaultMultiplier, &cp, true
	}
	return cp.EffectiveRate, &cp, true
}

// subsiteResolutionAllowsCustomRate 只有分站正常运营、分组允许分销且站长已启用该分组时，
// 才使用分站定价；否则一律回落主站零售倍率，防止未上架分组按分销底价结算。
func subsiteResolutionAllowsCustomRate(res *SubsiteBillingResolution) bool {
	return res != nil && res.SubsiteStatus == SubsiteStatusActive && res.Distributable && res.GroupEnabled
}

// IsGroupAvailableForUser reports whether groupID is currently active and listed
// for userID's subsite. For non-subsite users (or when subsite service is unconfigured),
// it returns (true, false, nil).
func (s *SubsiteService) IsGroupAvailableForUser(ctx context.Context, userID, groupID int64) (allowed bool, isSubsiteUser bool, err error) {
	if s == nil || s.repo == nil || userID <= 0 || groupID <= 0 {
		return true, false, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return false, false, err
	}
	if subsiteID <= 0 {
		return true, false, nil
	}
	_, res, _ := s.ResolveUserEffectiveGroupRate(ctx, userID, groupID, 1.0)
	return subsiteResolutionAllowsCustomRate(res), true, nil
}

func effectiveRateFromSubsiteView(view SubsiteGroupConfigView) float64 {
	if view.EffectiveRateMultiplier > 0 {
		return view.EffectiveRateMultiplier
	}
	if view.UserRateMultiplier != nil && *view.UserRateMultiplier > 0 {
		return *view.UserRateMultiplier
	}
	return view.RateMultiplier
}

func stripGroupI18nOverrides(src GroupI18n, stripName, stripDesc bool) GroupI18n {
	if len(src) == 0 || (!stripName && !stripDesc) {
		return src
	}
	if stripName && stripDesc {
		return nil
	}
	out := make(GroupI18n, len(src))
	for locale, text := range src {
		if stripName {
			text.Name = ""
		}
		if stripDesc {
			text.Description = ""
		}
		if text.Name != "" || text.Description != "" {
			out[locale] = text
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// ApplySubsiteGroupView applies subsite-level presentation (display name, description,
// and standard subsite selling rate) to g without ever leaking the main-site base rate
// or mixing user-specific VIP overrides into the base group rate.
// Main-site peak/off-peak schedules remain visible because subsite traffic follows them.
func ApplySubsiteGroupView(g *Group, view SubsiteGroupConfigView) {
	if g == nil {
		return
	}
	g.Name, g.Description, g.I18n, g.RateMultiplier = applySubsitePresentation(
		g.Name, g.Description, g.I18n, g.RateMultiplier, view,
	)
	effectiveFloor := effectiveRateFromSubsiteView(view)
	if effectiveFloor <= 0 {
		effectiveFloor = g.RateMultiplier
	}
	g.ImageRateIndependent, g.ImageRateMultiplier, g.VideoRateIndependent, g.VideoRateMultiplier =
		alignSubsiteMediaRates(effectiveFloor, g.ImageRateIndependent, g.ImageRateMultiplier, g.VideoRateIndependent, g.VideoRateMultiplier)
}

// ApplySubsitePlazaGroupView applies subsite-level presentation to a model-plaza group.
// The user's effective subsite rate (including VIP overrides) is the billing floor. Higher
// main-site independent media rates and main-site peak/off-peak schedules remain visible so
// the plaza matches gateway billing.
func ApplySubsitePlazaGroupView(g *PlazaGroup, view SubsiteGroupConfigView) {
	if g == nil {
		return
	}
	g.Name, g.Description, g.I18n, g.RateMultiplier = applySubsitePresentation(
		g.Name, g.Description, g.I18n, g.RateMultiplier, view,
	)
	effectiveFloor := effectiveRateFromSubsiteView(view)
	if effectiveFloor <= 0 {
		effectiveFloor = g.RateMultiplier
	}
	g.ImageRateIndependent, g.ImageRateMultiplier, g.VideoRateIndependent, g.VideoRateMultiplier =
		alignSubsiteMediaRates(effectiveFloor, g.ImageRateIndependent, g.ImageRateMultiplier, g.VideoRateIndependent, g.VideoRateMultiplier)
}

func alignSubsiteMediaRates(
	subsiteFloor float64,
	imgInd bool,
	imgRate float64,
	vidInd bool,
	vidRate float64,
) (bool, float64, bool, float64) {
	if !imgInd || imgRate <= subsiteFloor {
		imgInd = false
		imgRate = 0
	}
	if !vidInd || vidRate <= subsiteFloor {
		vidInd = false
		vidRate = 0
	}
	return imgInd, imgRate, vidInd, vidRate
}

// subsiteCommissionSnapshotForBilling aligns the commission rate snapshot with the actual
// billing mode used for the request. When a main-site independent image/video rate applies,
// platformBaseRate becomes max(mainMediaRate, subsiteRes.PlatformBaseRate) and effectiveRate
// becomes the actual charged media multiplier so subsite owners never draw text-rate spread
// out of main-site media floors.
func subsiteCommissionSnapshotForBilling(
	res *SubsiteBillingResolution,
	group *Group,
	billingMode string,
	actualMediaRate float64,
) *SubsiteBillingResolution {
	if res == nil || group == nil {
		return res
	}
	var mainMediaRate float64
	switch billingMode {
	case string(BillingModeImage):
		if !group.ImageRateIndependent {
			return res
		}
		mainMediaRate = group.ImageRateMultiplier
	case string(BillingModeVideo):
		if !group.VideoRateIndependent {
			return res
		}
		mainMediaRate = group.VideoRateMultiplier
	default:
		return res
	}
	if actualMediaRate <= 0 {
		return res
	}
	cp := *res
	cp.PlatformBaseRate = math.Max(mainMediaRate, res.PlatformBaseRate)
	cp.EffectiveRate = actualMediaRate
	return &cp
}

// ResolveProfitControlDownstreamRate returns the platform's net realized downstream multiplier
// for a subsite distribution request so profit control gates account for partner wholesale
// discounts and hybrid invite rebates rather than assuming main-site retail rates.
func (s *SubsiteService) ResolveProfitControlDownstreamRate(ctx context.Context, userID, groupID int64, groupDefaultMultiplier float64) (float64, bool) {
	if s == nil || s.repo == nil || userID <= 0 || groupID <= 0 {
		return groupDefaultMultiplier, false
	}
	_, res, isSub := s.ResolveUserEffectiveGroupRate(ctx, userID, groupID, groupDefaultMultiplier)
	if !isSub {
		return groupDefaultMultiplier, false
	}
	if !subsiteResolutionAllowsCustomRate(res) {
		return groupDefaultMultiplier, true
	}
	netRate := res.PlatformBaseRate
	if netRate <= 0 {
		netRate = groupDefaultMultiplier
	}
	rebatePct := s.resolveEffectiveInviteRebateRatePercentForBilling(ctx, res.SubsiteID, res, nil)
	if rebatePct > 0 && res.EffectiveRate > 0 {
		afterRebate := res.EffectiveRate * math.Max(0, 1.0-rebatePct/100.0)
		if afterRebate < netRate {
			netRate = afterRebate
		}
	}
	return math.Max(0, netRate), true
}

func applySubsitePresentation(
	name, description string,
	i18n GroupI18n,
	rateMultiplier float64,
	view SubsiteGroupConfigView,
) (string, string, GroupI18n, float64) {
	customName := view.HasCustomDisplayName ||
		(strings.TrimSpace(view.DisplayName) != "" && strings.TrimSpace(view.GroupName) != "" && strings.TrimSpace(view.DisplayName) != strings.TrimSpace(view.GroupName))
	customDesc := view.HasCustomDescription
	if strings.TrimSpace(view.DisplayName) != "" {
		name = view.DisplayName
	}
	if customDesc || strings.TrimSpace(view.Description) != "" {
		description = view.Description
	}
	if customName || customDesc {
		i18n = stripGroupI18nOverrides(i18n, customName, customDesc)
	}
	if view.RateMultiplier > 0 {
		rateMultiplier = view.RateMultiplier
	}
	return name, description, i18n, rateMultiplier
}

func (s *SubsiteService) FilterAndEnrichGroupsForUser(ctx context.Context, userID int64, groups []Group) ([]Group, bool, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return groups, false, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return groups, false, err
	}
	if subsiteID <= 0 {
		return groups, false, nil
	}
	cfgMap, err := s.repo.ListEffectiveSubsiteRatesForUser(ctx, subsiteID, userID)
	if err != nil {
		return nil, true, err
	}
	out := make([]Group, 0, len(groups))
	for _, g := range groups {
		view, ok := cfgMap[g.ID]
		if !ok || !view.Enabled {
			continue
		}
		enriched := g
		ApplySubsiteGroupView(&enriched, view)
		out = append(out, enriched)
	}
	return out, true, nil
}

// GetSubsiteGroupViewsForUser returns the subsite group config map for a downstream user.
// Main-site users receive (nil, false, nil).
func (s *SubsiteService) GetSubsiteGroupViewsForUser(ctx context.Context, userID int64) (map[int64]SubsiteGroupConfigView, bool, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, false, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return nil, false, err
	}
	if subsiteID <= 0 {
		return nil, false, nil
	}
	cfgMap, err := s.repo.ListEffectiveSubsiteRatesForUser(ctx, subsiteID, userID)
	if err != nil {
		return nil, true, err
	}
	return cfgMap, true, nil
}

// GetSubsiteGroupViewsForSubsite returns the subsite group config map for an anonymous
// visitor on a subsite domain (without user-specific VIP overrides).
func (s *SubsiteService) GetSubsiteGroupViewsForSubsite(ctx context.Context, subsiteID int64) (map[int64]SubsiteGroupConfigView, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, nil
	}
	return s.repo.ListEffectiveSubsiteRatesForUser(ctx, subsiteID, 0)
}

// EnrichGroupsForUserInPlace rewrites each non-nil group in place using the user's subsite
// pricing & naming configuration (including previously configured but now delisted groups,
// so legacy keys or usage logs never fall back to exposing main-site base rates).
// Callers must pass cloned *Group pointers to avoid mutating shared caches.
func (s *SubsiteService) EnrichGroupsForUserInPlace(ctx context.Context, userID int64, groups []*Group) (bool, error) {
	if len(groups) == 0 {
		return false, nil
	}
	cfgMap, isSub, err := s.GetSubsiteGroupViewsForUser(ctx, userID)
	if err != nil || !isSub {
		return isSub, err
	}
	for _, g := range groups {
		if g == nil || g.ID <= 0 {
			continue
		}
		if view, ok := cfgMap[g.ID]; ok {
			ApplySubsiteGroupView(g, view)
		}
	}
	return true, nil
}

func (s *SubsiteService) GetEffectiveGroupRatesForUser(ctx context.Context, userID int64) (map[int64]float64, bool, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, false, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return nil, false, err
	}
	if subsiteID <= 0 {
		return nil, false, nil
	}
	cfgMap, err := s.repo.ListEffectiveSubsiteRatesForUser(ctx, subsiteID, userID)
	if err != nil {
		return nil, true, err
	}
	rates := make(map[int64]float64, len(cfgMap))
	for gid, view := range cfgMap {
		if eff := effectiveRateFromSubsiteView(view); view.Enabled && eff > 0 {
			rates[gid] = eff
		}
	}
	return rates, true, nil
}

// GetCustomGroupRatesForUser returns ONLY explicit per-user rate overrides configured by
// the subsite owner that differ from the subsite's standard selling rate. Ordinary
// downstream users receive an empty map so UI never renders strikethrough comparisons
// against platform/main-site base rates.
func (s *SubsiteService) GetCustomGroupRatesForUser(ctx context.Context, userID int64) (map[int64]float64, bool, error) {
	cfgMap, isSub, err := s.GetSubsiteGroupViewsForUser(ctx, userID)
	if err != nil || !isSub {
		return nil, isSub, err
	}
	rates := make(map[int64]float64)
	for gid, view := range cfgMap {
		if !view.Enabled || view.UserRateMultiplier == nil || *view.UserRateMultiplier <= 0 {
			continue
		}
		custom := *view.UserRateMultiplier
		if math.Abs(custom-view.RateMultiplier) > 1e-9 {
			rates[gid] = custom
		}
	}
	return rates, true, nil
}

// ResolveBillingPresentationForUser returns subsite-isolated base group rate and display
// metadata for gateway billing info endpoints (/v1/sub2api/billing).
func (s *SubsiteService) ResolveBillingPresentationForUser(ctx context.Context, userID, groupID int64, fallbackGroupRate float64) (groupRate float64, res *SubsiteBillingResolution, isSubsite bool) {
	if s == nil || s.repo == nil || userID <= 0 || groupID <= 0 {
		return fallbackGroupRate, nil, false
	}
	_, resolved, isSub := s.ResolveUserEffectiveGroupRate(ctx, userID, groupID, fallbackGroupRate)
	if !isSub {
		return fallbackGroupRate, nil, false
	}
	if resolved != nil && resolved.SubsiteRate > 0 && (subsiteResolutionAllowsCustomRate(resolved) || resolved.Distributable) {
		return resolved.SubsiteRate, resolved, true
	}
	return fallbackGroupRate, resolved, true
}

// CalculateSpread computes the platform cost and partner spread from a billed amount.
// Guarantees platformCost + spreadAmount == billedAmount and spreadAmount >= 0.
func CalculateSpread(billedAmount, platformBaseRate, effectiveRate float64) (platformCost float64, spreadAmount float64) {
	billed := QuantizeUsageBillingAmount(billedAmount)
	if billed <= 0 {
		return 0, 0
	}
	if platformBaseRate <= 0 || effectiveRate <= 0 || effectiveRate <= platformBaseRate {
		return billed, 0
	}
	spreadRatio := (effectiveRate - platformBaseRate) / effectiveRate
	if spreadRatio <= 0 {
		return billed, 0
	}
	if spreadRatio > 1 {
		spreadRatio = 1
	}
	spread := QuantizeUsageBillingAmount(billed * spreadRatio)
	if spread > billed {
		spread = billed
	}
	if spread < 0 {
		spread = 0
	}
	platformCost = QuantizeUsageBillingAmount(billed - spread)
	return platformCost, spread
}

// CalculateSpreadWithRebateCap computes platform cost and partner spread while enforcing
// that combined recharge rebate (inviteRebateRatePercent%) + usage spread NEVER exceeds
// (billedAmount - rawPlatformCost), preventing >100% arbitrage payouts under hybrid mode.
func CalculateSpreadWithRebateCap(billedAmount, platformBaseRate, effectiveRate, inviteRebateRatePercent float64) (platformCost float64, spreadAmount float64) {
	rawCost, rawSpread := CalculateSpread(billedAmount, platformBaseRate, effectiveRate)
	if rawSpread <= 0 || inviteRebateRatePercent <= 0 || math.IsNaN(inviteRebateRatePercent) || math.IsInf(inviteRebateRatePercent, 0) {
		return rawCost, rawSpread
	}
	billed := QuantizeUsageBillingAmount(billedAmount)
	r := inviteRebateRatePercent / 100.0
	if r < 0 {
		r = 0
	}
	if r > 1 {
		r = 1
	}
	// Total partner earnings = billed*r (already granted on recharge) + spread <= billed - rawCost
	// => spread <= max(0, billed*(1-r) - rawCost)
	maxSpread := QuantizeUsageBillingAmount(math.Max(0, billed*(1.0-r)-rawCost))
	if rawSpread > maxSpread {
		spreadAmount = maxSpread
		platformCost = QuantizeUsageBillingAmount(billed - spreadAmount)
		return platformCost, spreadAmount
	}
	return rawCost, rawSpread
}

// OnMainGroupUpdated propagates main-site group rate/status changes to all subsites:
//  1. On main-site price increase, optionally auto-shifts fixed-mode subsite rates upward
//     to preserve owner margin for subsites with auto_follow_main_price_increase = true.
//  2. Always broadcasts cluster cache invalidation so pricing changes take effect immediately.
func (s *SubsiteService) OnMainGroupUpdated(ctx context.Context, groupID int64, oldRate, newRate float64, oldStatus, newStatus string) {
	if s == nil || s.repo == nil || groupID <= 0 {
		return
	}
	if newRate > oldRate+1e-9 {
		if followRepo, ok := s.repo.(subsiteAutoPriceFollowRepo); ok {
			changes, err := followRepo.SyncFixedSubsitePricesOnMainRateIncrease(ctx, groupID, oldRate, newRate)
			if err != nil {
				logger.LegacyPrintf("service.subsite", "SyncFixedSubsitePricesOnMainRateIncrease failed: group=%d err=%v", groupID, err)
			} else {
				for _, ch := range changes {
					s.recordAudit(ctx, ch.SubsiteID, 0, "system.group.auto_price_follow", "group", fmt.Sprintf("%d", groupID), map[string]any{
						"main_old_rate": oldRate,
						"main_new_rate": newRate,
						"old_rate":      ch.OldRate,
						"new_rate":      ch.NewRate,
					}, "")
				}
			}
		}
	}
	if cleanupRepo, ok := s.repo.(subsiteNonStandardDistributionCleanupRepo); ok {
		if err := cleanupRepo.ClearGroupDistributionIfNonStandard(ctx, groupID); err != nil {
			logger.LegacyPrintf("service.subsite", "ClearGroupDistributionIfNonStandard failed: group=%d err=%v", groupID, err)
		}
	}
	if newStatus == StatusActive {
		s.AutoSyncDistributableGroupToSubsites(ctx, groupID)
	}
	// Always broadcast cluster cache invalidation when a main group is updated so changes to
	// media rates, peak settings, distribution flags, or names take effect immediately.
	s.invalidateClusterCaches(ctx)
}

func (s *SubsiteService) syncSubsitePricesOnDistributionFloorIncrease(ctx context.Context, groupID int64, oldRawFloor, newRawFloor float64) {
	if s == nil || s.repo == nil || groupID <= 0 || newRawFloor <= oldRawFloor+1e-9 {
		return
	}
	followRepo, ok := s.repo.(subsiteDistributionFloorFollowRepo)
	if !ok {
		return
	}
	changes, err := followRepo.SyncFixedSubsitePricesOnDistributionFloorIncrease(ctx, groupID, oldRawFloor, newRawFloor)
	if err != nil {
		logger.LegacyPrintf("service.subsite", "SyncFixedSubsitePricesOnDistributionFloorIncrease failed: group=%d err=%v", groupID, err)
		return
	}
	for _, ch := range changes {
		s.recordAudit(ctx, ch.SubsiteID, 0, "system.group.auto_price_follow", "group", fmt.Sprintf("%d", groupID), map[string]any{
			"main_old_floor": oldRawFloor,
			"main_new_floor": newRawFloor,
			"old_rate":       ch.OldRate,
			"new_rate":       ch.NewRate,
		}, "")
	}
}

// ResolveOwnerMainGroupDiscountFactor returns the safe effective discount factor (in (0, 1])
// when a subsite owner calls a main-site group directly:
//   - Non-distributable groups do not receive partner wholesale discount (returns 1.0).
//   - Distributable groups enforce floor >= EffectiveSubsiteBaseRate(max(groupRate, minRate), discount)
//     so subsite_min_rate_multiplier cannot be bypassed by owner self-consumption.
func (s *SubsiteService) ResolveOwnerMainGroupDiscountFactor(ctx context.Context, groupID int64, groupRate, rawDiscount float64) float64 {
	if s == nil || s.repo == nil || groupID <= 0 || groupRate <= 0 || rawDiscount >= 1.0 || rawDiscount <= 0 {
		return 1.0
	}
	reader, ok := s.repo.(subsiteMainGroupDistributionReader)
	if !ok {
		return rawDiscount
	}
	cacheKey := fmt.Sprintf("floor:%d", groupID)
	var entry cachedMainGroupFloorEntry
	var hit bool
	if s.pricingCache != nil {
		if cached, found := s.pricingCache.Get(cacheKey); found {
			if parsed, ok := cached.(cachedMainGroupFloorEntry); ok {
				entry = parsed
				hit = true
			}
		}
	}
	if !hit {
		gen := s.pricingGen.Load()
		val, err, _ := s.sf.Do("subsite:"+cacheKey, func() (any, error) {
			lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
			defer cancel()
			distributable, rawFloor, found, repoErr := reader.GetMainGroupDistributionFloor(lookupCtx, groupID)
			if repoErr != nil {
				return cachedMainGroupFloorEntry{}, repoErr
			}
			loaded := cachedMainGroupFloorEntry{
				distributable: distributable,
				rawFloor:      rawFloor,
				found:         found,
			}
			if s.pricingCache != nil && s.pricingGen.Load() == gen {
				s.pricingCache.Set(cacheKey, loaded, subsitePricingCacheTTL)
			}
			return loaded, nil
		})
		if err != nil {
			return 1.0
		}
		entry, _ = val.(cachedMainGroupFloorEntry)
	}
	if !entry.found || !entry.distributable {
		return 1.0
	}
	effFloor := EffectiveSubsiteBaseRate(math.Max(groupRate, entry.rawFloor), rawDiscount)
	if effFloor >= groupRate {
		return 1.0
	}
	factor := effFloor / groupRate
	if factor <= 0 || factor > 1.0 {
		return 1.0
	}
	return factor
}

func (s *SubsiteService) resolveEffectiveInviteRebateRatePercentForBilling(ctx context.Context, subsiteID int64, res *SubsiteBillingResolution, snapshotRate *float64) float64 {
	if snapshotRate != nil {
		if *snapshotRate > 0 {
			return *snapshotRate
		}
		return 0
	}
	if res != nil {
		if res.RebateMode != SubsiteRebateModeHybrid {
			return 0
		}
		if res.InviteRebateEnabled != nil && !*res.InviteRebateEnabled {
			return 0
		}
		if res.InviteRebateRatePercent != nil {
			return math.Max(0, math.Min(100, *res.InviteRebateRatePercent))
		}
		if s.settingService != nil {
			return math.Max(0, math.Min(100, s.settingService.GetAffiliateRebateRatePercent(ctx)))
		}
		return 0
	}
	if subsiteID > 0 && s.repo != nil {
		if sub, err := s.GetSubsiteByIDCached(ctx, subsiteID); err == nil && sub != nil {
			return s.EffectiveInviteRebateRatePercent(ctx, sub)
		}
	}
	return 0
}

func (s *SubsiteService) RecordUsageCommission(ctx context.Context, input SubsiteUsageCommissionInput) {
	if s == nil || s.repo == nil || input.UserID <= 0 || input.GroupID <= 0 || input.BilledAmount <= 0 {
		return
	}
	if strings.TrimSpace(input.RequestID) == "" {
		return
	}
	var subsiteID int64
	var platformBaseRate, effectiveRate float64
	var freezeDays int
	var resolvedRes *SubsiteBillingResolution
	if input.SnapshotSubsiteID > 0 && input.SnapshotPlatformBaseRate > 0 && input.SnapshotEffectiveRate > 0 {
		// 使用计费扣款当刻冻结的快照，防止长流式请求期间站长调价导致低价扣费+高价分润竞态。
		subsiteID = input.SnapshotSubsiteID
		platformBaseRate = input.SnapshotPlatformBaseRate
		effectiveRate = input.SnapshotEffectiveRate
		freezeDays = input.SnapshotFreezeDays
	} else {
		_, res, isSubsiteUser := s.ResolveUserEffectiveGroupRate(ctx, input.UserID, input.GroupID, 1.0)
		if !isSubsiteUser || !subsiteResolutionAllowsCustomRate(res) {
			return
		}
		resolvedRes = res
		subsiteID = res.SubsiteID
		platformBaseRate = res.PlatformBaseRate
		effectiveRate = res.EffectiveRate
		freezeDays = res.FreezeDays
	}
	rebatePercent := s.resolveEffectiveInviteRebateRatePercentForBilling(ctx, subsiteID, resolvedRes, input.SnapshotInviteRebateRatePercent)
	platformCost, spreadAmount := CalculateSpreadWithRebateCap(input.BilledAmount, platformBaseRate, effectiveRate, rebatePercent)

	backoffs := []time.Duration{0, 200 * time.Millisecond, 800 * time.Millisecond}
	var lastErr error
	for attempt, wait := range backoffs {
		if wait > 0 {
			time.Sleep(wait)
		}
		persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		_, err := s.repo.RecordUsageCommissionAtomic(persistCtx, subsiteID, input, platformCost, spreadAmount, freezeDays)
		cancel()
		if err == nil {
			return
		}
		lastErr = err
		logger.LegacyPrintf("service.subsite", "RecordUsageCommission attempt %d failed: subsite=%d req=%s err=%v", attempt+1, subsiteID, input.RequestID, err)
	}
	logger.LegacyPrintf("service.subsite", "ALERT: RecordUsageCommission failed after retries: subsite=%d req=%s billed=%.6f spread=%.6f err=%v",
		subsiteID, input.RequestID, input.BilledAmount, spreadAmount, lastErr)
}

// --- Wallet Thaw, Transfer to Balance & Analytics ---

func (s *SubsiteService) ListCommissionLedger(ctx context.Context, filter SubsiteCommissionLedgerFilter) ([]SubsiteCommissionLedgerItem, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.repo.ListCommissionLedger(ctx, filter)
}

func (s *SubsiteService) ListOwnerUsageDaily(ctx context.Context, subsite *Subsite, days int) ([]SubsiteUsageDailyItem, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if days <= 0 || days > 90 {
		days = 14
	}
	return s.repo.ListSubsiteUsageDaily(ctx, subsite.ID, days)
}

func (s *SubsiteService) ThawOwnerDueCommissions(ctx context.Context, subsite *Subsite, actorID int64, ip string) (int64, float64, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return 0, 0, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return 0, 0, ErrSubsiteInactive
	}
	cnt, amt, err := s.repo.ThawDueCommissionsAtomic(ctx, subsite.ID)
	if err != nil {
		return 0, 0, err
	}
	if cnt > 0 {
		s.recordAudit(ctx, subsite.ID, actorID, "owner.commission.thaw", "subsite", fmt.Sprintf("%d", subsite.ID), map[string]any{
			"count":  cnt,
			"amount": amt,
		}, ip)
	}
	return cnt, amt, nil
}

func (s *SubsiteService) TransferCommissionToBalance(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	amount float64,
	note string,
	ip string,
) (*SubsiteWallet, float64, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, 0, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, 0, ErrSubsiteInactive
	}
	cleanAmt := QuantizeUsageBillingAmount(amount)
	if cleanAmt <= 0 || cleanAmt > SubsiteMaxMonetaryAmount {
		return nil, 0, ErrSubsiteInvalidInput
	}

	// Settle any matured frozen commissions first.
	_, _, _ = s.repo.ThawDueCommissionsAtomic(ctx, subsite.ID)

	refID := resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("transfer:%d", subsite.ID))
	cleanNote := SanitizeSubsitePlainText(note, 300)
	wallet, newUserBalance, err := s.repo.TransferCommissionToBalanceAtomic(
		ctx,
		subsite.ID,
		subsite.OwnerUserID,
		cleanAmt,
		subsite.DailyTransferLimit,
		refID,
		cleanNote,
	)
	if err != nil {
		return nil, 0, err
	}

	s.invalidateUserBalanceAndAuthCache(ctx, subsite.OwnerUserID)
	s.recordAudit(ctx, subsite.ID, actorID, "owner.commission.transfer_to_balance", "wallet", refID, map[string]any{
		"amount":           cleanAmt,
		"new_user_balance": newUserBalance,
	}, ip)
	return wallet, newUserBalance, nil
}

// StartCommissionThawLoop launches a lightweight background worker that periodically
// releases matured frozen commissions across subsites.
func (s *SubsiteService) StartCommissionThawLoop() {
	if s == nil || s.repo == nil {
		return
	}
	s.thawMu.Lock()
	if s.thawStopCh != nil {
		s.thawMu.Unlock()
		return
	}
	stopCh := make(chan struct{})
	s.thawStopCh = stopCh
	s.thawWG.Add(1)
	s.thawMu.Unlock()

	go func() {
		defer s.thawWG.Done()
		ticker := time.NewTicker(subsiteThawLoopInterval)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				s.runDueThawBatch()
			}
		}
	}()
}

func (s *SubsiteService) Stop() {
	if s == nil {
		return
	}
	s.cacheInvalidationStop.Do(func() {
		if s.cacheInvalidationCancel != nil {
			s.cacheInvalidationCancel()
		}
	})
	s.cacheInvalidationWG.Wait()
	s.thawMu.Lock()
	stopCh := s.thawStopCh
	s.thawStopCh = nil
	s.thawMu.Unlock()
	if stopCh != nil {
		close(stopCh)
	}
	s.thawWG.Wait()
}

func (s *SubsiteService) runDueThawBatch() {
	if s == nil || s.repo == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	ids, err := s.repo.ListSubsiteIDsWithDueCommissions(ctx, 100)
	if err != nil {
		return
	}
	for _, sid := range ids {
		if _, _, thawErr := s.repo.ThawDueCommissionsAtomic(ctx, sid); thawErr != nil {
			logger.LegacyPrintf("service.subsite", "background thaw failed for subsite %d: %v", sid, thawErr)
		}
	}
}

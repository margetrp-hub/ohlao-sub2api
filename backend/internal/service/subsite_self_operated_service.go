package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/url"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/util/urlvalidator"
)

// SubsiteSelfOperatedSnapshot 携带网关请求在认证阶段解析的自营分组、资金模式与实时费率。
type SubsiteSelfOperatedSnapshot struct {
	IsSelfOperated          bool
	SubsiteID               int64
	OwnerUserID             int64
	GroupID                 int64
	FundingMode             string
	BalanceFeeRate          float64
	BonusBaseFeeRate        float64
	EffectiveRateMultiplier float64
	FreezeDays              int
}

// SubsiteUpstreamCurrencyBalance aggregates cached upstream balances for one currency.
type SubsiteUpstreamCurrencyBalance struct {
	Currency string  `json:"currency"`
	Total    float64 `json:"total"`
	Accounts int     `json:"accounts"`
}

// SubsiteUpstreamHostBalance aggregates cached upstream balances for one canonical
// upstream host in a single currency (never mixing currencies; deduplicating shared wallets).
type SubsiteUpstreamHostBalance struct {
	UpstreamHost string  `json:"upstream_host"`
	Currency     string  `json:"currency"`
	Total        float64 `json:"total"`
	Accounts     int     `json:"accounts"`
}

// SubsiteUpstreamBalanceOverview summarizes cached upstream balances across self-operated accounts.
type SubsiteUpstreamBalanceOverview struct {
	ProbedAccounts int                              `json:"probed_accounts"`
	ProbeFailed    int                              `json:"probe_failed"`
	Stale          int                              `json:"stale"`
	Currencies     []SubsiteUpstreamCurrencyBalance `json:"currencies"`
	Upstreams      []SubsiteUpstreamHostBalance     `json:"upstreams,omitempty"`
}

// SubsiteSelfOperatedOwnerOverview 分站自营总览（配额、有效费率、各上游余额与近况统计）。
type SubsiteSelfOperatedOwnerOverview struct {
	SubsiteID             int64                           `json:"subsite_id"`
	SelfOperatedEnabled   bool                            `json:"self_operated_enabled"`
	MaxAccounts           int                             `json:"max_accounts"`
	UsedAccounts          int64                           `json:"used_accounts"`
	MaxGroups             int                             `json:"max_groups"`
	UsedGroups            int64                           `json:"used_groups"`
	EffectiveBalanceFee   float64                         `json:"effective_balance_fee_rate"`
	EffectiveBonusBaseFee float64                         `json:"effective_bonus_base_fee_rate"`
	AvailableCommission   float64                         `json:"available_commission"`
	OwnerBalance          float64                         `json:"owner_balance"`
	TotalAvailableForFee  float64                         `json:"total_available_for_fee"`
	UpstreamBalance       *SubsiteUpstreamBalanceOverview `json:"upstream_balance,omitempty"`
}

// SubsiteSelfOperatedAccountItem 分站自营上游账号脱敏视图。
type SubsiteSelfOperatedAccountItem struct {
	ID               int64          `json:"id"`
	SubsiteID        int64          `json:"subsite_id"`
	Name             string         `json:"name"`
	Platform         string         `json:"platform"`
	Type             string         `json:"type"`
	Status           string         `json:"status"`
	Schedulable      bool           `json:"schedulable"`
	Priority         int            `json:"priority"`
	Concurrency      int            `json:"concurrency"`
	RateMultiplier   float64        `json:"rate_multiplier"`
	BaseURL          string         `json:"base_url,omitempty"`
	Region           string         `json:"region,omitempty"`
	AuthMode         string         `json:"auth_mode,omitempty"`
	MaskedCredential string         `json:"masked_credential"`
	HasCredential    bool           `json:"has_credential"`
	Notes            string         `json:"notes,omitempty"`
	Extra            map[string]any `json:"extra,omitempty"`
	GroupIDs         []int64        `json:"group_ids"`
	LastUsedAt       *time.Time     `json:"last_used_at,omitempty"`
	CreatedAt        time.Time      `json:"created_at"`
	UpdatedAt        time.Time      `json:"updated_at"`
}

// SubsiteSelfOperatedAccountCreateInput 创建分站自营上游账号输入。
type SubsiteSelfOperatedAccountCreateInput struct {
	Name           string         `json:"name"`
	Platform       string         `json:"platform"`
	Type           string         `json:"type"`
	Priority       int            `json:"priority"`
	Concurrency    int            `json:"concurrency"`
	RateMultiplier *float64       `json:"rate_multiplier"`
	Notes          string         `json:"notes"`
	Credentials    map[string]any `json:"credentials"`
	Extra          map[string]any `json:"extra"`
	GroupIDs       []int64        `json:"group_ids"`
}

// SubsiteSelfOperatedAccountUpdateInput 更新分站自营上游账号输入。
type SubsiteSelfOperatedAccountUpdateInput struct {
	Name           *string        `json:"name"`
	Status         *string        `json:"status"`
	Schedulable    *bool          `json:"schedulable"`
	Priority       *int           `json:"priority"`
	Concurrency    *int           `json:"concurrency"`
	RateMultiplier *float64       `json:"rate_multiplier"`
	Notes          *string        `json:"notes"`
	Credentials    map[string]any `json:"credentials"`
	Extra          map[string]any `json:"extra"`
	GroupIDs       *[]int64       `json:"group_ids"`
}

// SubsiteSelfOperatedGroupItem 分站自营分组视图。
type SubsiteSelfOperatedGroupItem struct {
	ID                      int64     `json:"id"`
	SubsiteID               int64     `json:"subsite_id"`
	Name                    string    `json:"name"`
	Description             string    `json:"description"`
	Platform                string    `json:"platform"`
	Status                  string    `json:"status"`
	RateMultiplier          float64   `json:"rate_multiplier"`
	SearchPricePer1k        *float64  `json:"search_price_per_1k"`
	SelfOperatedFundingMode string    `json:"self_operated_funding_mode"`
	SortOrder               int       `json:"sort_order"`
	AccountCount            int64     `json:"account_count"`
	ActiveAccountCount      int64     `json:"active_account_count"`
	AccountIDs              []int64   `json:"account_ids"`
	CreatedAt               time.Time `json:"created_at"`
	UpdatedAt               time.Time `json:"updated_at"`
}

// SubsiteSelfOperatedGroupCreateInput 创建分站自营分组输入。
type SubsiteSelfOperatedGroupCreateInput struct {
	Name                    string   `json:"name"`
	Description             string   `json:"description"`
	Platform                string   `json:"platform"`
	RateMultiplier          float64  `json:"rate_multiplier"`
	SearchPricePer1k        *float64 `json:"search_price_per_1k"`
	SelfOperatedFundingMode string   `json:"self_operated_funding_mode"`
	SortOrder               int      `json:"sort_order"`
	AccountIDs              []int64  `json:"account_ids"`
}

// SubsiteSelfOperatedGroupUpdateInput 更新分站自营分组输入。
type SubsiteSelfOperatedGroupUpdateInput struct {
	Name                    *string  `json:"name"`
	Description             *string  `json:"description"`
	Status                  *string  `json:"status"`
	RateMultiplier          *float64 `json:"rate_multiplier"`
	SearchPricePer1k        *float64 `json:"search_price_per_1k"`
	SearchPricePer1kSet     bool     `json:"-"`
	SelfOperatedFundingMode *string  `json:"self_operated_funding_mode"`
	SortOrder               *int     `json:"sort_order"`
	AccountIDs              *[]int64 `json:"account_ids"`
}

// AdminSubsiteSelfOperatedOverviewItem 超管分站自营全站监管条目。
type AdminSubsiteSelfOperatedOverviewItem struct {
	SubsiteID                    int64    `json:"subsite_id"`
	SiteName                     string   `json:"site_name"`
	OwnerUserID                  int64    `json:"owner_user_id"`
	OwnerEmail                   string   `json:"owner_email"`
	Status                       string   `json:"status"`
	SelfOperatedEnabled          bool     `json:"self_operated_enabled"`
	SelfOperatedMaxAccounts      int      `json:"self_operated_max_accounts"`
	SelfOperatedMaxGroups        int      `json:"self_operated_max_groups"`
	SelfOperatedBalanceFeeRate   *float64 `json:"self_operated_balance_fee_rate,omitempty"`
	SelfOperatedBonusBaseFeeRate *float64 `json:"self_operated_bonus_base_fee_rate,omitempty"`
	AccountCount                 int64    `json:"account_count"`
	GroupCount                   int64    `json:"group_count"`
	BalanceUsageVolume30D        float64  `json:"balance_usage_volume_30d"`
	BonusUsageVolume30D          float64  `json:"bonus_usage_volume_30d"`
	PlatformServiceFees30D       float64  `json:"platform_service_fees_30d"`
}

type AdminSubsiteSelfOperatedFilter struct {
	Search string
	Status string
	Params pagination.PaginationParams
}

// SubsiteBonusWalletView 下级用户/站长可见的分站赠金钱包视图。
type SubsiteBonusWalletView struct {
	SubsiteID     int64     `json:"subsite_id"`
	SiteName      string    `json:"site_name,omitempty"`
	UserID        int64     `json:"user_id"`
	Balance       float64   `json:"balance"`
	TotalRedeemed float64   `json:"total_redeemed"`
	TotalConsumed float64   `json:"total_consumed"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// SubsiteBonusLedgerItem 分站赠金钱包流水条目。
type SubsiteBonusLedgerItem struct {
	ID            int64     `json:"id"`
	SubsiteID     int64     `json:"subsite_id"`
	UserID        int64     `json:"user_id"`
	Action        string    `json:"action"`
	Amount        float64   `json:"amount"`
	BalanceBefore float64   `json:"balance_before"`
	BalanceAfter  float64   `json:"balance_after"`
	RedeemCodeID  *int64    `json:"redeem_code_id,omitempty"`
	RequestID     string    `json:"request_id,omitempty"`
	UsageLogID    *int64    `json:"usage_log_id,omitempty"`
	GroupID       *int64    `json:"group_id,omitempty"`
	Remark        string    `json:"remark"`
	CreatedAt     time.Time `json:"created_at"`
}

type SubsiteBonusLedgerFilter struct {
	SubsiteID int64
	UserID    int64
	Params    pagination.PaginationParams
}

type SubsiteBonusRedeemCodeIssueInput struct {
	Count         int        `json:"count"`
	AmountPerCode float64    `json:"amount_per_code"`
	ExpiresAt     *time.Time `json:"expires_at"`
	Notes         string     `json:"notes"`
}

type SubsiteSelfOperatedFeeFundingStatus struct {
	AvailableCommission  float64
	OwnerBalance         float64
	DebtBalance          float64
	TotalAvailableForFee float64
}

type SubsiteBonusSettlementResult struct {
	Applied               bool
	BonusCharged          float64
	OwnerFee              float64
	CommissionDeducted    float64
	OwnerBalanceDeducted  float64
	NewBonusBalance       float64
	OwnerBalanceExhausted bool
}

// SubsiteSelfOperatedRepository 封装分站自营账号/分组/赠金钱包/超管监管数据库操作。
type SubsiteSelfOperatedRepository interface {
	CountOwnerSelfOperatedResources(ctx context.Context, subsiteID int64) (accounts int64, groups int64, err error)

	ListOwnerSelfOperatedAccounts(ctx context.Context, subsiteID int64, platform, status, search string, params pagination.PaginationParams) ([]Account, []int64, map[int64][]int64, *pagination.PaginationResult, error)
	GetOwnerSelfOperatedAccount(ctx context.Context, subsiteID, accountID int64) (*Account, []int64, error)
	CreateOwnerSelfOperatedAccount(ctx context.Context, subsiteID int64, acc *Account, groupIDs []int64) error
	UpdateOwnerSelfOperatedAccount(ctx context.Context, subsiteID int64, acc *Account, groupIDs *[]int64) error
	DeleteOwnerSelfOperatedAccount(ctx context.Context, subsiteID, accountID int64) error

	ListOwnerSelfOperatedGroups(ctx context.Context, subsiteID int64) ([]SubsiteSelfOperatedGroupItem, error)
	GetOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64) (*SubsiteSelfOperatedGroupItem, error)
	CreateOwnerSelfOperatedGroup(ctx context.Context, subsiteID int64, grp *Group, accountIDs []int64) (*SubsiteSelfOperatedGroupItem, error)
	UpdateOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64, input SubsiteSelfOperatedGroupUpdateInput) (*SubsiteSelfOperatedGroupItem, error)
	DeleteOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64) error
	BindOwnerSelfOperatedGroupAccounts(ctx context.Context, subsiteID, groupID int64, accountIDs []int64) (*SubsiteSelfOperatedGroupItem, error)

	ListAdminSelfOperatedOverview(ctx context.Context, filter AdminSubsiteSelfOperatedFilter) ([]AdminSubsiteSelfOperatedOverviewItem, *pagination.PaginationResult, error)
	AdminSetSubsiteSelfOperatedEnabled(ctx context.Context, subsiteID int64, enabled bool) error

	ListSubsiteBonusRedeemCodes(ctx context.Context, subsiteID int64, status, search string, params pagination.PaginationParams) ([]SubsiteRedeemCodeItem, *SubsiteRedeemCodeSummary, *pagination.PaginationResult, error)
	IssueSubsiteBonusRedeemCodesAtomic(ctx context.Context, subsiteID int64, codes []RedeemCode) ([]SubsiteRedeemCodeItem, error)
	RevokeSubsiteBonusRedeemCodeAtomic(ctx context.Context, subsiteID, codeID int64) (*SubsiteRedeemCodeItem, error)

	GetSubsiteBonusWallet(ctx context.Context, subsiteID, userID int64) (*SubsiteBonusWalletView, error)
	ListUserSubsiteBonusWallets(ctx context.Context, userID int64) ([]SubsiteBonusWalletView, error)
	ListSubsiteBonusLedger(ctx context.Context, filter SubsiteBonusLedgerFilter) ([]SubsiteBonusLedgerItem, *pagination.PaginationResult, error)
	CreditSubsiteBonusAtomic(ctx context.Context, subsiteID, userID, redeemCodeID int64, amount float64, remark string) error

	ResolveGroupSelfOperatedContext(ctx context.Context, groupID int64) (*Subsite, *Group, error)
	GetSelfOperatedOwnerFeeFundingStatus(ctx context.Context, subsiteID, ownerUserID int64) (*SubsiteSelfOperatedFeeFundingStatus, error)
	SettleSelfOperatedBalanceUsageAtomic(ctx context.Context, subsiteID int64, input SubsiteUsageCommissionInput, platformFee, ownerNet float64, freezeDays int) (bool, error)
	SettleSelfOperatedBonusUsageAtomic(ctx context.Context, subsiteID, ownerUserID int64, input SubsiteUsageCommissionInput, usageLogID *int64, ownerFee float64) (*SubsiteBonusSettlementResult, error)
}

type SubsiteSelfOperatedService struct {
	selfRepo             SubsiteSelfOperatedRepository
	subsiteSvc           *SubsiteService
	billingCache         *BillingCacheService
	authCacheInvalidator APIKeyAuthCacheInvalidator
}

func NewSubsiteSelfOperatedService(
	selfRepo SubsiteSelfOperatedRepository,
	subsiteSvc *SubsiteService,
	billingCache *BillingCacheService,
	authCacheInvalidator APIKeyAuthCacheInvalidator,
) *SubsiteSelfOperatedService {
	return &SubsiteSelfOperatedService{
		selfRepo:             selfRepo,
		subsiteSvc:           subsiteSvc,
		billingCache:         billingCache,
		authCacheInvalidator: authCacheInvalidator,
	}
}

// QuantizeUp8 将金额按 8 位小数向上取整，微小的 IEEE-754 乘法噪音（<1e-9 ULP）不触发进位。
func QuantizeUp8(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) || v <= 0 {
		return 0
	}
	return math.Ceil(v*1e8-1e-9) / 1e8
}

// ComputeSelfOperatedBalanceSplit 计算 balance_only 自营模式平台抽成与站长净分成（默认 4% / 96%）。
func ComputeSelfOperatedBalanceSplit(billedAmount, balanceFeeRate float64) (platformFee, ownerNet float64) {
	if math.IsNaN(billedAmount) || math.IsInf(billedAmount, 0) || billedAmount <= 0 {
		return 0, 0
	}
	rate := balanceFeeRate
	if math.IsNaN(rate) || math.IsInf(rate, 0) || rate < 0 {
		rate = SubsiteDefaultSelfOperatedBalanceFeeRate
	}
	if rate > 1.0 {
		rate = 1.0
	}
	platformFee = QuantizeUp8(billedAmount * rate)
	if platformFee > billedAmount {
		platformFee = QuantizeUsageBillingAmount(billedAmount)
	}
	ownerNet = QuantizeUsageBillingAmount(math.Max(0, billedAmount-platformFee))
	return platformFee, ownerNet
}

// ComputeSelfOperatedBonusOwnerFee 计算 bonus_only 赠金自营双轨取高平台服务费：
// max(baseCost * bonusBaseFeeRate, billedAmount * balanceFeeRate)，8 位小数向上取整。
func ComputeSelfOperatedBonusOwnerFee(baseCost, billedAmount, bonusBaseFeeRate, balanceFeeRate float64) float64 {
	if (math.IsNaN(baseCost) || math.IsInf(baseCost, 0) || baseCost <= 0) &&
		(math.IsNaN(billedAmount) || math.IsInf(billedAmount, 0) || billedAmount <= 0) {
		return 0
	}
	if baseCost < 0 || math.IsNaN(baseCost) || math.IsInf(baseCost, 0) {
		baseCost = 0
	}
	if billedAmount < 0 || math.IsNaN(billedAmount) || math.IsInf(billedAmount, 0) {
		billedAmount = 0
	}
	if bonusBaseFeeRate < 0 || math.IsNaN(bonusBaseFeeRate) || math.IsInf(bonusBaseFeeRate, 0) {
		bonusBaseFeeRate = SubsiteDefaultSelfOperatedBonusBaseFeeRate
	}
	if balanceFeeRate < 0 || math.IsNaN(balanceFeeRate) || math.IsInf(balanceFeeRate, 0) {
		balanceFeeRate = SubsiteDefaultSelfOperatedBalanceFeeRate
	}
	raw := math.Max(baseCost*bonusBaseFeeRate, billedAmount*balanceFeeRate)
	return QuantizeUp8(raw)
}

func (s *SubsiteSelfOperatedService) resolveEffectiveFeeRates(ctx context.Context, subsite *Subsite) (balanceFeeRate, bonusBaseFeeRate float64) {
	global := SubsiteSelfOperatedGlobalConfig{
		BalanceFeeRate:   SubsiteDefaultSelfOperatedBalanceFeeRate,
		BonusBaseFeeRate: SubsiteDefaultSelfOperatedBonusBaseFeeRate,
	}
	if s != nil && s.subsiteSvc != nil {
		global = s.subsiteSvc.ResolveSelfOperatedGlobalConfig(ctx)
	}
	balanceFeeRate = global.BalanceFeeRate
	bonusBaseFeeRate = global.BonusBaseFeeRate
	if subsite != nil {
		if subsite.SelfOperatedBalanceFeeRate != nil {
			balanceFeeRate = *subsite.SelfOperatedBalanceFeeRate
		}
		if subsite.SelfOperatedBonusBaseFeeRate != nil {
			bonusBaseFeeRate = *subsite.SelfOperatedBonusBaseFeeRate
		}
		// P0-4 防套利：hybrid 充值返佣与自营 balance_only 分成叠加时，平台需在基础自营服务费之上
		// 叠加充值返佣比例（balanceFeeRate + rebateRate），否则站长已先拿 R% 充值返佣，若仅取 max(4%, R%)
		// 会让平台实收服务费被返佣吃穿（甚至归零）。
		if s != nil && s.subsiteSvc != nil {
			if rebateRate := s.subsiteSvc.EffectiveInviteRebateRatePercent(ctx, subsite) / 100.0; rebateRate > 0 {
				balanceFeeRate = math.Min(1.0, balanceFeeRate+rebateRate)
			}
		}
	}
	return balanceFeeRate, bonusBaseFeeRate
}

func (s *SubsiteSelfOperatedService) ensureActiveOwner(subsite *Subsite) error {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return ErrSubsiteInactive
	}
	if !subsite.SelfOperatedEnabled {
		return ErrSubsiteSelfOperatedDisabled
	}
	return nil
}

// --- Gateway Snapshot & Dual-Gate Preflight ---

type subsiteSelfOperatedSnapshotCtxKey struct{}

// WithSubsiteSelfOperatedSnapshot 在请求 context 中写入已解析的自营快照。
func WithSubsiteSelfOperatedSnapshot(ctx context.Context, snap *SubsiteSelfOperatedSnapshot) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if snap == nil {
		return context.WithValue(ctx, subsiteSelfOperatedSnapshotCtxKey{}, (*SubsiteSelfOperatedSnapshot)(nil))
	}
	copySnap := *snap
	return context.WithValue(ctx, subsiteSelfOperatedSnapshotCtxKey{}, &copySnap)
}

// SubsiteSelfOperatedSnapshotFromContext 从请求 context 中读取自营快照。
func SubsiteSelfOperatedSnapshotFromContext(ctx context.Context) (*SubsiteSelfOperatedSnapshot, bool) {
	if ctx == nil {
		return nil, false
	}
	snap, ok := ctx.Value(subsiteSelfOperatedSnapshotCtxKey{}).(*SubsiteSelfOperatedSnapshot)
	if !ok || snap == nil || !snap.IsSelfOperated {
		return nil, false
	}
	copySnap := *snap
	return &copySnap, true
}

func (s *SubsiteSelfOperatedService) resolveUserOrOwnerSubsiteID(ctx context.Context, userID int64) (int64, bool, error) {
	if s == nil || s.subsiteSvc == nil || userID <= 0 {
		return 0, false, nil
	}
	subID, err := s.subsiteSvc.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return 0, false, err
	}
	if subID > 0 {
		return subID, false, nil
	}
	owned, oErr := s.subsiteSvc.GetOwnerSubsite(ctx, userID)
	if oErr == nil && owned != nil && owned.ID > 0 {
		return owned.ID, true, nil
	}
	return 0, false, nil
}

// ListEnabledSelfOperatedGroupsForUser 返回当前用户（分站下级或站长）可见且启用的自营分组列表。
func (s *SubsiteSelfOperatedService) ListEnabledSelfOperatedGroupsForUser(ctx context.Context, userID int64) ([]Group, error) {
	if s == nil || s.selfRepo == nil || s.subsiteSvc == nil || userID <= 0 {
		return nil, nil
	}
	subID, _, err := s.resolveUserOrOwnerSubsiteID(ctx, userID)
	if err != nil || subID <= 0 {
		return nil, err
	}
	sub, err := s.subsiteSvc.repo.GetSubsiteByID(ctx, subID)
	if err != nil {
		if errors.Is(err, ErrSubsiteNotFound) {
			return nil, nil
		}
		return nil, err
	}
	if sub == nil || sub.Status != SubsiteStatusActive || !sub.SelfOperatedEnabled {
		return nil, nil
	}
	items, err := s.selfRepo.ListOwnerSelfOperatedGroups(ctx, subID)
	if err != nil {
		return nil, err
	}
	out := make([]Group, 0, len(items))
	for i := range items {
		it := items[i]
		if it.Status != StatusActive {
			continue
		}
		sid := it.SubsiteID
		out = append(out, Group{
			ID:                      it.ID,
			Name:                    it.Name,
			Description:             it.Description,
			Platform:                it.Platform,
			RateMultiplier:          it.RateMultiplier,
			SortOrder:               it.SortOrder,
			Status:                  it.Status,
			SubscriptionType:        SubscriptionTypeStandard,
			AccountCount:            it.AccountCount,
			ActiveAccountCount:      it.ActiveAccountCount,
			SubsiteID:               &sid,
			SelfOperatedFundingMode: it.SelfOperatedFundingMode,
			CreatedAt:               it.CreatedAt,
			UpdatedAt:               it.UpdatedAt,
		})
	}
	return out, nil
}

// IsSelfOperatedGroupAvailableForUser 判断指定自营分组是否允许该用户绑定或调用。
func (s *SubsiteSelfOperatedService) IsSelfOperatedGroupAvailableForUser(ctx context.Context, userID, groupID int64) (bool, *Group, error) {
	if s == nil || s.selfRepo == nil || userID <= 0 || groupID <= 0 {
		return false, nil, nil
	}
	sub, grp, err := s.selfRepo.ResolveGroupSelfOperatedContext(ctx, groupID)
	if err != nil {
		if errors.Is(err, ErrGroupNotFound) || errors.Is(err, ErrSubsiteNotFound) {
			return false, nil, nil
		}
		return false, nil, err
	}
	if grp == nil || !grp.IsSelfOperated() || sub == nil {
		return false, grp, nil
	}
	if sub.Status != SubsiteStatusActive || !sub.SelfOperatedEnabled || grp.Status != StatusActive {
		return false, grp, nil
	}
	if userID == sub.OwnerUserID {
		return true, grp, nil
	}
	if s.subsiteSvc == nil {
		return false, grp, nil
	}
	userSubID, err := s.subsiteSvc.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return false, grp, err
	}
	return userSubID == sub.ID, grp, nil
}

type cachedSelfOperatedGroupContext struct {
	subsite *Subsite
	group   *Group
}

func cloneSelfOperatedGroup(src *Group) *Group {
	if src == nil {
		return nil
	}
	cp := *src
	if src.SubsiteID != nil {
		sid := *src.SubsiteID
		cp.SubsiteID = &sid
	}
	return &cp
}

func (s *SubsiteSelfOperatedService) resolveGroupSelfOperatedContextCached(ctx context.Context, groupID int64) (*Subsite, *Group, error) {
	if s == nil || s.selfRepo == nil || groupID <= 0 {
		return nil, nil, ErrGroupNotFound
	}
	if s.subsiteSvc == nil || s.subsiteSvc.pricingCache == nil {
		return s.selfRepo.ResolveGroupSelfOperatedContext(ctx, groupID)
	}
	cacheKey := fmt.Sprintf("self_op:grp_ctx:%d", groupID)
	if cached, hit := s.subsiteSvc.pricingCache.Get(cacheKey); hit {
		if entry, ok := cached.(cachedSelfOperatedGroupContext); ok && entry.subsite != nil && entry.group != nil {
			return cloneSubsite(entry.subsite), cloneSelfOperatedGroup(entry.group), nil
		}
	}
	gen := s.subsiteSvc.pricingGen.Load()
	val, err, _ := s.subsiteSvc.sf.Do("subsite:"+cacheKey, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		sub, grp, repoErr := s.selfRepo.ResolveGroupSelfOperatedContext(lookupCtx, groupID)
		if repoErr != nil {
			return cachedSelfOperatedGroupContext{}, repoErr
		}
		entry := cachedSelfOperatedGroupContext{
			subsite: cloneSubsite(sub),
			group:   cloneSelfOperatedGroup(grp),
		}
		if entry.subsite != nil && entry.group != nil && s.subsiteSvc.pricingGen.Load() == gen {
			s.subsiteSvc.pricingCache.Set(cacheKey, entry, subsitePricingCacheTTL)
		}
		return entry, nil
	})
	if err != nil {
		return nil, nil, err
	}
	entry, _ := val.(cachedSelfOperatedGroupContext)
	return cloneSubsite(entry.subsite), cloneSelfOperatedGroup(entry.group), nil
}

func (s *SubsiteSelfOperatedService) getOwnerFeeFundingStatusCached(ctx context.Context, subsiteID, ownerUserID int64, allowShortHealthyCache bool) (*SubsiteSelfOperatedFeeFundingStatus, error) {
	if !allowShortHealthyCache || s == nil || s.subsiteSvc == nil || s.subsiteSvc.pricingCache == nil {
		return s.selfRepo.GetSelfOperatedOwnerFeeFundingStatus(ctx, subsiteID, ownerUserID)
	}
	cacheKey := fmt.Sprintf("self_op:owner_debt_ok:%d:%d", subsiteID, ownerUserID)
	if cached, hit := s.subsiteSvc.pricingCache.Get(cacheKey); hit {
		if st, ok := cached.(SubsiteSelfOperatedFeeFundingStatus); ok {
			cp := st
			return &cp, nil
		}
	}
	gen := s.subsiteSvc.pricingGen.Load()
	val, err, _ := s.subsiteSvc.sf.Do("subsite:"+cacheKey, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		st, repoErr := s.selfRepo.GetSelfOperatedOwnerFeeFundingStatus(lookupCtx, subsiteID, ownerUserID)
		if repoErr != nil {
			return nil, repoErr
		}
		if st != nil && st.DebtBalance <= 1e-9 && s.subsiteSvc.pricingGen.Load() == gen {
			s.subsiteSvc.pricingCache.Set(cacheKey, *st, 3*time.Second)
		}
		return st, nil
	})
	if err != nil {
		return nil, err
	}
	st, _ := val.(*SubsiteSelfOperatedFeeFundingStatus)
	return st, nil
}

// EstimateSelfOperatedBonusOwnerFeeFunding 实现 SubsiteBonusOwnerFeeLoader，
// 估算赠金自营通道本次请求在站长侧所需的平台服务费与站长当前可用资金/欠款状态，
// 供并发准入阶段对站长侧服务费做在途预占，杜绝 $0.01 钱包并发穿透制造巨额坏账。
func (s *SubsiteSelfOperatedService) EstimateSelfOperatedBonusOwnerFeeFunding(
	ctx context.Context,
	subsiteID int64,
	estimatedBilled, estimatedBaseCost float64,
) (availableFunds float64, estimatedFee float64, hasDebt bool, err error) {
	if s == nil || s.selfRepo == nil || subsiteID <= 0 {
		return 0, 0, false, nil
	}
	var sub *Subsite
	if s.subsiteSvc != nil && s.subsiteSvc.repo != nil {
		sub, err = s.subsiteSvc.GetSubsiteByIDCached(ctx, subsiteID)
		if err != nil {
			return 0, 0, false, err
		}
	}
	if sub == nil {
		return 0, 0, false, ErrSubsiteNotFound
	}
	funding, fErr := s.selfRepo.GetSelfOperatedOwnerFeeFundingStatus(ctx, sub.ID, sub.OwnerUserID)
	if fErr != nil {
		return 0, 0, false, fErr
	}
	if funding == nil {
		return 0, 0, true, nil
	}
	if funding.DebtBalance > 1e-9 {
		return 0, 0, true, nil
	}
	balFeeRate, bonusFeeRate := s.resolveEffectiveFeeRates(ctx, sub)
	feeEst := ComputeSelfOperatedBonusOwnerFee(
		math.Max(0, estimatedBaseCost),
		math.Max(0, estimatedBilled),
		bonusFeeRate,
		balFeeRate,
	)
	return math.Max(0, funding.TotalAvailableForFee), feeEst, false, nil
}

// GetSubsiteBonusBalance 实现 SubsiteBonusBalanceLoader，返回指定 (subsiteID, userID) 赠金可用余额。
func (s *SubsiteSelfOperatedService) GetSubsiteBonusBalance(ctx context.Context, subsiteID, userID int64) (float64, error) {
	if s == nil || s.selfRepo == nil || subsiteID <= 0 || userID <= 0 {
		return 0, nil
	}
	w, err := s.selfRepo.GetSubsiteBonusWallet(ctx, subsiteID, userID)
	if err != nil {
		return 0, err
	}
	if w == nil || w.Balance < 0 {
		return 0, nil
	}
	return w.Balance, nil
}

// ResolveGroupSnapshotForBilling 在计费/后扣 worker 中获取或兜底解析自营快照。
func (s *SubsiteSelfOperatedService) ResolveGroupSnapshotForBilling(ctx context.Context, apiKey *APIKey, user *User) (*SubsiteSelfOperatedSnapshot, error) {
	if apiKey == nil || apiKey.Group == nil || !apiKey.Group.IsSelfOperated() {
		return nil, nil
	}
	if snap, ok := SubsiteSelfOperatedSnapshotFromContext(ctx); ok && snap.GroupID == apiKey.Group.ID {
		return snap, nil
	}
	return s.resolveGatewaySelfOperatedSnapshotInternal(ctx, apiKey, user, false, true)
}

// ResolveGatewaySelfOperatedSnapshot 解析当前 API Key / Group 的自营上下文，非自营分组返回 nil, nil。
// 若属于自营分组则强制校验租户一致性、分站活跃状态与自营开放开关；enforceFunding 为 true 且为 bonus_only 时校验赠金与站长资金双闸门。
func (s *SubsiteSelfOperatedService) ResolveGatewaySelfOperatedSnapshot(
	ctx context.Context,
	apiKey *APIKey,
	user *User,
	enforceFunding bool,
) (*SubsiteSelfOperatedSnapshot, error) {
	return s.resolveGatewaySelfOperatedSnapshotInternal(ctx, apiKey, user, enforceFunding, false)
}

func (s *SubsiteSelfOperatedService) resolveGatewaySelfOperatedSnapshotInternal(
	ctx context.Context,
	apiKey *APIKey,
	user *User,
	enforceFunding bool,
	forPostSettlement bool,
) (*SubsiteSelfOperatedSnapshot, error) {
	if s == nil || s.selfRepo == nil || apiKey == nil || apiKey.Group == nil || !apiKey.Group.IsSelfOperated() {
		return nil, nil
	}
	grp := apiKey.Group
	if user == nil || user.ID <= 0 {
		return nil, ErrSubsiteAccountMismatch
	}
	subsiteID := *grp.SubsiteID

	subsite, latestGroup, err := s.resolveGroupSelfOperatedContextCached(ctx, grp.ID)
	if err != nil {
		if forPostSettlement && errors.Is(err, ErrGroupNotFound) {
			// 后扣兜底：若分组在请求在途被站长软删，仍使用认证快照内的分组元数据完成已发生用量结算，防逃费。
			if s.subsiteSvc != nil && s.subsiteSvc.repo != nil {
				if sub, subErr := s.subsiteSvc.GetSubsiteByIDCached(ctx, subsiteID); subErr == nil && sub != nil {
					subsite = sub
					latestGroup = grp
					err = nil
				}
			}
		}
		if err != nil {
			return nil, err
		}
	}
	if subsite == nil || latestGroup == nil || latestGroup.SubsiteID == nil || *latestGroup.SubsiteID != subsiteID || subsite.ID != subsiteID {
		return nil, ErrSubsiteAccountMismatch
	}
	if !forPostSettlement {
		if subsite.Status != SubsiteStatusActive {
			return nil, ErrSubsiteInactive
		}
		if !subsite.SelfOperatedEnabled {
			return nil, ErrSubsiteSelfOperatedDisabled
		}
		if latestGroup.Status != StatusActive {
			return nil, ErrGroupNotFound
		}
	}

	// 严格核验当前用户确系该分站下级用户（站长本人测试自己的自营通道除外）。
	if user.ID != subsite.OwnerUserID {
		var userSubsiteID int64
		if s.subsiteSvc != nil {
			userSubsiteID, err = s.subsiteSvc.GetUserSubsiteID(ctx, user.ID)
			if err != nil {
				return nil, err
			}
		}
		if userSubsiteID != subsiteID {
			return nil, ErrSubsiteBonusCrossTenantForbidden
		}
	}

	effectiveRate := latestGroup.RateMultiplier
	if effectiveRate <= 0 {
		effectiveRate = 1.0
	}

	balFee, bonusFee := s.resolveEffectiveFeeRates(ctx, subsite)
	fundingMode := latestGroup.NormalizedSelfOperatedFundingMode()
	snap := &SubsiteSelfOperatedSnapshot{
		IsSelfOperated:          true,
		SubsiteID:               subsite.ID,
		OwnerUserID:             subsite.OwnerUserID,
		GroupID:                 latestGroup.ID,
		FundingMode:             fundingMode,
		BalanceFeeRate:          balFee,
		BonusBaseFeeRate:        bonusFee,
		EffectiveRateMultiplier: effectiveRate,
		FreezeDays:              subsite.CommissionFreezeDays,
	}

	if enforceFunding && fundingMode == SubsiteFundingModeBalanceOnly {
		// P2-1：分站钱包存在未清偿欠款时，同步冻结自营余额通道，堵死欠款期继续对外营业逃逸。
		funding, fErr := s.getOwnerFeeFundingStatusCached(ctx, subsite.ID, subsite.OwnerUserID, true)
		if fErr != nil {
			return nil, fErr
		}
		if funding != nil && funding.DebtBalance > 1e-9 {
			return nil, ErrSubsiteWalletDebtExists
		}
	}
	if enforceFunding && fundingMode == SubsiteFundingModeBonusOnly {
		wallet, wErr := s.selfRepo.GetSubsiteBonusWallet(ctx, subsite.ID, user.ID)
		if wErr != nil {
			return nil, wErr
		}
		held := 0.0
		if s.billingCache != nil {
			held = s.billingCache.GetSubsiteBonusHeldTotal(ctx, subsite.ID, user.ID)
		}
		if wallet == nil || wallet.Balance-held <= 1e-12 {
			return nil, ErrSubsiteBonusInsufficient
		}
		funding, fErr := s.selfRepo.GetSelfOperatedOwnerFeeFundingStatus(ctx, subsite.ID, subsite.OwnerUserID)
		if fErr != nil {
			return nil, fErr
		}
		if funding == nil || funding.DebtBalance > 1e-9 {
			return nil, ErrSubsiteWalletDebtExists
		}
		if funding.TotalAvailableForFee <= 1e-12 {
			return nil, ErrSubsiteOwnerFeeFundsInsufficient
		}
	}

	return snap, nil
}

// SettlePostUsage 在网关 usage_log 与扣费完成后完成自营双模式结算。
func (s *SubsiteSelfOperatedService) SettlePostUsage(
	ctx context.Context,
	snap *SubsiteSelfOperatedSnapshot,
	input SubsiteUsageCommissionInput,
	baseCost, billedAmount float64,
	usageLogID *int64,
) {
	if s == nil || s.selfRepo == nil || snap == nil || !snap.IsSelfOperated || snap.SubsiteID <= 0 {
		return
	}
	if strings.TrimSpace(input.RequestID) == "" || input.UserID <= 0 {
		return
	}
	backoffs := []time.Duration{0, 250 * time.Millisecond, 900 * time.Millisecond}
	switch snap.FundingMode {
	case SubsiteFundingModeBonusOnly:
		ownerFee := ComputeSelfOperatedBonusOwnerFee(baseCost, billedAmount, snap.BonusBaseFeeRate, snap.BalanceFeeRate)
		var res *SubsiteBonusSettlementResult
		var lastErr error
		for attempt, wait := range backoffs {
			if wait > 0 {
				time.Sleep(wait)
			}
			persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			r, err := s.selfRepo.SettleSelfOperatedBonusUsageAtomic(persistCtx, snap.SubsiteID, snap.OwnerUserID, input, usageLogID, ownerFee)
			cancel()
			if err == nil {
				res = r
				lastErr = nil
				break
			}
			lastErr = err
			logger.LegacyPrintf("service.subsite", "SettleSelfOperatedBonusUsage attempt %d failed: subsite=%d req=%s err=%v", attempt+1, snap.SubsiteID, input.RequestID, err)
		}
		if lastErr != nil {
			logger.LegacyPrintf("service.subsite", "ALERT: SettleSelfOperatedBonusUsage failed after retries: subsite=%d req=%s billed=%.6f ownerFee=%.6f err=%v",
				snap.SubsiteID, input.RequestID, billedAmount, ownerFee, lastErr)
			return
		}
		if res != nil && res.OwnerBalanceDeducted > 0 && snap.OwnerUserID > 0 {
			invCtx, invCancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
			defer invCancel()
			if s.billingCache != nil {
				_ = s.billingCache.InvalidateUserBalance(invCtx, snap.OwnerUserID)
			}
			if s.authCacheInvalidator != nil {
				s.authCacheInvalidator.InvalidateAuthCacheByUserID(invCtx, snap.OwnerUserID)
			}
		}
	default:
		if billedAmount <= 0 {
			return
		}
		// P0-7 防自刷洗白套现：站长本人调用自有自营 balance_only 分组绝不产生 96% 可提现佣金分成。
		if input.UserID == snap.OwnerUserID {
			logger.LegacyPrintf("service.subsite", "SettleSelfOperatedBalanceUsage skipped owner self-call commission: subsite=%d owner=%d req=%s billed=%.6f",
				snap.SubsiteID, snap.OwnerUserID, input.RequestID, billedAmount)
			return
		}
		platformFee, ownerNet := ComputeSelfOperatedBalanceSplit(billedAmount, snap.BalanceFeeRate)
		var lastErr error
		for attempt, wait := range backoffs {
			if wait > 0 {
				time.Sleep(wait)
			}
			persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			_, err := s.selfRepo.SettleSelfOperatedBalanceUsageAtomic(persistCtx, snap.SubsiteID, input, platformFee, ownerNet, snap.FreezeDays)
			cancel()
			if err == nil {
				lastErr = nil
				break
			}
			lastErr = err
			logger.LegacyPrintf("service.subsite", "SettleSelfOperatedBalanceUsage attempt %d failed: subsite=%d req=%s err=%v", attempt+1, snap.SubsiteID, input.RequestID, err)
		}
		if lastErr != nil {
			logger.LegacyPrintf("service.subsite", "ALERT: SettleSelfOperatedBalanceUsage failed after retries: subsite=%d req=%s billed=%.6f ownerNet=%.6f err=%v",
				snap.SubsiteID, input.RequestID, billedAmount, ownerNet, lastErr)
		}
	}
}

// --- Owner Overview ---

func (s *SubsiteSelfOperatedService) GetOwnerOverview(ctx context.Context, subsite *Subsite) (*SubsiteSelfOperatedOwnerOverview, error) {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	usedAcc, usedGrp, err := s.selfRepo.CountOwnerSelfOperatedResources(ctx, subsite.ID)
	if err != nil {
		return nil, err
	}
	balFee, bonusFee := s.resolveEffectiveFeeRates(ctx, subsite)
	funding, err := s.selfRepo.GetSelfOperatedOwnerFeeFundingStatus(ctx, subsite.ID, subsite.OwnerUserID)
	if err != nil {
		return nil, err
	}
	if funding == nil {
		funding = &SubsiteSelfOperatedFeeFundingStatus{}
	}
	var upstreamBal *SubsiteUpstreamBalanceOverview
	if accounts, _, _, _, accErr := s.selfRepo.ListOwnerSelfOperatedAccounts(
		ctx, subsite.ID, "", "", "", pagination.PaginationParams{Page: 1, PageSize: SubsiteMaxSelfOperatedAccountsLimit},
	); accErr == nil {
		upstreamBal = aggregateSubsiteSelfOperatedUpstreamBalance(accounts, time.Now())
	}
	return &SubsiteSelfOperatedOwnerOverview{
		SubsiteID:             subsite.ID,
		SelfOperatedEnabled:   subsite.SelfOperatedEnabled,
		MaxAccounts:           subsite.SelfOperatedMaxAccounts,
		UsedAccounts:          usedAcc,
		MaxGroups:             subsite.SelfOperatedMaxGroups,
		UsedGroups:            usedGrp,
		EffectiveBalanceFee:   balFee,
		EffectiveBonusBaseFee: bonusFee,
		AvailableCommission:   funding.AvailableCommission,
		OwnerBalance:          funding.OwnerBalance,
		TotalAvailableForFee:  funding.TotalAvailableForFee,
		UpstreamBalance:       upstreamBal,
	}, nil
}

// --- Owner Upstream Accounts (5 Types + SSRF + Origin-Change Protection + Redaction) ---

func normalizeSelfOperatedPlatform(raw string) (string, error) {
	p := strings.ToLower(strings.TrimSpace(raw))
	switch p {
	case PlatformAnthropic, PlatformOpenAI, PlatformGemini, PlatformAntigravity, PlatformGrok:
		return p, nil
	default:
		return "", ErrSubsiteInvalidInput
	}
}

func normalizeSelfOperatedAccountType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	switch t {
	case AccountTypeAPIKey, AccountTypeUpstream, AccountTypeOAuth, AccountTypeSetupToken, AccountTypeBedrock:
		return t, nil
	default:
		return "", ErrSubsiteInvalidInput
	}
}

func validateSelfOperatedBaseURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if _, err := urlvalidator.ValidateHTTPSURL(trimmed, urlvalidator.ValidationOptions{AllowPrivate: false}); err != nil {
		return "", ErrSubsiteBrandURLInvalid
	}
	return strings.TrimRight(trimmed, "/"), nil
}

func originKeyFromURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return strings.ToLower(trimmed)
	}
	return strings.ToLower(u.Scheme + "://" + u.Host)
}

func stringFromCredMap(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k]; ok {
			if str, isStr := v.(string); isStr {
				if trimmed := strings.TrimSpace(str); trimmed != "" {
					return trimmed
				}
			}
		}
	}
	return ""
}

func sanitizeSelfOperatedCredentials(
	accountType string,
	raw map[string]any,
	existing map[string]any,
	isUpdate bool,
) (map[string]any, error) {
	if !isUpdate && len(raw) == 0 {
		return nil, ErrSubsiteInvalidInput
	}

	merged := make(map[string]any)
	for k, v := range existing {
		merged[k] = v
	}

	oldBaseURL := stringFromCredMap(existing, "base_url")
	hasNewSecret := false
	newSecretKeys := []string{"api_key", "access_token", "refresh_token", "session_key", "secret_access_key"}
	for _, sk := range newSecretKeys {
		if stringFromCredMap(raw, sk) != "" {
			hasNewSecret = true
			break
		}
	}

	allowedKeys := map[string]bool{
		"api_key": true, "base_url": true, "access_token": true, "refresh_token": true,
		"id_token": true, "session_key": true, "expires_at": true, "client_id": true,
		"email": true, "org_uuid": true, "auth_mode": true, "access_key_id": true,
		"secret_access_key": true, "session_token": true, "region": true,
		"model_mapping": true, "user_agent": true, "custom_error_codes_enabled": true,
	}

	if raw != nil {
		if bRaw, exists := raw["base_url"]; exists {
			bStr, _ := bRaw.(string)
			cleanURL, err := validateSelfOperatedBaseURL(bStr)
			if err != nil {
				return nil, err
			}
			// 修改 base_url 的源且未显式重传新密钥时，拒绝或清空旧密钥防 SSRF 凭据转发窃取。
			if isUpdate && originKeyFromURL(oldBaseURL) != originKeyFromURL(cleanURL) && !hasNewSecret {
				return nil, fmt.Errorf("%w: changing upstream base_url requires re-entering credentials", ErrSubsiteInvalidInput)
			}
			if cleanURL == "" {
				delete(merged, "base_url")
			} else {
				merged["base_url"] = cleanURL
			}
		}
		for k, v := range raw {
			if !allowedKeys[k] || k == "base_url" {
				continue
			}
			if v == nil {
				delete(merged, k)
				continue
			}
			if str, ok := v.(string); ok {
				trimmed := strings.TrimSpace(str)
				if trimmed == "" {
					continue
				}
				merged[k] = trimmed
			} else {
				merged[k] = v
			}
		}
	}

	switch accountType {
	case AccountTypeAPIKey:
		if stringFromCredMap(merged, "api_key") == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if b := stringFromCredMap(merged, "base_url"); b != "" {
			if _, err := validateSelfOperatedBaseURL(b); err != nil {
				return nil, err
			}
		}
	case AccountTypeUpstream:
		b := stringFromCredMap(merged, "base_url")
		if b == "" || stringFromCredMap(merged, "api_key") == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if _, err := validateSelfOperatedBaseURL(b); err != nil {
			return nil, err
		}
	case AccountTypeOAuth:
		if stringFromCredMap(merged, "access_token") == "" {
			return nil, ErrSubsiteInvalidInput
		}
	case AccountTypeSetupToken:
		if stringFromCredMap(merged, "session_key", "access_token") == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if b := stringFromCredMap(merged, "base_url"); b != "" {
			if _, err := validateSelfOperatedBaseURL(b); err != nil {
				return nil, err
			}
		}
	case AccountTypeBedrock:
		authMode := strings.ToLower(stringFromCredMap(merged, "auth_mode"))
		if authMode == "" {
			if stringFromCredMap(merged, "api_key") != "" && stringFromCredMap(merged, "access_key_id") == "" {
				authMode = "apikey"
			} else {
				authMode = "iam"
			}
			merged["auth_mode"] = authMode
		}
		if stringFromCredMap(merged, "region") == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if authMode == "apikey" {
			if stringFromCredMap(merged, "api_key") == "" {
				return nil, ErrSubsiteInvalidInput
			}
		} else if stringFromCredMap(merged, "access_key_id") == "" || stringFromCredMap(merged, "secret_access_key") == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if b := stringFromCredMap(merged, "base_url"); b != "" {
			if _, err := validateSelfOperatedBaseURL(b); err != nil {
				return nil, err
			}
		}
	default:
		return nil, ErrSubsiteInvalidInput
	}

	return merged, nil
}

func maskCredentialSecret(secret string) string {
	s := strings.TrimSpace(secret)
	if s == "" {
		return ""
	}
	if len(s) <= 8 {
		return "****"
	}
	return s[:4] + "****" + s[len(s)-4:]
}

func sanitizeSelfOperatedExtra(raw map[string]any) map[string]any {
	if len(raw) == 0 {
		return map[string]any{}
	}
	allowed := map[string]bool{
		"quota_limit":        true,
		"quota_daily_limit":  true,
		"quota_weekly_limit": true,
		"privacy_mode":       true,
	}
	out := make(map[string]any)
	for k, v := range raw {
		if allowed[k] {
			out[k] = v
		}
	}
	return out
}

func toSelfOperatedAccountItem(acc Account, groupIDs []int64) SubsiteSelfOperatedAccountItem {
	var subID int64
	if acc.SubsiteID != nil {
		subID = *acc.SubsiteID
	}
	rate := 1.0
	if acc.RateMultiplier != nil {
		rate = *acc.RateMultiplier
	}
	secret := stringFromCredMap(acc.Credentials, "api_key", "access_token", "session_key", "access_key_id")
	if groupIDs == nil {
		groupIDs = []int64{}
	}
	var notes string
	if acc.Notes != nil {
		notes = *acc.Notes
	}
	return SubsiteSelfOperatedAccountItem{
		ID:               acc.ID,
		SubsiteID:        subID,
		Name:             acc.Name,
		Platform:         acc.Platform,
		Type:             acc.Type,
		Status:           acc.Status,
		Schedulable:      acc.Schedulable,
		Priority:         acc.Priority,
		Concurrency:      acc.Concurrency,
		RateMultiplier:   rate,
		BaseURL:          stringFromCredMap(acc.Credentials, "base_url"),
		Region:           stringFromCredMap(acc.Credentials, "region"),
		AuthMode:         stringFromCredMap(acc.Credentials, "auth_mode"),
		MaskedCredential: maskCredentialSecret(secret),
		HasCredential:    secret != "",
		Notes:            notes,
		Extra:            sanitizeSelfOperatedExtra(acc.Extra),
		GroupIDs:         groupIDs,
		LastUsedAt:       acc.LastUsedAt,
		CreatedAt:        acc.CreatedAt,
		UpdatedAt:        acc.UpdatedAt,
	}
}

func (s *SubsiteSelfOperatedService) ListOwnerAccounts(
	ctx context.Context,
	subsite *Subsite,
	platform, status, search string,
	params pagination.PaginationParams,
) ([]SubsiteSelfOperatedAccountItem, *pagination.PaginationResult, error) {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return nil, nil, ErrSubsiteNotFound
	}
	accounts, _, groupsByAcc, pg, err := s.selfRepo.ListOwnerSelfOperatedAccounts(ctx, subsite.ID, strings.TrimSpace(platform), strings.TrimSpace(status), strings.TrimSpace(search), params)
	if err != nil {
		return nil, nil, err
	}
	out := make([]SubsiteSelfOperatedAccountItem, 0, len(accounts))
	for i := range accounts {
		out = append(out, toSelfOperatedAccountItem(accounts[i], groupsByAcc[accounts[i].ID]))
	}
	return out, pg, nil
}

func (s *SubsiteSelfOperatedService) CreateOwnerAccount(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteSelfOperatedAccountCreateInput,
	ip string,
) (*SubsiteSelfOperatedAccountItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	usedAcc, _, err := s.selfRepo.CountOwnerSelfOperatedResources(ctx, subsite.ID)
	if err != nil {
		return nil, err
	}
	if subsite.SelfOperatedMaxAccounts <= 0 || usedAcc >= int64(subsite.SelfOperatedMaxAccounts) {
		return nil, ErrSubsiteSelfOperatedQuotaExceeded
	}
	name := SanitizeSubsitePlainText(input.Name, 100)
	if name == "" {
		return nil, ErrSubsiteInvalidInput
	}
	platform, err := normalizeSelfOperatedPlatform(input.Platform)
	if err != nil {
		return nil, err
	}
	accType, err := normalizeSelfOperatedAccountType(input.Type)
	if err != nil {
		return nil, err
	}
	creds, err := sanitizeSelfOperatedCredentials(accType, input.Credentials, nil, false)
	if err != nil {
		return nil, err
	}
	concurrency := input.Concurrency
	if concurrency <= 0 || concurrency > 500 {
		concurrency = 10
	}
	priority := input.Priority
	if priority < 0 || priority > 10000 {
		priority = 50
	}
	rateVal := 1.0
	if input.RateMultiplier != nil {
		if math.IsNaN(*input.RateMultiplier) || math.IsInf(*input.RateMultiplier, 0) || *input.RateMultiplier < 0 || *input.RateMultiplier > 100 {
			return nil, ErrSubsiteInvalidInput
		}
		rateVal = *input.RateMultiplier
	}
	cleanNotes := SanitizeSubsitePlainText(input.Notes, 500)
	var notesPtr *string
	if cleanNotes != "" {
		notesPtr = &cleanNotes
	}
	subID := subsite.ID
	acc := &Account{
		Name:           name,
		Notes:          notesPtr,
		Platform:       platform,
		Type:           accType,
		Credentials:    creds,
		Extra:          sanitizeSelfOperatedExtra(input.Extra),
		Concurrency:    concurrency,
		Priority:       priority,
		RateMultiplier: &rateVal,
		Status:         StatusActive,
		Schedulable:    true,
		SubsiteID:      &subID,
	}
	if err := s.selfRepo.CreateOwnerSelfOperatedAccount(ctx, subsite.ID, acc, input.GroupIDs); err != nil {
		return nil, err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.account.create", "account", fmt.Sprintf("%d", acc.ID), map[string]any{
			"platform": acc.Platform,
			"type":     acc.Type,
			"name":     acc.Name,
		}, ip)
	}
	item := toSelfOperatedAccountItem(*acc, input.GroupIDs)
	return &item, nil
}

func (s *SubsiteSelfOperatedService) UpdateOwnerAccount(
	ctx context.Context,
	subsite *Subsite,
	actorID, accountID int64,
	input SubsiteSelfOperatedAccountUpdateInput,
	ip string,
) (*SubsiteSelfOperatedAccountItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	existing, groupIDs, err := s.selfRepo.GetOwnerSelfOperatedAccount(ctx, subsite.ID, accountID)
	if err != nil {
		return nil, err
	}
	if existing == nil || existing.SubsiteID == nil || *existing.SubsiteID != subsite.ID {
		return nil, ErrSubsiteAccountMismatch
	}
	if input.Name != nil {
		n := SanitizeSubsitePlainText(*input.Name, 100)
		if n == "" {
			return nil, ErrSubsiteInvalidInput
		}
		existing.Name = n
	}
	if input.Status != nil {
		st := strings.TrimSpace(*input.Status)
		if st != StatusActive && st != StatusDisabled {
			return nil, ErrSubsiteInvalidInput
		}
		existing.Status = st
	}
	if input.Schedulable != nil {
		existing.Schedulable = *input.Schedulable
	}
	if input.Priority != nil {
		if *input.Priority < 0 || *input.Priority > 10000 {
			return nil, ErrSubsiteInvalidInput
		}
		existing.Priority = *input.Priority
	}
	if input.Concurrency != nil {
		if *input.Concurrency <= 0 || *input.Concurrency > 500 {
			return nil, ErrSubsiteInvalidInput
		}
		existing.Concurrency = *input.Concurrency
	}
	if input.RateMultiplier != nil {
		if math.IsNaN(*input.RateMultiplier) || math.IsInf(*input.RateMultiplier, 0) || *input.RateMultiplier < 0 || *input.RateMultiplier > 100 {
			return nil, ErrSubsiteInvalidInput
		}
		v := *input.RateMultiplier
		existing.RateMultiplier = &v
	}
	if input.Notes != nil {
		cleanNotes := SanitizeSubsitePlainText(*input.Notes, 500)
		existing.Notes = &cleanNotes
	}
	if input.Credentials != nil {
		creds, cErr := sanitizeSelfOperatedCredentials(existing.Type, input.Credentials, existing.Credentials, true)
		if cErr != nil {
			return nil, cErr
		}
		existing.Credentials = creds
	}
	if input.Extra != nil {
		existing.Extra = sanitizeSelfOperatedExtra(input.Extra)
	}

	if err := s.selfRepo.UpdateOwnerSelfOperatedAccount(ctx, subsite.ID, existing, input.GroupIDs); err != nil {
		return nil, err
	}
	if input.GroupIDs != nil {
		groupIDs = *input.GroupIDs
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.account.update", "account", fmt.Sprintf("%d", existing.ID), map[string]any{
			"name":        existing.Name,
			"status":      existing.Status,
			"schedulable": existing.Schedulable,
		}, ip)
	}
	item := toSelfOperatedAccountItem(*existing, groupIDs)
	return &item, nil
}

func (s *SubsiteSelfOperatedService) DeleteOwnerAccount(ctx context.Context, subsite *Subsite, actorID, accountID int64, ip string) error {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return err
	}
	if err := s.selfRepo.DeleteOwnerSelfOperatedAccount(ctx, subsite.ID, accountID); err != nil {
		return err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.account.delete", "account", fmt.Sprintf("%d", accountID), nil, ip)
	}
	return nil
}

// --- Owner Self-Operated Groups ---

func (s *SubsiteSelfOperatedService) ListOwnerGroups(ctx context.Context, subsite *Subsite) ([]SubsiteSelfOperatedGroupItem, error) {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	return s.selfRepo.ListOwnerSelfOperatedGroups(ctx, subsite.ID)
}

func normalizeFundingModeStrict(raw string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", SubsiteFundingModeBalanceOnly:
		return SubsiteFundingModeBalanceOnly, nil
	case SubsiteFundingModeBonusOnly:
		return SubsiteFundingModeBonusOnly, nil
	default:
		return "", ErrSubsiteInvalidInput
	}
}

func (s *SubsiteSelfOperatedService) CreateOwnerGroup(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteSelfOperatedGroupCreateInput,
	ip string,
) (*SubsiteSelfOperatedGroupItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	_, usedGrp, err := s.selfRepo.CountOwnerSelfOperatedResources(ctx, subsite.ID)
	if err != nil {
		return nil, err
	}
	if subsite.SelfOperatedMaxGroups <= 0 || usedGrp >= int64(subsite.SelfOperatedMaxGroups) {
		return nil, ErrSubsiteSelfOperatedQuotaExceeded
	}
	name := SanitizeSubsitePlainText(input.Name, 100)
	if name == "" {
		return nil, ErrSubsiteInvalidInput
	}
	platform, err := normalizeSelfOperatedPlatform(input.Platform)
	if err != nil {
		return nil, err
	}
	fundingMode, err := normalizeFundingModeStrict(input.SelfOperatedFundingMode)
	if err != nil {
		return nil, err
	}
	rate := input.RateMultiplier
	if rate == 0 {
		rate = 1.0
	}
	if math.IsNaN(rate) || math.IsInf(rate, 0) || rate < SubsiteMinSelfOperatedRateMultiplier || rate > SubsiteMaxRateMultiplier {
		return nil, ErrSubsiteRateOutOfRange
	}
	searchPricePer1k, err := validateAndNormalizeSubsiteSearchPrice(input.SearchPricePer1k)
	if err != nil {
		return nil, err
	}
	subID := subsite.ID
	grp := &Group{
		Name:                    name,
		Description:             SanitizeSubsitePlainText(input.Description, 500),
		Platform:                platform,
		RateMultiplier:          QuantizeUsageBillingAmount(rate),
		SearchPricePer1k:        searchPricePer1k,
		SortOrder:               input.SortOrder,
		IsExclusive:             false,
		Status:                  StatusActive,
		SubscriptionType:        SubscriptionTypeStandard,
		SubsiteID:               &subID,
		SelfOperatedFundingMode: fundingMode,
	}
	created, err := s.selfRepo.CreateOwnerSelfOperatedGroup(ctx, subsite.ID, grp, input.AccountIDs)
	if err != nil {
		return nil, err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.invalidateClusterCaches(ctx)
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.group.create", "group", fmt.Sprintf("%d", created.ID), map[string]any{
			"name":                created.Name,
			"platform":            created.Platform,
			"funding_mode":        created.SelfOperatedFundingMode,
			"rate":                created.RateMultiplier,
			"search_price_per_1k": created.SearchPricePer1k,
		}, ip)
	}
	return created, nil
}

func (s *SubsiteSelfOperatedService) UpdateOwnerGroup(
	ctx context.Context,
	subsite *Subsite,
	actorID, groupID int64,
	input SubsiteSelfOperatedGroupUpdateInput,
	ip string,
) (*SubsiteSelfOperatedGroupItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	if input.Name != nil {
		n := SanitizeSubsitePlainText(*input.Name, 100)
		if n == "" {
			return nil, ErrSubsiteInvalidInput
		}
		input.Name = &n
	}
	if input.Description != nil {
		d := SanitizeSubsitePlainText(*input.Description, 500)
		input.Description = &d
	}
	if input.Status != nil {
		st := strings.TrimSpace(*input.Status)
		if st != StatusActive && st != StatusDisabled {
			return nil, ErrSubsiteInvalidInput
		}
		input.Status = &st
	}
	if input.RateMultiplier != nil {
		if math.IsNaN(*input.RateMultiplier) || math.IsInf(*input.RateMultiplier, 0) || *input.RateMultiplier < SubsiteMinSelfOperatedRateMultiplier || *input.RateMultiplier > SubsiteMaxRateMultiplier {
			return nil, ErrSubsiteRateOutOfRange
		}
		v := QuantizeUsageBillingAmount(*input.RateMultiplier)
		input.RateMultiplier = &v
	}
	if input.SearchPricePer1kSet || input.SearchPricePer1k != nil {
		normalizedSearch, sErr := validateAndNormalizeSubsiteSearchPrice(input.SearchPricePer1k)
		if sErr != nil {
			return nil, sErr
		}
		input.SearchPricePer1k = normalizedSearch
		input.SearchPricePer1kSet = true
	}
	if input.SelfOperatedFundingMode != nil {
		fm, err := normalizeFundingModeStrict(*input.SelfOperatedFundingMode)
		if err != nil {
			return nil, err
		}
		input.SelfOperatedFundingMode = &fm
	}

	updated, err := s.selfRepo.UpdateOwnerSelfOperatedGroup(ctx, subsite.ID, groupID, input)
	if err != nil {
		return nil, err
	}
	if s.authCacheInvalidator != nil {
		s.authCacheInvalidator.InvalidateAuthCacheByGroupID(ctx, groupID)
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.invalidateClusterCaches(ctx)
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.group.update", "group", fmt.Sprintf("%d", groupID), map[string]any{
			"name":                updated.Name,
			"status":              updated.Status,
			"funding_mode":        updated.SelfOperatedFundingMode,
			"rate":                updated.RateMultiplier,
			"search_price_per_1k": updated.SearchPricePer1k,
		}, ip)
	}
	return updated, nil
}

func (s *SubsiteSelfOperatedService) DeleteOwnerGroup(ctx context.Context, subsite *Subsite, actorID, groupID int64, ip string) error {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return err
	}
	if err := s.selfRepo.DeleteOwnerSelfOperatedGroup(ctx, subsite.ID, groupID); err != nil {
		return err
	}
	if s.authCacheInvalidator != nil {
		s.authCacheInvalidator.InvalidateAuthCacheByGroupID(ctx, groupID)
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.invalidateClusterCaches(ctx)
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.group.delete", "group", fmt.Sprintf("%d", groupID), nil, ip)
	}
	return nil
}

func (s *SubsiteSelfOperatedService) BindOwnerGroupAccounts(
	ctx context.Context,
	subsite *Subsite,
	actorID, groupID int64,
	accountIDs []int64,
	ip string,
) (*SubsiteSelfOperatedGroupItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	updated, err := s.selfRepo.BindOwnerSelfOperatedGroupAccounts(ctx, subsite.ID, groupID, accountIDs)
	if err != nil {
		return nil, err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.self_operated.group.bind_accounts", "group", fmt.Sprintf("%d", groupID), map[string]any{
			"account_count": len(accountIDs),
		}, ip)
	}
	return updated, nil
}

// --- Zero-Cost Bonus Redeem Codes & Bonus Wallets ---

func (s *SubsiteSelfOperatedService) IssueBonusRedeemCodes(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteBonusRedeemCodeIssueInput,
	ip string,
) ([]SubsiteRedeemCodeItem, error) {
	if err := s.ensureActiveOwner(subsite); err != nil {
		return nil, err
	}
	if input.Count <= 0 || input.Count > 100 {
		return nil, ErrSubsiteInvalidInput
	}
	amt := QuantizeUsageBillingAmount(input.AmountPerCode)
	if amt <= 0 || amt > 100000 {
		return nil, ErrSubsiteInvalidInput
	}
	cleanNotes := SanitizeSubsitePlainText(input.Notes, 500)
	now := time.Now().UTC()
	codes := make([]RedeemCode, 0, input.Count)
	for i := 0; i < input.Count; i++ {
		codeStr, err := generatePrefixedSubsiteRedeemCode(SubsiteRedeemPrefixBonus)
		if err != nil {
			return nil, err
		}
		codes = append(codes, RedeemCode{
			Code:      codeStr,
			Type:      RedeemTypeSubsiteBonus,
			Value:     amt,
			Status:    StatusUnused,
			ExpiresAt: input.ExpiresAt,
			Notes:     cleanNotes,
			CreatedAt: now,
		})
	}
	items, err := s.selfRepo.IssueSubsiteBonusRedeemCodesAtomic(ctx, subsite.ID, codes)
	if err != nil {
		return nil, err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.bonus_code.issue", "redeem_code", fmt.Sprintf("count:%d", len(items)), map[string]any{
			"count":           len(items),
			"amount_per_code": amt,
		}, ip)
	}
	return items, nil
}

func (s *SubsiteSelfOperatedService) ListBonusRedeemCodes(
	ctx context.Context,
	subsite *Subsite,
	status, search string,
	params pagination.PaginationParams,
) ([]SubsiteRedeemCodeItem, *SubsiteRedeemCodeSummary, *pagination.PaginationResult, error) {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return nil, nil, nil, ErrSubsiteNotFound
	}
	return s.selfRepo.ListSubsiteBonusRedeemCodes(ctx, subsite.ID, strings.TrimSpace(status), strings.TrimSpace(search), params)
}

func (s *SubsiteSelfOperatedService) RevokeBonusRedeemCode(ctx context.Context, subsite *Subsite, actorID, codeID int64, ip string) (*SubsiteRedeemCodeItem, error) {
	if s == nil || s.selfRepo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	item, err := s.selfRepo.RevokeSubsiteBonusRedeemCodeAtomic(ctx, subsite.ID, codeID)
	if err != nil {
		return nil, err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsite.ID, actorID, "owner.bonus_code.revoke", "redeem_code", fmt.Sprintf("%d", codeID), nil, ip)
	}
	return item, nil
}

func (s *SubsiteSelfOperatedService) ListUserBonusWallets(ctx context.Context, userID int64) ([]SubsiteBonusWalletView, error) {
	if s == nil || s.selfRepo == nil || userID <= 0 {
		return []SubsiteBonusWalletView{}, nil
	}
	return s.selfRepo.ListUserSubsiteBonusWallets(ctx, userID)
}

func (s *SubsiteSelfOperatedService) ListUserBonusLedger(ctx context.Context, subsiteID, userID int64, params pagination.PaginationParams) ([]SubsiteBonusLedgerItem, *pagination.PaginationResult, error) {
	if s == nil || s.selfRepo == nil || subsiteID <= 0 || userID <= 0 {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.selfRepo.ListSubsiteBonusLedger(ctx, SubsiteBonusLedgerFilter{
		SubsiteID: subsiteID,
		UserID:    userID,
		Params:    params,
	})
}

// CreditBonusFromRedeem 在兑换服务完成同站校验并核销兑换码后入账用户分站赠金钱包（内部调用入口）。
func (s *SubsiteSelfOperatedService) CreditBonusFromRedeem(ctx context.Context, subsiteID, userID, redeemCodeID int64, amount float64, code string) error {
	if s == nil || s.selfRepo == nil || subsiteID <= 0 || userID <= 0 || amount <= 0 {
		return ErrSubsiteInvalidInput
	}
	remark := fmt.Sprintf("兑换分站赠金码 %s", code)
	return s.selfRepo.CreditSubsiteBonusAtomic(ctx, subsiteID, userID, redeemCodeID, amount, remark)
}

// --- Super Admin Governance ---

func (s *SubsiteSelfOperatedService) ListAdminOverview(ctx context.Context, filter AdminSubsiteSelfOperatedFilter) ([]AdminSubsiteSelfOperatedOverviewItem, *pagination.PaginationResult, error) {
	if s == nil || s.selfRepo == nil {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.selfRepo.ListAdminSelfOperatedOverview(ctx, filter)
}

func (s *SubsiteSelfOperatedService) AdminSetSubsiteSelfOperatedEnabled(ctx context.Context, subsiteID, adminID int64, enabled bool, reason, ip string) error {
	if s == nil || s.selfRepo == nil {
		return ErrSubsiteNotFound
	}
	if err := s.selfRepo.AdminSetSubsiteSelfOperatedEnabled(ctx, subsiteID, enabled); err != nil {
		return err
	}
	if s.subsiteSvc != nil {
		s.subsiteSvc.recordAudit(ctx, subsiteID, adminID, "admin.subsite.self_operated_toggle", "subsite", fmt.Sprintf("%d", subsiteID), map[string]any{
			"self_operated_enabled": enabled,
			"reason":                SanitizeSubsitePlainText(reason, 300),
		}, ip)
		s.subsiteSvc.invalidateClusterCaches(ctx)
	}
	return nil
}

// Ensure errors package usage stays linked if needed in extensions.
var _ = errors.Is

package service

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/util/urlvalidator"
	"github.com/google/uuid"
	gocache "github.com/patrickmn/go-cache"
	"golang.org/x/sync/singleflight"
)

const (
	subsiteTenantCachePositiveTTL = 60 * time.Second
	subsiteTenantCacheNegativeTTL = 15 * time.Second
	subsitePricingCacheTTL        = 30 * time.Second
	subsiteCacheCleanupInterval   = 2 * time.Minute
	subsiteDefaultRatePerDay      = 10
	subsiteDefaultGlobalPerMin    = 120
	subsiteThawLoopInterval       = 5 * time.Minute

	SubsiteMaxModelPlazaDescriptionRunes = 10000
)

var ErrSubsiteOwnerNotFound = infraerrors.NotFound("SUBSITE_OWNER_NOT_FOUND", "未找到该邮箱对应的注册用户")

type subsiteUserEmailResolver interface {
	ResolveUserIDByEmail(ctx context.Context, email string) (int64, error)
}

type Subsite struct {
	ID                           int64                    `json:"id"`
	OwnerUserID                  int64                    `json:"owner_user_id"`
	OwnerEmail                   string                   `json:"owner_email,omitempty"`
	OwnerUsername                string                   `json:"owner_username,omitempty"`
	Status                       string                   `json:"status"`
	SiteName                     string                   `json:"site_name"`
	SiteSubtitle                 string                   `json:"site_subtitle"`
	LogoURL                      string                   `json:"logo_url"`
	ContactURL                   string                   `json:"contact_url"`
	FooterText                   string                   `json:"footer_text"`
	HomeTheme                    string                   `json:"home_theme"`
	HomeCustomURL                string                   `json:"home_custom_url"`
	DefaultThemePalette          string                   `json:"default_theme_palette"`
	DefaultThemeMode             string                   `json:"default_theme_mode"`
	TicketMinBalance             float64                  `json:"ticket_min_balance"`
	ModelPlazaDescription        string                   `json:"model_plaza_description"`
	ShowMainAnnouncements        bool                     `json:"show_main_announcements"`
	ShowRateChangeHints          *bool                    `json:"show_rate_change_hints,omitempty"`
	AutoApproveDomains           bool                     `json:"auto_approve_domains"`
	AutoFollowMainPriceIncrease  bool                     `json:"auto_follow_main_price_increase"`
	GroupAutoSyncRule            SubsiteGroupAutoSyncRule `json:"group_auto_sync_rule"`
	RebateMode                   string                   `json:"rebate_mode"`
	InviteRebateEnabled          *bool                    `json:"invite_rebate_enabled,omitempty"`
	InviteRebateRatePercent      *float64                 `json:"invite_rebate_rate_percent,omitempty"`
	MaxMarkupRatio               float64                  `json:"max_markup_ratio"`
	CommissionFreezeDays         int                      `json:"commission_freeze_days"`
	DailyTransferLimit           float64                  `json:"daily_transfer_limit"`
	DiscountRate                 float64                  `json:"discount_rate"`
	AllowStudio                  bool                     `json:"allow_studio"`
	StudioEnabled                bool                     `json:"studio_enabled"`
	AllowGame                    bool                     `json:"allow_game"`
	GameEnabled                  bool                     `json:"game_enabled"`
	SMTPEnabled                  bool                     `json:"smtp_enabled"`
	SMTPHost                     string                   `json:"smtp_host"`
	SMTPPort                     int                      `json:"smtp_port"`
	SMTPUsername                 string                   `json:"smtp_username"`
	SMTPPasswordEncrypted        string                   `json:"-"`
	SMTPPasswordConfigured       bool                     `json:"smtp_password_configured"`
	SMTPFromEmail                string                   `json:"smtp_from_email"`
	SMTPFromName                 string                   `json:"smtp_from_name"`
	SMTPUseTLS                   bool                     `json:"smtp_use_tls"`
	LoginMediaURL                string                   `json:"login_media_url"`
	LoginMediaType               string                   `json:"login_media_type"`
	PaymentMode                  string                   `json:"payment_mode"`
	ExternalPurchaseURL          string                   `json:"external_purchase_url"`
	SelfOperatedEnabled          bool                     `json:"self_operated_enabled"`
	SelfOperatedBalanceFeeRate   *float64                 `json:"self_operated_balance_fee_rate,omitempty"`
	SelfOperatedBonusBaseFeeRate *float64                 `json:"self_operated_bonus_base_fee_rate,omitempty"`
	SelfOperatedMaxAccounts      int                      `json:"self_operated_max_accounts"`
	SelfOperatedMaxGroups        int                      `json:"self_operated_max_groups"`
	AdminNote                    string                   `json:"admin_note"`
	ApprovedAt                   *time.Time               `json:"approved_at,omitempty"`
	ApprovedBy                   *int64                   `json:"approved_by,omitempty"`
	SuspendedAt                  *time.Time               `json:"suspended_at,omitempty"`
	ClosedAt                     *time.Time               `json:"closed_at,omitempty"`
	CreatedAt                    time.Time                `json:"created_at"`
	UpdatedAt                    time.Time                `json:"updated_at"`

	UserCount int64           `json:"user_count,omitempty"`
	Domains   []SubsiteDomain `json:"domains,omitempty"`
	Wallet    *SubsiteWallet  `json:"wallet,omitempty"`
}

func (s *Subsite) IsInviteRebateEnabled() bool {
	if s == nil {
		return false
	}
	if s.InviteRebateEnabled != nil {
		return *s.InviteRebateEnabled
	}
	return s.RebateMode == SubsiteRebateModeHybrid
}

// ShouldShowRateChangeHints reports whether the subsite displays recent 48h
// group rate-change hints to end-users (defaults to true when unset).
func (s *Subsite) ShouldShowRateChangeHints() bool {
	if s == nil || s.ShowRateChangeHints == nil {
		return true
	}
	return *s.ShowRateChangeHints
}

func (s *Subsite) ToTenant(domain, domainStatus string) *SubsiteTenant {
	if s == nil {
		return nil
	}
	showMain := s.ShowMainAnnouncements
	showRateHints := s.ShouldShowRateChangeHints()
	return &SubsiteTenant{
		ID:                           s.ID,
		OwnerUserID:                  s.OwnerUserID,
		Status:                       s.Status,
		Domain:                       domain,
		DomainStatus:                 domainStatus,
		SiteName:                     s.SiteName,
		SiteSubtitle:                 s.SiteSubtitle,
		LogoURL:                      s.LogoURL,
		ContactURL:                   s.ContactURL,
		FooterText:                   s.FooterText,
		HomeTheme:                    NormalizeSubsiteHomeTheme(s.HomeTheme),
		HomeCustomURL:                s.HomeCustomURL,
		DefaultThemePalette:          NormalizeSubsiteDefaultThemePalette(s.DefaultThemePalette),
		DefaultThemeMode:             NormalizeSubsiteDefaultThemeMode(s.DefaultThemeMode),
		TicketMinBalance:             s.TicketMinBalance,
		ModelPlazaDescription:        s.ModelPlazaDescription,
		ShowMainAnnouncements:        &showMain,
		ShowRateChangeHints:          &showRateHints,
		RebateMode:                   s.RebateMode,
		InviteRebateEnabled:          s.IsInviteRebateEnabled(),
		InviteRebateRatePercent:      s.InviteRebateRatePercent,
		MaxMarkupRatio:               s.MaxMarkupRatio,
		CommissionFreezeDays:         s.CommissionFreezeDays,
		DailyTransferLimit:           s.DailyTransferLimit,
		DiscountRate:                 NormalizeSubsiteDiscountRate(s.DiscountRate),
		AllowStudio:                  s.AllowStudio,
		StudioEnabled:                s.StudioEnabled,
		AllowGame:                    s.AllowGame,
		GameEnabled:                  s.GameEnabled,
		SMTPEnabled:                  s.SMTPEnabled,
		LoginMediaURL:                strings.TrimSpace(s.LoginMediaURL),
		LoginMediaType:               NormalizeSubsiteLoginMediaType(s.LoginMediaType),
		PaymentMode:                  NormalizeSubsitePaymentMode(s.PaymentMode),
		ExternalPurchaseURL:          strings.TrimSpace(s.ExternalPurchaseURL),
		SelfOperatedEnabled:          s.SelfOperatedEnabled,
		SelfOperatedBalanceFeeRate:   s.SelfOperatedBalanceFeeRate,
		SelfOperatedBonusBaseFeeRate: s.SelfOperatedBonusBaseFeeRate,
		SelfOperatedMaxAccounts:      s.SelfOperatedMaxAccounts,
		SelfOperatedMaxGroups:        s.SelfOperatedMaxGroups,
	}
}

type SubsiteDomain struct {
	ID            int64      `json:"id"`
	SubsiteID     int64      `json:"subsite_id"`
	Domain        string     `json:"domain"`
	VerifyToken   string     `json:"verify_token"`
	DNSVerifiedAt *time.Time `json:"dns_verified_at,omitempty"`
	CertStatus    string     `json:"cert_status"`
	CertLastError string     `json:"cert_last_error,omitempty"`
	CertCheckedAt *time.Time `json:"cert_checked_at,omitempty"`
	IsPrimary     bool       `json:"is_primary"`
	Status        string     `json:"status"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type SubsiteWallet struct {
	SubsiteID           int64     `json:"subsite_id"`
	FrozenCommission    float64   `json:"frozen_commission"`
	AvailableCommission float64   `json:"available_commission"`
	TotalEarned         float64   `json:"total_earned"`
	TotalWithdrawn      float64   `json:"total_withdrawn"`
	TotalServiceFees    float64   `json:"total_service_fees"`
	DebtBalance         float64   `json:"debt_balance"`
	UpdatedAt           time.Time `json:"updated_at"`
}

type SubsiteAuditLog struct {
	ID          int64           `json:"id"`
	SubsiteID   int64           `json:"subsite_id"`
	SubsiteName string          `json:"subsite_name,omitempty"`
	ActorUserID int64           `json:"actor_user_id"`
	ActorEmail  string          `json:"actor_email,omitempty"`
	Action      string          `json:"action"`
	TargetType  string          `json:"target_type"`
	TargetID    string          `json:"target_id"`
	DetailJSON  json.RawMessage `json:"detail_json"`
	IP          string          `json:"ip"`
	CreatedAt   time.Time       `json:"created_at"`
}

type SubsiteApplication struct {
	ID                     int64      `json:"id"`
	UserID                 int64      `json:"user_id"`
	UserEmail              string     `json:"user_email,omitempty"`
	Username               string     `json:"username,omitempty"`
	SiteName               string     `json:"site_name"`
	ApplyReason            string     `json:"apply_reason"`
	Status                 string     `json:"status"`
	QualificationType      string     `json:"qualification_type"`
	ThresholdSnapshot      float64    `json:"threshold_snapshot"`
	TotalRechargedSnapshot float64    `json:"total_recharged_snapshot"`
	FeeAmount              float64    `json:"fee_amount"`
	FeePaidAt              *time.Time `json:"fee_paid_at,omitempty"`
	FeeRefID               string     `json:"fee_ref_id,omitempty"`
	FeeRefundedAt          *time.Time `json:"fee_refunded_at,omitempty"`
	RefundRefID            string     `json:"refund_ref_id,omitempty"`
	SubsiteID              *int64     `json:"subsite_id,omitempty"`
	ReviewedBy             *int64     `json:"reviewed_by,omitempty"`
	ReviewedAt             *time.Time `json:"reviewed_at,omitempty"`
	ReviewNote             string     `json:"review_note"`
	CreatedAt              time.Time  `json:"created_at"`
	UpdatedAt              time.Time  `json:"updated_at"`
}

type SubsiteSelfApplyConfig struct {
	Enabled           bool    `json:"enabled"`
	AutoApprove       bool    `json:"auto_approve"`
	MinTotalRecharged float64 `json:"min_total_recharged"`
	BalanceFee        float64 `json:"balance_fee"`
}

type SubsiteApplicationStatusView struct {
	Config                  SubsiteSelfApplyConfig `json:"config"`
	OwnedSubsite            *Subsite               `json:"owned_subsite,omitempty"`
	LatestApplication       *SubsiteApplication    `json:"latest_application,omitempty"`
	UserTotalRecharged      float64                `json:"user_total_recharged"`
	UserBalance             float64                `json:"user_balance"`
	CanApply                bool                   `json:"can_apply"`
	QualificationMethod     string                 `json:"qualification_method"`
	RequiredBalanceFee      float64                `json:"required_balance_fee"`
	MeetsCumulativeRecharge bool                   `json:"meets_cumulative_recharge"`
	IneligibleReason        string                 `json:"ineligible_reason,omitempty"`
}

type SubsiteSelfOperatedGlobalConfig struct {
	BalanceFeeRate     float64 `json:"balance_fee_rate"`
	BonusBaseFeeRate   float64 `json:"bonus_base_fee_rate"`
	DefaultMaxAccounts int     `json:"default_max_accounts"`
	DefaultMaxGroups   int     `json:"default_max_groups"`
}

type SubsiteRefundGlobalConfig struct {
	RefundFeeRate     float64 `json:"refund_fee_rate"`
	RefundReviewHours int     `json:"refund_review_hours"`
}

type AdminSubsiteConfigResult struct {
	CnameTarget         string                          `json:"cname_target"`
	DbCnameTarget       string                          `json:"db_cname_target"`
	EnvCnameTarget      string                          `json:"env_cname_target"`
	EdgeSecretReady     bool                            `json:"edge_secret_ready"`
	AwaitingDomainCount int64                           `json:"awaiting_domain_count"`
	SelfApply           SubsiteSelfApplyConfig          `json:"self_apply"`
	SelfOperated        SubsiteSelfOperatedGlobalConfig `json:"self_operated"`
	Refund              SubsiteRefundGlobalConfig       `json:"refund"`
}

type SubsiteAdminConfigUpdateInput struct {
	CnameTarget  *string
	SelfApply    *SubsiteSelfApplyConfig
	SelfOperated *SubsiteSelfOperatedGlobalConfig
	Refund       *SubsiteRefundGlobalConfig
}

type SubsiteListFilter struct {
	Status          string
	Search          string
	AwaitingDomains bool
	Params          pagination.PaginationParams
}

type SubsiteApplicationFilter struct {
	Status string
	Search string
	Params pagination.PaginationParams
}

type SubsiteAuditFilter struct {
	SubsiteID int64
	Action    string
	Params    pagination.PaginationParams
}

type SubsiteCreateInput struct {
	OwnerUserID                  int64
	OwnerEmail                   string
	SiteName                     string
	InitialDomain                string
	RebateMode                   string
	MaxMarkupRatio               float64
	CommissionFreezeDays         int
	DailyTransferLimit           float64
	DiscountRate                 float64
	AllowStudio                  bool
	StudioEnabled                bool
	AllowGame                    bool
	GameEnabled                  bool
	SelfOperatedEnabled          *bool
	SelfOperatedBalanceFeeRate   *float64
	SelfOperatedBonusBaseFeeRate *float64
	SelfOperatedMaxAccounts      *int
	SelfOperatedMaxGroups        *int
	AutoApprove                  bool
	AdminID                      int64
	AdminNote                    string
}

type SubsitePolicyUpdateInput struct {
	SiteName                          *string
	RebateMode                        *string
	MaxMarkupRatio                    *float64
	CommissionFreezeDays              *int
	DailyTransferLimit                *float64
	DiscountRate                      *float64
	AllowStudio                       *bool
	StudioEnabled                     *bool
	AllowGame                         *bool
	GameEnabled                       *bool
	SelfOperatedEnabled               *bool
	SelfOperatedBalanceFeeRate        *float64
	ClearSelfOperatedBalanceFeeRate   bool
	SelfOperatedBonusBaseFeeRate      *float64
	ClearSelfOperatedBonusBaseFeeRate bool
	SelfOperatedMaxAccounts           *int
	SelfOperatedMaxGroups             *int
	AdminNote                         *string
}

type SubsiteBrandUpdateInput struct {
	SiteName                    *string
	SiteSubtitle                *string
	LogoURL                     *string
	ContactURL                  *string
	FooterText                  *string
	HomeTheme                   *string
	HomeCustomURL               *string
	DefaultThemePalette         *string
	DefaultThemeMode            *string
	TicketMinBalance            *float64
	ModelPlazaDescription       *string
	ShowMainAnnouncements       *bool
	ShowRateChangeHints         *bool
	AutoFollowMainPriceIncrease *bool
	StudioEnabled               *bool
	GameEnabled                 *bool
	LoginMediaURL               *string
	LoginMediaType              *string
	PaymentMode                 *string
	ExternalPurchaseURL         *string
}

const (
	SubsiteHomeThemeFlagship  = "flagship"
	SubsiteHomeThemeClassic   = "classic"
	SubsiteHomeThemeTerminal  = "terminal"
	SubsiteHomeThemeEditorial = "editorial"
	SubsiteHomeThemeCustom    = "custom"
)

func NormalizeSubsiteHomeTheme(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case SubsiteHomeThemeClassic:
		return SubsiteHomeThemeClassic
	case SubsiteHomeThemeTerminal:
		return SubsiteHomeThemeTerminal
	case SubsiteHomeThemeEditorial:
		return SubsiteHomeThemeEditorial
	case SubsiteHomeThemeCustom:
		return SubsiteHomeThemeCustom
	default:
		return SubsiteHomeThemeFlagship
	}
}

// NormalizeSubsiteDefaultThemePalette normalizes the configured default Pearl palette for a subsite.
// Empty string means follow platform default.
func NormalizeSubsiteDefaultThemePalette(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "ios",
		"google",
		"glacier",
		"liquid-glass",
		"cobalt",
		"bento",
		"obsidian",
		"black-gold",
		"wasteland-industrial",
		"neutral-black",
		"nexus",
		"pop",
		"vermilion",
		"mineral",
		"jade",
		"iris",
		"dream-pink",
		"powder-blue":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return ""
	}
}

// NormalizeSubsiteDefaultThemeMode normalizes the configured default color mode ("dark", "light", or "" for default).
func NormalizeSubsiteDefaultThemeMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "dark", "light":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return ""
	}
}

type SubsiteDomainCNAMECheckResult struct {
	Domain         string `json:"domain"`
	CnameTarget    string `json:"cname_target"`
	Matched        bool   `json:"matched"`
	MatchMethod    string `json:"match_method,omitempty"`
	ResolvedTarget string `json:"resolved_target,omitempty"`
	Detail         string `json:"detail,omitempty"`
}

type SubsiteDomainHTTPSCheckResult struct {
	Domain     string `json:"domain"`
	Reachable  bool   `json:"reachable"`
	StatusCode int    `json:"status_code,omitempty"`
	ErrorCode  string `json:"error_code,omitempty"`
	Detail     string `json:"detail,omitempty"`
}

type SubsiteOwnerOverview struct {
	Subsite       *Subsite        `json:"subsite"`
	Wallet        *SubsiteWallet  `json:"wallet"`
	Domains       []SubsiteDomain `json:"domains"`
	CnameTarget   string          `json:"cname_target"`
	UserCount     int64           `json:"user_count"`
	ActiveDomains int64           `json:"active_domains"`
}

type SubsiteTLSRateLimiter interface {
	AllowTLSAsk(ctx context.Context, domain string, perDomainPerDay, globalPerMin int) (bool, error)
}

type SubsiteRepository interface {
	CreateSubsiteWithWallet(ctx context.Context, sub *Subsite) error
	GetSubsiteByID(ctx context.Context, id int64) (*Subsite, error)
	GetSubsiteByOwnerUserID(ctx context.Context, ownerUserID int64) (*Subsite, error)
	ListSubsites(ctx context.Context, filter SubsiteListFilter) ([]Subsite, *pagination.PaginationResult, error)
	UpdateSubsiteStatus(ctx context.Context, id int64, status string, actorID *int64, note string) (*Subsite, error)
	UpdateSubsitePolicy(ctx context.Context, id int64, input SubsitePolicyUpdateInput) (*Subsite, error)
	UpdateSubsiteBranding(ctx context.Context, id int64, input SubsiteBrandUpdateInput) (*Subsite, error)
	UpdateSubsiteSMTP(ctx context.Context, id int64, input SubsiteSMTPUpdateInput) (*Subsite, error)
	UpdateSubsiteLoginMedia(ctx context.Context, id int64, mediaURL, mediaType string) (*Subsite, error)
	CountSubsiteUsers(ctx context.Context, subsiteID int64) (int64, error)

	CreateDomain(ctx context.Context, dom *SubsiteDomain) error
	GetDomainByID(ctx context.Context, id int64) (*SubsiteDomain, error)
	GetDomainByName(ctx context.Context, domain string) (*SubsiteDomain, error)
	ListDomainsBySubsiteID(ctx context.Context, subsiteID int64) ([]SubsiteDomain, error)
	MarkDomainVerified(ctx context.Context, id int64, autoActivate bool) (*SubsiteDomain, error)
	UpdateDomainStatus(ctx context.Context, id int64, status string) (*SubsiteDomain, error)
	SetPrimaryDomain(ctx context.Context, subsiteID, domainID int64) (*SubsiteDomain, error)
	DeleteDomain(ctx context.Context, subsiteID, domainID int64) error
	CountAwaitingDomains(ctx context.Context) (int64, error)
	ResolveTenantByDomain(ctx context.Context, domain string) (*SubsiteTenant, bool, error)

	GetUserApplicationStats(ctx context.Context, userID int64) (totalRecharged float64, balance float64, subsiteID *int64, err error)
	HasTeamConflict(ctx context.Context, userID int64) (bool, error)
	GetLatestApplicationByUserID(ctx context.Context, userID int64) (*SubsiteApplication, error)
	SubmitApplicationAtomic(ctx context.Context, app *SubsiteApplication, deductBalance bool) error
	ListApplications(ctx context.Context, filter SubsiteApplicationFilter) ([]SubsiteApplication, *pagination.PaginationResult, error)
	ApproveApplicationAtomic(ctx context.Context, appID, adminID int64, note string, autoActivateSubsite bool) (*SubsiteApplication, *Subsite, error)
	RejectApplicationAtomic(ctx context.Context, appID, adminID int64, note string) (*SubsiteApplication, error)

	CreateAuditLog(ctx context.Context, entry *SubsiteAuditLog) error
	ListAuditLogs(ctx context.Context, filter SubsiteAuditFilter) ([]SubsiteAuditLog, *pagination.PaginationResult, error)

	// M2: User Ownership, Distribution Pricing & Commission Ledger
	GetUserSubsiteID(ctx context.Context, userID int64) (*int64, error)
	BindUserToSubsiteIfEmpty(ctx context.Context, userID, subsiteID int64) (bool, error)
	ListSubsiteUsers(ctx context.Context, subsiteID int64, search, status string, params pagination.PaginationParams) ([]SubsiteDownstreamUserItem, *pagination.PaginationResult, error)
	UpdateSubsiteUserStatus(ctx context.Context, subsiteID, targetUserID int64, status string) error

	ListAdminDistributableGroups(ctx context.Context) ([]DistributableGroupItem, error)
	UpdateGroupDistribution(ctx context.Context, groupID int64, distributable bool, minRate *float64) (*DistributableGroupItem, error)
	ListSubsiteGroupConfigs(ctx context.Context, subsiteID int64) ([]SubsiteGroupConfigView, error)
	UpsertSubsiteGroupConfig(ctx context.Context, subsiteID, groupID int64, input SubsiteGroupConfigUpsertInput) (*SubsiteGroupConfigView, error)
	ListSubsiteUserGroupRates(ctx context.Context, subsiteID, userID int64) ([]SubsiteUserGroupRateItem, error)
	UpsertSubsiteUserGroupRate(ctx context.Context, subsiteID, userID, groupID int64, rate float64) error
	DeleteSubsiteUserGroupRate(ctx context.Context, subsiteID, userID, groupID int64) error
	ResolveSubsiteGroupPricing(ctx context.Context, subsiteID, userID, groupID int64) (*SubsiteBillingResolution, error)
	ListEffectiveSubsiteRatesForUser(ctx context.Context, subsiteID, userID int64) (map[int64]SubsiteGroupConfigView, error)

	RecordUsageCommissionAtomic(ctx context.Context, subsiteID int64, input SubsiteUsageCommissionInput, platformCost, spreadAmount float64, freezeDays int) (bool, error)
	ThawDueCommissionsAtomic(ctx context.Context, subsiteID int64) (int64, float64, error)
	ForceThawCommissionsAtomic(ctx context.Context, subsiteID int64) (int64, float64, error)
	ListSubsiteIDsWithDueCommissions(ctx context.Context, limit int) ([]int64, error)
	GetTodayTransferredAmount(ctx context.Context, subsiteID int64) (float64, error)
	TransferCommissionToBalanceAtomic(ctx context.Context, subsiteID, ownerUserID int64, amount, dailyLimit float64, refID, note string) (*SubsiteWallet, float64, error)
	ListCommissionLedger(ctx context.Context, filter SubsiteCommissionLedgerFilter) ([]SubsiteCommissionLedgerItem, *pagination.PaginationResult, error)
	ListSubsiteUsageDaily(ctx context.Context, subsiteID int64, days int) ([]SubsiteUsageDailyItem, error)

	// M3 & M4: Announcements, Subsite Redeem Codes, Orders/Rebate/Refunds, Sub-User Transfer & Wallet Adjust
	GetAnnouncementSubsiteMap(ctx context.Context, ids []int64) (map[int64]int64, error)
	GetAnnouncementSubsiteID(ctx context.Context, id int64) (*int64, error)
	ListActiveSubsiteAnnouncements(ctx context.Context, subsiteID int64, now time.Time) ([]Announcement, error)
	ListSubsiteAnnouncements(ctx context.Context, subsiteID int64, status, search string, params pagination.PaginationParams) ([]Announcement, *pagination.PaginationResult, error)
	CreateSubsiteAnnouncement(ctx context.Context, subsiteID int64, a *Announcement) error
	UpdateSubsiteAnnouncement(ctx context.Context, subsiteID int64, a *Announcement) error
	DeleteSubsiteAnnouncement(ctx context.Context, subsiteID, announcementID int64) error

	GetRedeemCodeSubsiteID(ctx context.Context, codeID int64) (*int64, error)
	ListSubsiteRedeemCodes(ctx context.Context, subsiteID int64, status, search string, params pagination.PaginationParams) ([]SubsiteRedeemCodeItem, *SubsiteRedeemCodeSummary, *pagination.PaginationResult, error)
	IssueSubsiteRedeemCodesAtomic(ctx context.Context, subsiteID, ownerUserID int64, fundingSource string, codes []RedeemCode, totalCost float64, refID, note string) (*SubsiteWallet, []SubsiteRedeemCodeItem, error)
	RevokeSubsiteRedeemCodeAtomic(ctx context.Context, subsiteID, ownerUserID, codeID int64) (*SubsiteRedeemCodeItem, *SubsiteWallet, string, error)

	BindPaymentOrderSubsiteIfEmpty(ctx context.Context, orderID, subsiteID int64) (bool, error)
	GetPaymentOrderSubsiteID(ctx context.Context, orderID int64) (*int64, error)
	RecordSubsiteRechargeStatsAtomic(ctx context.Context, orderID, subsiteID int64, rechargeAmount float64) error
	RecordOrderInviteRebateAtomic(ctx context.Context, subsiteID, orderID, userID int64, baseAmount, rebateAmount float64, freezeDays int, note string) (bool, error)
	ReverseOrderRebateOnRefundAtomic(ctx context.Context, orderID int64, orderAmount, refundAmount float64, reason string) (int64, float64, error)
	ListSubsiteOrders(ctx context.Context, subsiteID int64, status, search string, params pagination.PaginationParams) ([]SubsiteOrderItem, *pagination.PaginationResult, error)

	TransferCommissionToSubUserAtomic(ctx context.Context, subsiteID, ownerUserID, targetUserID int64, amount, dailyLimit float64, refID, note string) (*SubsiteWallet, float64, error)
	TransferBalanceToSubUserAtomic(ctx context.Context, subsiteID, ownerUserID, targetUserID int64, amount float64, refID, note string) (*SubsiteWallet, float64, float64, error)
	AdminAdjustSubsiteWalletAtomic(ctx context.Context, subsiteID int64, action string, amount float64, refID, note string) (*SubsiteWallet, error)
}

type cachedSubsiteTenantEntry struct {
	found  bool
	tenant *SubsiteTenant
}

type cachedUserSubsiteEntry struct {
	subsiteID int64
}

type cachedSubsitePricingEntry struct {
	found bool
	res   *SubsiteBillingResolution
}

type cachedSubsiteByIDEntry struct {
	found   bool
	subsite *Subsite
}

type cachedMainGroupFloorEntry struct {
	distributable bool
	rawFloor      float64
	found         bool
}

type SubsiteService struct {
	repo                       SubsiteRepository
	settingRepo                SettingRepository
	settingService             *SettingService
	billingCache               *BillingCacheService
	authCacheInvalidator       APIKeyAuthCacheInvalidator
	membershipCacheInvalidator func()
	cacheInvalidationPubSub    SubsiteCacheInvalidationPubSub
	cacheInstanceID            string
	cfg                        *config.Config
	dnsResolver                SubsiteDNSResolver
	tlsRateLimiter             SubsiteTLSRateLimiter
	encryptor                  SecretEncryptor
	mediaDir                   string

	tenantCache    *gocache.Cache
	tenantCacheGen atomic.Int64
	userCache      *gocache.Cache
	userCacheGen   atomic.Int64
	pricingCache   *gocache.Cache
	pricingGen     atomic.Int64
	smtpCache      *gocache.Cache
	smtpCacheGen   atomic.Int64
	sf             singleflight.Group

	localRateMu      sync.Mutex
	localDomainHits  map[string][]time.Time
	localGlobalHits  []time.Time
	httpsProbeClient *http.Client

	thawMu                  sync.Mutex
	thawStopCh              chan struct{}
	thawWG                  sync.WaitGroup
	cacheInvalidationStart  sync.Once
	cacheInvalidationStop   sync.Once
	cacheInvalidationCancel context.CancelFunc
	cacheInvalidationWG     sync.WaitGroup
}

func NewSubsiteService(
	repo SubsiteRepository,
	settingRepo SettingRepository,
	cfg *config.Config,
	tlsRateLimiter SubsiteTLSRateLimiter,
) *SubsiteService {
	return &SubsiteService{
		repo:            repo,
		settingRepo:     settingRepo,
		cacheInstanceID: uuid.NewString(),
		cfg:             cfg,
		dnsResolver:     NewDefaultSubsiteDNSResolver(),
		tlsRateLimiter:  tlsRateLimiter,
		tenantCache:     gocache.New(subsiteTenantCachePositiveTTL, subsiteCacheCleanupInterval),
		userCache:       gocache.New(subsitePricingCacheTTL, subsiteCacheCleanupInterval),
		pricingCache:    gocache.New(subsitePricingCacheTTL, subsiteCacheCleanupInterval),
		smtpCache:       gocache.New(subsitePricingCacheTTL, subsiteCacheCleanupInterval),
		mediaDir:        resolveSubsiteMediaDir(),
		localDomainHits: make(map[string][]time.Time),
	}
}

func (s *SubsiteService) SetSecretEncryptor(enc SecretEncryptor) {
	if s != nil {
		s.encryptor = enc
	}
}

func (s *SubsiteService) SetMediaDir(dir string) {
	if s != nil && strings.TrimSpace(dir) != "" {
		s.mediaDir = strings.TrimSpace(dir)
	}
}

func (s *SubsiteService) SetSettingService(settingSvc *SettingService) {
	if s != nil {
		s.settingService = settingSvc
	}
}

func (s *SubsiteService) SetBillingCacheService(cache *BillingCacheService) {
	if s != nil {
		s.billingCache = cache
		if s.cacheInvalidationPubSub == nil && cache != nil {
			s.cacheInvalidationPubSub = cache
		}
	}
}

func (s *SubsiteService) SetAuthCacheInvalidator(invalidator APIKeyAuthCacheInvalidator) {
	if s != nil {
		s.authCacheInvalidator = invalidator
	}
}

func (s *SubsiteService) SetMembershipCacheInvalidator(invalidator func()) {
	if s != nil {
		s.membershipCacheInvalidator = invalidator
	}
}

func (s *SubsiteService) SetCacheInvalidationPubSub(pubsub SubsiteCacheInvalidationPubSub) {
	if s != nil {
		s.cacheInvalidationPubSub = pubsub
	}
}

func (s *SubsiteService) SetDNSResolver(resolver SubsiteDNSResolver) {
	if s != nil && resolver != nil {
		s.dnsResolver = resolver
	}
}

func (s *SubsiteService) Repository() SubsiteRepository {
	if s == nil {
		return nil
	}
	return s.repo
}

func (s *SubsiteService) InvalidateLocalCaches() {
	if s == nil {
		return
	}
	s.tenantCacheGen.Add(1)
	if s.tenantCache != nil {
		s.tenantCache.Flush()
	}
	s.userCacheGen.Add(1)
	if s.userCache != nil {
		s.userCache.Flush()
	}
	s.pricingGen.Add(1)
	if s.pricingCache != nil {
		s.pricingCache.Flush()
	}
	s.smtpCacheGen.Add(1)
	if s.smtpCache != nil {
		s.smtpCache.Flush()
	}
	if s.membershipCacheInvalidator != nil {
		s.membershipCacheInvalidator()
	}
}

func cloneSubsite(src *Subsite) *Subsite {
	if src == nil {
		return nil
	}
	cp := *src
	if src.InviteRebateEnabled != nil {
		v := *src.InviteRebateEnabled
		cp.InviteRebateEnabled = &v
	}
	if src.InviteRebateRatePercent != nil {
		v := *src.InviteRebateRatePercent
		cp.InviteRebateRatePercent = &v
	}
	if src.SelfOperatedBalanceFeeRate != nil {
		v := *src.SelfOperatedBalanceFeeRate
		cp.SelfOperatedBalanceFeeRate = &v
	}
	if src.SelfOperatedBonusBaseFeeRate != nil {
		v := *src.SelfOperatedBonusBaseFeeRate
		cp.SelfOperatedBonusBaseFeeRate = &v
	}
	return &cp
}

func (s *SubsiteService) GetSubsiteByIDCached(ctx context.Context, subsiteID int64) (*Subsite, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, ErrSubsiteNotFound
	}
	cacheKey := fmt.Sprintf("subsite_by_id:%d", subsiteID)
	if s.tenantCache != nil {
		if cached, hit := s.tenantCache.Get(cacheKey); hit {
			if entry, ok := cached.(cachedSubsiteByIDEntry); ok {
				if !entry.found || entry.subsite == nil {
					return nil, ErrSubsiteNotFound
				}
				return cloneSubsite(entry.subsite), nil
			}
		}
	}
	gen := s.tenantCacheGen.Load()
	val, err, _ := s.sf.Do("subsite:by_id:"+strconv.FormatInt(subsiteID, 10), func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		sub, repoErr := s.repo.GetSubsiteByID(lookupCtx, subsiteID)
		if repoErr != nil {
			if errors.Is(repoErr, ErrSubsiteNotFound) && s.tenantCache != nil && s.tenantCacheGen.Load() == gen {
				s.tenantCache.Set(cacheKey, cachedSubsiteByIDEntry{found: false}, subsiteTenantCacheNegativeTTL)
			}
			return nil, repoErr
		}
		entry := cachedSubsiteByIDEntry{found: sub != nil, subsite: cloneSubsite(sub)}
		if s.tenantCache != nil && s.tenantCacheGen.Load() == gen {
			ttl := subsiteTenantCachePositiveTTL
			if !entry.found {
				ttl = subsiteTenantCacheNegativeTTL
			}
			s.tenantCache.Set(cacheKey, entry, ttl)
		}
		return entry, nil
	})
	if err != nil {
		return nil, err
	}
	entry, _ := val.(cachedSubsiteByIDEntry)
	if !entry.found || entry.subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	return cloneSubsite(entry.subsite), nil
}

// invalidateClusterCaches 先清空本节点内存缓存，再通过 Redis Pub/Sub 广播失效全集群。
// Redis 不可用或未配置时优雅降级为仅清本地。
func (s *SubsiteService) invalidateClusterCaches(ctx context.Context) {
	if s == nil {
		return
	}
	s.InvalidateLocalCaches()
	if s.cacheInvalidationPubSub == nil {
		return
	}
	pubCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	payload := s.cacheInstanceID
	if payload == "" {
		payload = "all"
	}
	if err := s.cacheInvalidationPubSub.PublishSubsiteCacheInvalidation(pubCtx, payload); err != nil {
		logger.LegacyPrintf("service.subsite", "Warning: publish subsite cache invalidation failed (degraded to local): %v", err)
	}
}

// StartCacheInvalidationSubscriber 启动分站本地缓存跨实例 Redis Pub/Sub 失效订阅。
func (s *SubsiteService) StartCacheInvalidationSubscriber(ctx context.Context) {
	if s == nil || s.cacheInvalidationPubSub == nil {
		return
	}
	s.cacheInvalidationStart.Do(func() {
		subCtx, cancel := context.WithCancel(ctx)
		s.cacheInvalidationCancel = cancel
		s.cacheInvalidationWG.Add(1)
		go func() {
			defer s.cacheInvalidationWG.Done()
			backoff := time.Second
			for {
				startedAt := time.Now()
				err := s.cacheInvalidationPubSub.SubscribeSubsiteCacheInvalidation(subCtx, func(payload string) {
					if payload != "" && payload == s.cacheInstanceID {
						return
					}
					s.InvalidateLocalCaches()
				})
				if subCtx.Err() != nil {
					return
				}
				if time.Since(startedAt) >= 10*time.Second {
					backoff = time.Second
				}
				if err != nil {
					logger.LegacyPrintf("service.subsite", "Warning: subsite cache invalidation subscriber error; retrying: %v", err)
				}
				timer := time.NewTimer(backoff)
				select {
				case <-subCtx.Done():
					timer.Stop()
					return
				case <-timer.C:
				}
				if backoff < 30*time.Second {
					backoff *= 2
					if backoff > 30*time.Second {
						backoff = 30 * time.Second
					}
				}
			}
		}()
	})
}

type subsiteIdempotencyCtxKey struct{}

// WithSubsiteIdempotencyKey 将调用方传入的幂等键写入上下文，供分站资金接口复用。
func WithSubsiteIdempotencyKey(ctx context.Context, key string) context.Context {
	clean := strings.TrimSpace(key)
	if clean == "" {
		return ctx
	}
	if len(clean) > 64 {
		clean = clean[:64]
	}
	return context.WithValue(ctx, subsiteIdempotencyCtxKey{}, clean)
}

func resolveSubsiteIdempotencyRef(ctx context.Context, prefix string) string {
	if ctx != nil {
		if key, ok := ctx.Value(subsiteIdempotencyCtxKey{}).(string); ok && strings.TrimSpace(key) != "" {
			return prefix + ":" + strings.TrimSpace(key)
		}
	}
	return prefix + ":" + uuid.NewString()
}

func (s *SubsiteService) ResolveTenantForMiddleware(ctx context.Context, rawHost string) (*SubsiteTenant, bool, error) {
	if s == nil || s.repo == nil {
		return nil, false, nil
	}
	bareHost, ok := StripHostPort(rawHost)
	if !ok {
		return nil, false, nil
	}
	domain, err := NormalizeSubsiteDomain(bareHost)
	if err != nil {
		return nil, false, nil
	}

	if s.tenantCache != nil {
		if cached, hit := s.tenantCache.Get(domain); hit {
			if entry, ok := cached.(*cachedSubsiteTenantEntry); ok && entry != nil {
				if !entry.found || entry.tenant == nil {
					return nil, false, nil
				}
				cp := *entry.tenant
				return &cp, true, nil
			}
		}
	}

	gen := s.tenantCacheGen.Load()
	val, err, _ := s.sf.Do("tenant:"+domain, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Second)
		defer cancel()
		tenant, found, repoErr := s.repo.ResolveTenantByDomain(lookupCtx, domain)
		if repoErr != nil {
			return nil, repoErr
		}
		entry := &cachedSubsiteTenantEntry{found: found, tenant: tenant}
		if s.tenantCache != nil && s.tenantCacheGen.Load() == gen {
			ttl := subsiteTenantCacheNegativeTTL
			if found && tenant != nil {
				ttl = subsiteTenantCachePositiveTTL
			}
			s.tenantCache.Set(domain, entry, ttl)
		}
		return entry, nil
	})
	if err != nil {
		return nil, false, err
	}
	entry, _ := val.(*cachedSubsiteTenantEntry)
	if entry == nil || !entry.found || entry.tenant == nil {
		return nil, false, nil
	}
	cp := *entry.tenant
	return &cp, true, nil
}

// --- Configuration & CNAME Resolution ---

func (s *SubsiteService) envCnameTarget() string {
	if s == nil || s.cfg == nil {
		return ""
	}
	return normalizeOptionalDomain(s.cfg.Subsite.CnameTarget)
}

func normalizeOptionalDomain(raw string) string {
	trimmed := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(raw), "."))
	if trimmed == "" {
		return ""
	}
	if d, err := NormalizeSubsiteDomain(trimmed); err == nil {
		return d
	}
	return ""
}

func (s *SubsiteService) ResolveCnameTarget(ctx context.Context) (effective, dbVal, envVal string) {
	envVal = s.envCnameTarget()
	if s != nil && s.settingRepo != nil {
		if raw, err := s.settingRepo.GetValue(ctx, SubsiteSettingKeyCnameTarget); err == nil {
			dbVal = normalizeOptionalDomain(raw)
		}
	}
	effective = dbVal
	if effective == "" {
		effective = envVal
	}
	return effective, dbVal, envVal
}

// IsSubsiteEnabled 检查分站系统总开关是否开启（默认关闭）。
func (s *SubsiteService) IsSubsiteEnabled(ctx context.Context) bool {
	if s == nil {
		return SubsiteEnabledDefault
	}
	if s.settingService != nil {
		return s.settingService.IsSubsiteEnabled(ctx)
	}
	if s.settingRepo == nil {
		return SubsiteEnabledDefault
	}
	val, err := s.settingRepo.GetValue(ctx, SettingKeySubsiteEnabled)
	if err != nil {
		return SubsiteEnabledDefault
	}
	return val == "true"
}

func (s *SubsiteService) ResolveSelfApplyConfig(ctx context.Context) SubsiteSelfApplyConfig {
	cfg := SubsiteSelfApplyConfig{
		Enabled:           false,
		AutoApprove:       false,
		MinTotalRecharged: 100,
		BalanceFee:        50,
	}
	if s == nil || s.settingRepo == nil {
		return cfg
	}
	vals, err := s.settingRepo.GetMultiple(ctx, []string{
		SubsiteSettingKeySelfApplyEnabled,
		SubsiteSettingKeySelfApplyAutoApprove,
		SubsiteSettingKeySelfApplyMinRecharge,
		SubsiteSettingKeySelfApplyBalanceFee,
	})
	if err != nil {
		return cfg
	}
	cfg.Enabled = vals[SubsiteSettingKeySelfApplyEnabled] == "true"
	cfg.AutoApprove = vals[SubsiteSettingKeySelfApplyAutoApprove] == "true"
	if v, err := strconv.ParseFloat(strings.TrimSpace(vals[SubsiteSettingKeySelfApplyMinRecharge]), 64); err == nil && v >= 0 && v <= SubsiteMaxMonetaryAmount {
		cfg.MinTotalRecharged = v
	}
	if v, err := strconv.ParseFloat(strings.TrimSpace(vals[SubsiteSettingKeySelfApplyBalanceFee]), 64); err == nil && v >= 0 && v <= SubsiteMaxMonetaryAmount {
		cfg.BalanceFee = v
	}
	return cfg
}

func (s *SubsiteService) ResolveSelfOperatedGlobalConfig(ctx context.Context) SubsiteSelfOperatedGlobalConfig {
	cfg := SubsiteSelfOperatedGlobalConfig{
		BalanceFeeRate:     SubsiteDefaultSelfOperatedBalanceFeeRate,
		BonusBaseFeeRate:   SubsiteDefaultSelfOperatedBonusBaseFeeRate,
		DefaultMaxAccounts: SubsiteDefaultSelfOperatedMaxAccounts,
		DefaultMaxGroups:   SubsiteDefaultSelfOperatedMaxGroups,
	}
	if s == nil || s.settingRepo == nil {
		return cfg
	}
	const cacheKey = "self_op:global_cfg"
	if s.pricingCache != nil {
		if cached, hit := s.pricingCache.Get(cacheKey); hit {
			if parsed, ok := cached.(SubsiteSelfOperatedGlobalConfig); ok {
				return parsed
			}
		}
	}
	gen := s.pricingGen.Load()
	val, err, _ := s.sf.Do("subsite:"+cacheKey, func() (any, error) {
		lookupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		vals, repoErr := s.settingRepo.GetMultiple(lookupCtx, []string{
			SubsiteSettingKeySelfOperatedBalanceFeeRate,
			SubsiteSettingKeySelfOperatedBonusBaseFeeRate,
			SubsiteSettingKeySelfOperatedDefaultMaxAccount,
			SubsiteSettingKeySelfOperatedDefaultMaxGroup,
		})
		if repoErr != nil {
			return cfg, repoErr
		}
		loaded := cfg
		if v, pErr := strconv.ParseFloat(strings.TrimSpace(vals[SubsiteSettingKeySelfOperatedBalanceFeeRate]), 64); pErr == nil && !math.IsNaN(v) && !math.IsInf(v, 0) && v >= 0 && v <= SubsiteMaxSelfOperatedFeeRate {
			loaded.BalanceFeeRate = math.Round(v*10000) / 10000
		}
		if v, pErr := strconv.ParseFloat(strings.TrimSpace(vals[SubsiteSettingKeySelfOperatedBonusBaseFeeRate]), 64); pErr == nil && !math.IsNaN(v) && !math.IsInf(v, 0) && v >= 0 && v <= SubsiteMaxSelfOperatedFeeRate {
			loaded.BonusBaseFeeRate = math.Round(v*10000) / 10000
		}
		if v, pErr := strconv.Atoi(strings.TrimSpace(vals[SubsiteSettingKeySelfOperatedDefaultMaxAccount])); pErr == nil && v >= 0 && v <= SubsiteMaxSelfOperatedAccountsLimit {
			loaded.DefaultMaxAccounts = v
		}
		if v, pErr := strconv.Atoi(strings.TrimSpace(vals[SubsiteSettingKeySelfOperatedDefaultMaxGroup])); pErr == nil && v >= 0 && v <= SubsiteMaxSelfOperatedGroupsLimit {
			loaded.DefaultMaxGroups = v
		}
		if s.pricingCache != nil && s.pricingGen.Load() == gen {
			s.pricingCache.Set(cacheKey, loaded, subsitePricingCacheTTL)
		}
		return loaded, nil
	})
	if err != nil {
		return cfg
	}
	if parsed, ok := val.(SubsiteSelfOperatedGlobalConfig); ok {
		return parsed
	}
	return cfg
}

func (s *SubsiteService) ResolveRefundGlobalConfig(ctx context.Context) SubsiteRefundGlobalConfig {
	cfg := SubsiteRefundGlobalConfig{
		RefundFeeRate:     SubsiteDefaultRefundFeeRate,
		RefundReviewHours: SubsiteDefaultRefundReviewHours,
	}
	if s == nil || s.settingRepo == nil {
		return cfg
	}
	vals, err := s.settingRepo.GetMultiple(ctx, []string{
		SubsiteSettingKeyRefundFeeRate,
		SubsiteSettingKeyRefundReviewHours,
	})
	if err != nil {
		return cfg
	}
	if v, err := strconv.ParseFloat(strings.TrimSpace(vals[SubsiteSettingKeyRefundFeeRate]), 64); err == nil && !math.IsNaN(v) && !math.IsInf(v, 0) && v >= 0 && v <= SubsiteMaxRefundFeeRate {
		cfg.RefundFeeRate = math.Round(v*10000) / 10000
	}
	if v, err := strconv.Atoi(strings.TrimSpace(vals[SubsiteSettingKeyRefundReviewHours])); err == nil && v >= SubsiteMinRefundReviewHours && v <= SubsiteMaxRefundReviewHours {
		cfg.RefundReviewHours = v
	}
	return cfg
}

func (s *SubsiteService) GetAdminConfig(ctx context.Context) (*AdminSubsiteConfigResult, error) {
	if s == nil || s.repo == nil {
		return nil, ErrSubsiteNotFound
	}
	effective, dbVal, envVal := s.ResolveCnameTarget(ctx)
	awaiting, err := s.repo.CountAwaitingDomains(ctx)
	if err != nil {
		return nil, err
	}
	edgeReady := s.cfg != nil && strings.TrimSpace(s.cfg.Subsite.EdgeSecret) != ""
	return &AdminSubsiteConfigResult{
		CnameTarget:         effective,
		DbCnameTarget:       dbVal,
		EnvCnameTarget:      envVal,
		EdgeSecretReady:     edgeReady,
		AwaitingDomainCount: awaiting,
		SelfApply:           s.ResolveSelfApplyConfig(ctx),
		SelfOperated:        s.ResolveSelfOperatedGlobalConfig(ctx),
		Refund:              s.ResolveRefundGlobalConfig(ctx),
	}, nil
}

func (s *SubsiteService) UpdateAdminConfig(ctx context.Context, input SubsiteAdminConfigUpdateInput) (*AdminSubsiteConfigResult, error) {
	if s == nil || s.settingRepo == nil {
		return nil, ErrSubsiteInvalidInput
	}
	updates := make(map[string]string)
	if input.CnameTarget != nil {
		raw := strings.TrimSpace(*input.CnameTarget)
		if raw == "" {
			updates[SubsiteSettingKeyCnameTarget] = ""
		} else {
			norm, err := NormalizeSubsiteDomain(raw)
			if err != nil {
				return nil, ErrSubsiteDomainInvalid
			}
			updates[SubsiteSettingKeyCnameTarget] = norm
		}
	}
	if input.SelfApply != nil {
		sa := *input.SelfApply
		if sa.MinTotalRecharged < 0 || sa.MinTotalRecharged > SubsiteMaxMonetaryAmount ||
			sa.BalanceFee < 0 || sa.BalanceFee > SubsiteMaxMonetaryAmount {
			return nil, ErrSubsiteInvalidInput
		}
		updates[SubsiteSettingKeySelfApplyEnabled] = strconv.FormatBool(sa.Enabled)
		updates[SubsiteSettingKeySelfApplyAutoApprove] = strconv.FormatBool(sa.AutoApprove)
		updates[SubsiteSettingKeySelfApplyMinRecharge] = strconv.FormatFloat(sa.MinTotalRecharged, 'f', -1, 64)
		updates[SubsiteSettingKeySelfApplyBalanceFee] = strconv.FormatFloat(sa.BalanceFee, 'f', -1, 64)
	}
	if input.SelfOperated != nil {
		so := *input.SelfOperated
		if math.IsNaN(so.BalanceFeeRate) || math.IsInf(so.BalanceFeeRate, 0) || so.BalanceFeeRate < 0 || so.BalanceFeeRate > SubsiteMaxSelfOperatedFeeRate ||
			math.IsNaN(so.BonusBaseFeeRate) || math.IsInf(so.BonusBaseFeeRate, 0) || so.BonusBaseFeeRate < 0 || so.BonusBaseFeeRate > SubsiteMaxSelfOperatedFeeRate ||
			so.DefaultMaxAccounts < 0 || so.DefaultMaxAccounts > SubsiteMaxSelfOperatedAccountsLimit ||
			so.DefaultMaxGroups < 0 || so.DefaultMaxGroups > SubsiteMaxSelfOperatedGroupsLimit {
			return nil, ErrSubsiteInvalidInput
		}
		updates[SubsiteSettingKeySelfOperatedBalanceFeeRate] = strconv.FormatFloat(math.Round(so.BalanceFeeRate*10000)/10000, 'f', -1, 64)
		updates[SubsiteSettingKeySelfOperatedBonusBaseFeeRate] = strconv.FormatFloat(math.Round(so.BonusBaseFeeRate*10000)/10000, 'f', -1, 64)
		updates[SubsiteSettingKeySelfOperatedDefaultMaxAccount] = strconv.Itoa(so.DefaultMaxAccounts)
		updates[SubsiteSettingKeySelfOperatedDefaultMaxGroup] = strconv.Itoa(so.DefaultMaxGroups)
	}
	if input.Refund != nil {
		rf := *input.Refund
		if math.IsNaN(rf.RefundFeeRate) || math.IsInf(rf.RefundFeeRate, 0) || rf.RefundFeeRate < 0 || rf.RefundFeeRate > SubsiteMaxRefundFeeRate {
			return nil, ErrSubsiteInvalidInput
		}
		if rf.RefundReviewHours < SubsiteMinRefundReviewHours || rf.RefundReviewHours > SubsiteMaxRefundReviewHours {
			return nil, ErrSubsiteInvalidInput
		}
		updates[SubsiteSettingKeyRefundFeeRate] = strconv.FormatFloat(math.Round(rf.RefundFeeRate*10000)/10000, 'f', -1, 64)
		updates[SubsiteSettingKeyRefundReviewHours] = strconv.Itoa(rf.RefundReviewHours)
	}
	if len(updates) > 0 {
		if err := s.settingRepo.SetMultiple(ctx, updates); err != nil {
			return nil, err
		}
		if s.settingService != nil {
			s.settingService.NotifySettingsUpdated()
		}
		s.invalidateClusterCaches(ctx)
	}
	return s.GetAdminConfig(ctx)
}

// --- TLS-Ask Gate ---

func (s *SubsiteService) CheckTLSAsk(ctx context.Context, rawDomain string) error {
	if s == nil || s.repo == nil {
		return ErrSubsiteTLSAskDenied
	}
	domain, err := NormalizeSubsiteDomain(rawDomain)
	if err != nil || s.isReservedDomain(ctx, domain) {
		return ErrSubsiteTLSAskDenied
	}

	dom, err := s.repo.GetDomainByName(ctx, domain)
	if err != nil || dom == nil {
		return ErrSubsiteTLSAskDenied
	}
	if dom.Status != SubsiteDomainStatusDNSVerified && dom.Status != SubsiteDomainStatusActive {
		return ErrSubsiteTLSAskDenied
	}
	sub, err := s.repo.GetSubsiteByID(ctx, dom.SubsiteID)
	if err != nil || sub == nil || sub.Status != SubsiteStatusActive {
		return ErrSubsiteTLSAskDenied
	}
	if dom.DNSVerifiedAt == nil {
		return ErrSubsiteTLSAskDenied
	}
	cnameTarget, _, _ := s.ResolveCnameTarget(ctx)
	// TLS ask 只服务已验证（DNSVerifiedAt 非空）的域名，沿用旧的“CNAME 或 TXT”语义，
	// 保证 OL.1.7 之前上线、未配置 TXT 的分站域名证书续签不受影响。
	_, verified, dnsErr := VerifySubsiteDomainDNS(ctx, s.dnsResolver, domain, dom.VerifyToken, cnameTarget)
	if dnsErr != nil || !verified {
		return ErrSubsiteTLSAskDenied
	}

	perDomain, globalMin := s.tlsRateLimits()
	if s.tlsRateLimiter != nil {
		allowed, rlErr := s.tlsRateLimiter.AllowTLSAsk(ctx, domain, perDomain, globalMin)
		if rlErr != nil || !allowed {
			return ErrSubsiteTLSAskDenied
		}
		return nil
	}
	if !s.allowLocalTLSAsk(domain, perDomain, globalMin) {
		return ErrSubsiteTLSAskDenied
	}
	return nil
}

func (s *SubsiteService) tlsRateLimits() (int, int) {
	perDomain := subsiteDefaultRatePerDay
	globalMin := subsiteDefaultGlobalPerMin
	if s != nil && s.cfg != nil {
		if s.cfg.Subsite.TLSCertRatePerDomainPerDay > 0 {
			perDomain = s.cfg.Subsite.TLSCertRatePerDomainPerDay
		}
		if s.cfg.Subsite.TLSCertGlobalPerMinute > 0 {
			globalMin = s.cfg.Subsite.TLSCertGlobalPerMinute
		}
	}
	return perDomain, globalMin
}

func (s *SubsiteService) allowLocalTLSAsk(domain string, perDomainPerDay, globalPerMin int) bool {
	now := time.Now()
	dayCutoff := now.Add(-24 * time.Hour)
	minCutoff := now.Add(-time.Minute)

	s.localRateMu.Lock()
	defer s.localRateMu.Unlock()

	keptGlobal := s.localGlobalHits[:0]
	for _, ts := range s.localGlobalHits {
		if ts.After(minCutoff) {
			keptGlobal = append(keptGlobal, ts)
		}
	}
	s.localGlobalHits = keptGlobal
	if len(s.localGlobalHits) >= globalPerMin {
		return false
	}

	domHits := s.localDomainHits[domain]
	keptDom := domHits[:0]
	for _, ts := range domHits {
		if ts.After(dayCutoff) {
			keptDom = append(keptDom, ts)
		}
	}
	if len(keptDom) >= perDomainPerDay {
		s.localDomainHits[domain] = keptDom
		return false
	}

	s.localGlobalHits = append(s.localGlobalHits, now)
	s.localDomainHits[domain] = append(keptDom, now)
	return true
}

func (s *SubsiteService) isReservedDomain(ctx context.Context, normalizedDomain string) bool {
	checkHost := func(candidate string) bool {
		candidate = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(candidate), "."))
		if candidate == "" {
			return false
		}
		if strings.HasPrefix(candidate, "*.") {
			suffix := strings.TrimPrefix(candidate, "*.")
			return normalizedDomain == suffix || strings.HasSuffix(normalizedDomain, "."+suffix)
		}
		return normalizedDomain == candidate || strings.HasSuffix(normalizedDomain, "."+candidate)
	}
	if s.cfg != nil {
		for _, r := range s.cfg.Subsite.ReservedDomains {
			if checkHost(r) {
				return true
			}
		}
		if h := extractHostFromURLString(s.cfg.Server.FrontendURL); h != "" && checkHost(h) {
			return true
		}
	}
	if cnameTarget, _, _ := s.ResolveCnameTarget(ctx); cnameTarget != "" {
		if checkHost(cnameTarget) {
			return true
		}
		// 平台自身主域（cname.platform.example -> platform.example）及其全部子域一律保留，
		// 避免直连同一出口 IP 的主站子域被 A 记录校验误认领。
		if labels := strings.Split(strings.ToLower(strings.TrimSuffix(cnameTarget, ".")), "."); len(labels) >= 3 {
			if checkHost(strings.Join(labels[1:], ".")) {
				return true
			}
		}
	}
	if s.settingRepo != nil {
		if raw, err := s.settingRepo.GetValue(ctx, SettingKeyAPIBaseURL); err == nil {
			if h := extractHostFromURLString(raw); h != "" && checkHost(h) {
				return true
			}
		}
	}
	if s.settingService != nil {
		if h := extractHostFromURLString(s.settingService.GetMainFrontendURL(ctx)); h != "" && checkHost(h) {
			return true
		}
	}
	return false
}

func extractHostFromURLString(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" {
		return ""
	}
	return strings.ToLower(strings.TrimSuffix(strings.TrimSpace(u.Hostname()), "."))
}

// --- Admin Management ---

func (s *SubsiteService) ListSubsites(ctx context.Context, filter SubsiteListFilter) ([]Subsite, *pagination.PaginationResult, error) {
	return s.repo.ListSubsites(ctx, filter)
}

func (s *SubsiteService) CreateSubsite(ctx context.Context, input SubsiteCreateInput, ip string) (*Subsite, error) {
	if s == nil || s.repo == nil {
		return nil, ErrSubsiteInvalidInput
	}
	if input.OwnerUserID <= 0 {
		rawOwner := strings.TrimSpace(input.OwnerEmail)
		if rawOwner == "" {
			return nil, ErrSubsiteInvalidInput
		}
		if !strings.Contains(rawOwner, "@") {
			if uid, err := strconv.ParseInt(rawOwner, 10, 64); err == nil && uid > 0 {
				input.OwnerUserID = uid
			}
		}
		if input.OwnerUserID <= 0 {
			resolver, ok := s.repo.(subsiteUserEmailResolver)
			if !ok {
				return nil, ErrSubsiteInvalidInput
			}
			uid, err := resolver.ResolveUserIDByEmail(ctx, rawOwner)
			if err != nil {
				return nil, err
			}
			input.OwnerUserID = uid
		}
	}
	if input.OwnerUserID <= 0 {
		return nil, ErrSubsiteInvalidInput
	}
	siteName := SanitizeSubsitePlainText(input.SiteName, 120)
	if siteName == "" {
		return nil, ErrSubsiteInvalidInput
	}
	rebateMode := input.RebateMode
	if rebateMode != SubsiteRebateModeSpreadOnly && rebateMode != SubsiteRebateModeHybrid {
		rebateMode = SubsiteDefaultRebateMode
	}
	maxMarkup := input.MaxMarkupRatio
	if maxMarkup < 1 || maxMarkup > 20 {
		maxMarkup = SubsiteDefaultMaxMarkupRatio
	}
	freezeDays := input.CommissionFreezeDays
	if freezeDays < 0 || freezeDays > 365 {
		freezeDays = SubsiteDefaultCommissionFreezeDay
	}
	dailyLimit := input.DailyTransferLimit
	if dailyLimit <= 0 {
		dailyLimit = SubsiteDefaultDailyTransferLimit
	}
	discountRate := SubsiteDefaultDiscountRate
	if input.DiscountRate != 0 {
		if err := ValidateSubsiteDiscountRate(input.DiscountRate); err != nil {
			return nil, err
		}
		discountRate = NormalizeSubsiteDiscountRate(input.DiscountRate)
	}

	now := time.Now().UTC()
	status := SubsiteStatusActive
	var approvedAt *time.Time
	var approvedBy *int64
	if input.AdminID > 0 {
		approvedAt = &now
		approvedBy = &input.AdminID
	}

	globalSO := s.ResolveSelfOperatedGlobalConfig(ctx)
	selfOperatedEnabled := true
	if input.SelfOperatedEnabled != nil {
		selfOperatedEnabled = *input.SelfOperatedEnabled
	}
	maxAccounts := globalSO.DefaultMaxAccounts
	if input.SelfOperatedMaxAccounts != nil {
		if *input.SelfOperatedMaxAccounts < 0 || *input.SelfOperatedMaxAccounts > SubsiteMaxSelfOperatedAccountsLimit {
			return nil, ErrSubsiteInvalidInput
		}
		maxAccounts = *input.SelfOperatedMaxAccounts
	}
	maxGroups := globalSO.DefaultMaxGroups
	if input.SelfOperatedMaxGroups != nil {
		if *input.SelfOperatedMaxGroups < 0 || *input.SelfOperatedMaxGroups > SubsiteMaxSelfOperatedGroupsLimit {
			return nil, ErrSubsiteInvalidInput
		}
		maxGroups = *input.SelfOperatedMaxGroups
	}
	var balanceFeeRate, bonusBaseFeeRate *float64
	if input.SelfOperatedBalanceFeeRate != nil {
		v := *input.SelfOperatedBalanceFeeRate
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > SubsiteMaxSelfOperatedFeeRate {
			return nil, ErrSubsiteInvalidInput
		}
		r := math.Round(v*10000) / 10000
		balanceFeeRate = &r
	}
	if input.SelfOperatedBonusBaseFeeRate != nil {
		v := *input.SelfOperatedBonusBaseFeeRate
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > SubsiteMaxSelfOperatedFeeRate {
			return nil, ErrSubsiteInvalidInput
		}
		r := math.Round(v*10000) / 10000
		bonusBaseFeeRate = &r
	}

	inviteEnabled := rebateMode == SubsiteRebateModeHybrid
	sub := &Subsite{
		OwnerUserID:                  input.OwnerUserID,
		Status:                       status,
		SiteName:                     siteName,
		ShowMainAnnouncements:        false,
		AutoApproveDomains:           true,
		RebateMode:                   rebateMode,
		InviteRebateEnabled:          &inviteEnabled,
		MaxMarkupRatio:               maxMarkup,
		CommissionFreezeDays:         freezeDays,
		DailyTransferLimit:           dailyLimit,
		DiscountRate:                 discountRate,
		AllowStudio:                  input.AllowStudio,
		StudioEnabled:                input.AllowStudio && input.StudioEnabled,
		AllowGame:                    input.AllowGame,
		GameEnabled:                  input.AllowGame && input.GameEnabled,
		SelfOperatedEnabled:          selfOperatedEnabled,
		SelfOperatedBalanceFeeRate:   balanceFeeRate,
		SelfOperatedBonusBaseFeeRate: bonusBaseFeeRate,
		SelfOperatedMaxAccounts:      maxAccounts,
		SelfOperatedMaxGroups:        maxGroups,
		AdminNote:                    SanitizeSubsitePlainText(input.AdminNote, 1000),
		ApprovedAt:                   approvedAt,
		ApprovedBy:                   approvedBy,
		CreatedAt:                    now,
		UpdatedAt:                    now,
	}
	if err := s.repo.CreateSubsiteWithWallet(ctx, sub); err != nil {
		return nil, err
	}

	if domRaw := strings.TrimSpace(input.InitialDomain); domRaw != "" {
		normDom, err := NormalizeSubsiteDomain(domRaw)
		if err != nil {
			return nil, err
		}
		if s.isReservedDomain(ctx, normDom) {
			return nil, ErrSubsiteDomainReserved
		}
		token, err := generateSubsiteVerifyToken()
		if err != nil {
			return nil, err
		}
		dom := &SubsiteDomain{
			SubsiteID:   sub.ID,
			Domain:      normDom,
			VerifyToken: token,
			CertStatus:  SubsiteCertStatusPendingDNS,
			IsPrimary:   true,
			Status:      SubsiteDomainStatusPendingDNS,
			CreatedAt:   now,
			UpdatedAt:   now,
		}
		if err := s.repo.CreateDomain(ctx, dom); err != nil {
			return nil, err
		}
		sub.Domains = []SubsiteDomain{*dom}
	}

	s.recordAudit(ctx, sub.ID, input.AdminID, "admin.subsite.create", "subsite", fmt.Sprintf("%d", sub.ID), map[string]any{
		"owner_user_id": input.OwnerUserID,
		"site_name":     sub.SiteName,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) ApproveSubsite(ctx context.Context, subsiteID, adminID int64, ip string) (*Subsite, error) {
	sub, err := s.repo.UpdateSubsiteStatus(ctx, subsiteID, SubsiteStatusActive, &adminID, "")
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, sub.ID, adminID, "admin.subsite.approve", "subsite", fmt.Sprintf("%d", sub.ID), nil, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) SuspendSubsite(ctx context.Context, subsiteID, adminID int64, reason, ip string) (*Subsite, error) {
	note := SanitizeSubsitePlainText(reason, 500)
	if note == "" {
		return nil, ErrSubsiteInvalidInput
	}
	sub, err := s.repo.UpdateSubsiteStatus(ctx, subsiteID, SubsiteStatusSuspended, &adminID, note)
	if err != nil {
		return nil, err
	}
	var escalatedRefunds int64
	if refEsc, ok := s.repo.(subsiteInactiveRefundEscalator); ok {
		if n, escErr := refEsc.EscalatePendingRefundsOnSubsiteInactive(ctx, sub.ID, adminID, "分站暂停，待初审退款自动升级主站超管仲裁："+note); escErr != nil {
			logger.LegacyPrintf("service.subsite", "SuspendSubsite refund escalation warning: subsite=%d err=%v", sub.ID, escErr)
		} else {
			escalatedRefunds = n
		}
	}
	s.recordAudit(ctx, sub.ID, adminID, "admin.subsite.suspend", "subsite", fmt.Sprintf("%d", sub.ID), map[string]any{
		"reason":            note,
		"escalated_refunds": escalatedRefunds,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) ResumeSubsite(ctx context.Context, subsiteID, adminID int64, note, ip string) (*Subsite, error) {
	clean := SanitizeSubsitePlainText(note, 500)
	sub, err := s.repo.UpdateSubsiteStatus(ctx, subsiteID, SubsiteStatusActive, &adminID, clean)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, sub.ID, adminID, "admin.subsite.resume", "subsite", fmt.Sprintf("%d", sub.ID), map[string]any{"note": clean}, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) CloseSubsite(ctx context.Context, subsiteID, adminID int64, reason, ip string) (*Subsite, error) {
	note := SanitizeSubsitePlainText(reason, 500)
	if note == "" {
		return nil, ErrSubsiteInvalidInput
	}
	sub, err := s.repo.UpdateSubsiteStatus(ctx, subsiteID, SubsiteStatusClosed, &adminID, note)
	if err != nil {
		return nil, err
	}
	var escalatedTickets int64
	if escRepo, ok := s.repo.(subsiteCloseTicketEscalator); ok {
		if n, escErr := escRepo.EscalateOpenTicketsOnSubsiteClose(ctx, sub.ID, adminID, note); escErr != nil {
			logger.LegacyPrintf("service.subsite", "CloseSubsite ticket escalation warning: subsite=%d err=%v", sub.ID, escErr)
		} else {
			escalatedTickets = n
		}
	}
	var escalatedRefunds int64
	if refEsc, ok := s.repo.(subsiteInactiveRefundEscalator); ok {
		if n, escErr := refEsc.EscalatePendingRefundsOnSubsiteInactive(ctx, sub.ID, adminID, "分站关闭，待初审退款自动升级主站超管仲裁："+note); escErr != nil {
			logger.LegacyPrintf("service.subsite", "CloseSubsite refund escalation warning: subsite=%d err=%v", sub.ID, escErr)
		} else {
			escalatedRefunds = n
		}
	}
	s.recordAudit(ctx, sub.ID, adminID, "admin.subsite.close", "subsite", fmt.Sprintf("%d", sub.ID), map[string]any{
		"reason":            note,
		"escalated_tickets": escalatedTickets,
		"escalated_refunds": escalatedRefunds,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) AdminUpdateSubsitePolicy(ctx context.Context, subsiteID, adminID int64, input SubsitePolicyUpdateInput, ip string) (*Subsite, error) {
	if input.SiteName != nil {
		n := SanitizeSubsitePlainText(*input.SiteName, 120)
		if n == "" {
			return nil, ErrSubsiteInvalidInput
		}
		input.SiteName = &n
	}
	if input.MaxMarkupRatio != nil && (*input.MaxMarkupRatio < 1 || *input.MaxMarkupRatio > 20) {
		return nil, ErrSubsiteInvalidInput
	}
	if input.CommissionFreezeDays != nil && (*input.CommissionFreezeDays < 0 || *input.CommissionFreezeDays > 365) {
		return nil, ErrSubsiteInvalidInput
	}
	if input.DailyTransferLimit != nil && *input.DailyTransferLimit < 0 {
		return nil, ErrSubsiteInvalidInput
	}
	if input.DiscountRate != nil {
		if err := ValidateSubsiteDiscountRate(*input.DiscountRate); err != nil {
			return nil, err
		}
		norm := NormalizeSubsiteDiscountRate(*input.DiscountRate)
		input.DiscountRate = &norm
	}
	if input.SelfOperatedBalanceFeeRate != nil {
		v := *input.SelfOperatedBalanceFeeRate
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > SubsiteMaxSelfOperatedFeeRate {
			return nil, ErrSubsiteInvalidInput
		}
		r := math.Round(v*10000) / 10000
		input.SelfOperatedBalanceFeeRate = &r
	}
	if input.SelfOperatedBonusBaseFeeRate != nil {
		v := *input.SelfOperatedBonusBaseFeeRate
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > SubsiteMaxSelfOperatedFeeRate {
			return nil, ErrSubsiteInvalidInput
		}
		r := math.Round(v*10000) / 10000
		input.SelfOperatedBonusBaseFeeRate = &r
	}
	if input.SelfOperatedMaxAccounts != nil && (*input.SelfOperatedMaxAccounts < 0 || *input.SelfOperatedMaxAccounts > SubsiteMaxSelfOperatedAccountsLimit) {
		return nil, ErrSubsiteInvalidInput
	}
	if input.SelfOperatedMaxGroups != nil && (*input.SelfOperatedMaxGroups < 0 || *input.SelfOperatedMaxGroups > SubsiteMaxSelfOperatedGroupsLimit) {
		return nil, ErrSubsiteInvalidInput
	}
	sub, err := s.repo.UpdateSubsitePolicy(ctx, subsiteID, input)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, sub.ID, adminID, "admin.subsite.policy_update", "subsite", fmt.Sprintf("%d", sub.ID), map[string]any{
		"discount_rate":                     sub.DiscountRate,
		"max_markup_ratio":                  sub.MaxMarkupRatio,
		"commission_freeze_days":            sub.CommissionFreezeDays,
		"daily_transfer_limit":              sub.DailyTransferLimit,
		"rebate_mode":                       sub.RebateMode,
		"allow_studio":                      sub.AllowStudio,
		"studio_enabled":                    sub.StudioEnabled,
		"allow_game":                        sub.AllowGame,
		"game_enabled":                      sub.GameEnabled,
		"self_operated_enabled":             sub.SelfOperatedEnabled,
		"self_operated_balance_fee_rate":    sub.SelfOperatedBalanceFeeRate,
		"self_operated_bonus_base_fee_rate": sub.SelfOperatedBonusBaseFeeRate,
		"self_operated_max_accounts":        sub.SelfOperatedMaxAccounts,
		"self_operated_max_groups":          sub.SelfOperatedMaxGroups,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return sub, nil
}

func (s *SubsiteService) ListSubsiteDomains(ctx context.Context, subsiteID int64) ([]SubsiteDomain, error) {
	return s.repo.ListDomainsBySubsiteID(ctx, subsiteID)
}

func (s *SubsiteService) AdminActivateDomain(ctx context.Context, subsiteID, domainID, adminID int64, ip string) (*SubsiteDomain, error) {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsiteID {
		return nil, ErrSubsiteDomainNotFound
	}
	if dom.DNSVerifiedAt == nil {
		return nil, ErrSubsiteDomainNotVerified
	}
	updated, err := s.repo.UpdateDomainStatus(ctx, domainID, SubsiteDomainStatusActive)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsiteID, adminID, "admin.domain.activate", "domain", dom.Domain, nil, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

func (s *SubsiteService) AdminDisableDomain(ctx context.Context, subsiteID, domainID, adminID int64, ip string) (*SubsiteDomain, error) {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsiteID {
		return nil, ErrSubsiteDomainNotFound
	}
	updated, err := s.repo.UpdateDomainStatus(ctx, domainID, SubsiteDomainStatusDisabled)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsiteID, adminID, "admin.domain.disable", "domain", dom.Domain, nil, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

func (s *SubsiteService) AdminDeleteDomain(ctx context.Context, subsiteID, domainID, adminID int64, ip string) error {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsiteID {
		return ErrSubsiteDomainNotFound
	}
	if err := s.repo.DeleteDomain(ctx, subsiteID, domainID); err != nil {
		return err
	}
	s.recordAudit(ctx, subsiteID, adminID, "admin.domain.delete", "domain", dom.Domain, nil, ip)
	s.invalidateClusterCaches(ctx)
	return nil
}

// --- Owner Console Operations ---

func (s *SubsiteService) GetOwnerSubsite(ctx context.Context, ownerUserID int64) (*Subsite, error) {
	if s == nil || s.repo == nil || ownerUserID <= 0 {
		return nil, nil
	}
	return s.repo.GetSubsiteByOwnerUserID(ctx, ownerUserID)
}

func (s *SubsiteService) GetOwnerOverview(ctx context.Context, subsite *Subsite) (*SubsiteOwnerOverview, error) {
	if subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	domains, err := s.repo.ListDomainsBySubsiteID(ctx, subsite.ID)
	if err != nil {
		return nil, err
	}
	userCount, err := s.repo.CountSubsiteUsers(ctx, subsite.ID)
	if err != nil {
		return nil, err
	}
	cnameTarget, _, _ := s.ResolveCnameTarget(ctx)
	var activeDomains int64
	for _, d := range domains {
		if d.Status == SubsiteDomainStatusActive {
			activeDomains++
		}
	}
	wallet := subsite.Wallet
	if wallet == nil {
		wallet = &SubsiteWallet{SubsiteID: subsite.ID, UpdatedAt: subsite.UpdatedAt}
	}
	return &SubsiteOwnerOverview{
		Subsite:       subsite,
		Wallet:        wallet,
		Domains:       domains,
		CnameTarget:   cnameTarget,
		UserCount:     userCount,
		ActiveDomains: activeDomains,
	}, nil
}

func (s *SubsiteService) UpdateOwnerBranding(ctx context.Context, subsite *Subsite, actorID int64, input SubsiteBrandUpdateInput, ip string) (*Subsite, error) {
	if subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if input.SiteName != nil {
		n := SanitizeSubsitePlainText(*input.SiteName, 120)
		if n == "" {
			return nil, ErrSubsiteInvalidInput
		}
		input.SiteName = &n
	}
	if input.SiteSubtitle != nil {
		st := SanitizeSubsitePlainText(*input.SiteSubtitle, 200)
		input.SiteSubtitle = &st
	}
	if input.FooterText != nil {
		ft := SanitizeSubsitePlainText(*input.FooterText, 500)
		input.FooterText = &ft
	}
	if input.HomeTheme != nil {
		ht := NormalizeSubsiteHomeTheme(*input.HomeTheme)
		input.HomeTheme = &ht
	}
	if input.HomeCustomURL != nil {
		u, err := SanitizeSubsiteBrandURL(*input.HomeCustomURL, false)
		if err != nil {
			return nil, err
		}
		input.HomeCustomURL = &u
	}
	if input.DefaultThemePalette != nil {
		palette := NormalizeSubsiteDefaultThemePalette(*input.DefaultThemePalette)
		input.DefaultThemePalette = &palette
	}
	if input.DefaultThemeMode != nil {
		mode := NormalizeSubsiteDefaultThemeMode(*input.DefaultThemeMode)
		input.DefaultThemeMode = &mode
	}
	if input.TicketMinBalance != nil {
		v := *input.TicketMinBalance
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > 1000000 {
			return nil, ErrSubsiteInvalidInput
		}
		rounded := math.Round(v*100) / 100
		input.TicketMinBalance = &rounded
	}
	if input.ModelPlazaDescription != nil {
		mp := SanitizeSubsitePlainText(*input.ModelPlazaDescription, SubsiteMaxModelPlazaDescriptionRunes)
		input.ModelPlazaDescription = &mp
	}
	var logoAuditDetail map[string]any
	if input.LogoURL != nil {
		u, err := SanitizeSubsiteLogoURL(*input.LogoURL)
		if err != nil {
			return nil, err
		}
		input.LogoURL = &u
		if strings.HasPrefix(u, "data:image/") {
			logoAuditDetail = map[string]any{"logo_updated": true, "logo_mode": "upload"}
		} else if u == "" {
			logoAuditDetail = map[string]any{"logo_updated": true, "logo_mode": "cleared"}
		} else {
			logoAuditDetail = map[string]any{"logo_updated": true, "logo_mode": "url"}
		}
	}
	if input.ContactURL != nil {
		u, err := SanitizeSubsiteBrandURL(*input.ContactURL, false)
		if err != nil {
			return nil, err
		}
		input.ContactURL = &u
	}
	if input.StudioEnabled != nil && *input.StudioEnabled && !subsite.AllowStudio {
		return nil, ErrSubsiteFeatureNotAuthorized
	}
	if input.GameEnabled != nil && *input.GameEnabled && !subsite.AllowGame {
		return nil, ErrSubsiteFeatureNotAuthorized
	}
	if input.PaymentMode != nil {
		pm := NormalizeSubsitePaymentMode(*input.PaymentMode)
		input.PaymentMode = &pm
	}
	if input.ExternalPurchaseURL != nil {
		u, err := SanitizeSubsiteBrandURL(*input.ExternalPurchaseURL, false)
		if err != nil {
			return nil, err
		}
		input.ExternalPurchaseURL = &u
	}
	if input.LoginMediaURL != nil {
		u, err := SanitizeSubsiteLoginMediaURL(subsite.ID, *input.LoginMediaURL)
		if err != nil {
			return nil, err
		}
		input.LoginMediaURL = &u
		if u == "" {
			emptyType := ""
			input.LoginMediaType = &emptyType
		} else {
			var mt string
			if input.LoginMediaType != nil {
				mt = NormalizeSubsiteLoginMediaType(*input.LoginMediaType)
			}
			if mt == "" {
				mt = inferSubsiteLoginMediaTypeFromURL(u)
			}
			input.LoginMediaType = &mt
		}
	} else if input.LoginMediaType != nil {
		mt := NormalizeSubsiteLoginMediaType(*input.LoginMediaType)
		input.LoginMediaType = &mt
	}

	updated, err := s.repo.UpdateSubsiteBranding(ctx, subsite.ID, input)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.brand.update", "subsite", fmt.Sprintf("%d", subsite.ID), logoAuditDetail, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

// GetSubsiteTicketMinBalance 读取指定分站独立设置的发起工单最低余额门槛（USD，0 = 不限制）
func (s *SubsiteService) GetSubsiteTicketMinBalance(ctx context.Context, subsiteID int64) (float64, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return 0, nil
	}
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil {
		return 0, err
	}
	if sub == nil || sub.TicketMinBalance <= 0 {
		return 0, nil
	}
	return sub.TicketMinBalance, nil
}

func (s *SubsiteService) AddOwnerDomain(ctx context.Context, subsite *Subsite, actorID int64, rawDomain, ip string) (*SubsiteDomain, error) {
	if subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	norm, err := NormalizeSubsiteDomain(rawDomain)
	if err != nil {
		return nil, err
	}
	if s.isReservedDomain(ctx, norm) {
		return nil, ErrSubsiteDomainReserved
	}
	existing, _ := s.repo.ListDomainsBySubsiteID(ctx, subsite.ID)
	token, err := generateSubsiteVerifyToken()
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	dom := &SubsiteDomain{
		SubsiteID:   subsite.ID,
		Domain:      norm,
		VerifyToken: token,
		CertStatus:  SubsiteCertStatusPendingDNS,
		IsPrimary:   len(existing) == 0,
		Status:      SubsiteDomainStatusPendingDNS,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := s.repo.CreateDomain(ctx, dom); err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.domain.add", "domain", dom.Domain, nil, ip)
	return dom, nil
}

func (s *SubsiteService) VerifyOwnerDomainDNS(ctx context.Context, subsite *Subsite, domainID, actorID int64, ip string) (*SubsiteDomain, *SubsiteDomainOwnershipResult, error) {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsite.ID {
		return nil, nil, ErrSubsiteDomainNotFound
	}
	if dom.Status == SubsiteDomainStatusDisabled || dom.Status == SubsiteDomainStatusRevoked {
		return nil, nil, ErrSubsiteDomainDisabledCannotDelete
	}
	cnameTarget, _, _ := s.ResolveCnameTarget(ctx)
	result, dnsErr := VerifySubsiteDomainOwnership(ctx, s.dnsResolver, dom.Domain, dom.VerifyToken, cnameTarget)
	if dnsErr != nil && !result.Verified {
		logger.LegacyPrintf("service.subsite", "[Subsite] domain ownership lookup failed domain=%s err=%v", dom.Domain, dnsErr)
	}
	if !result.Verified {
		return dom, &result, nil
	}
	autoActivate := subsite.Status == SubsiteStatusActive || subsite.AutoApproveDomains
	updated, err := s.repo.MarkDomainVerified(ctx, dom.ID, autoActivate)
	if err != nil {
		return nil, nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.domain.verify_dns", "domain", dom.Domain, map[string]any{
		"method":         result.Method,
		"txt_verified":   result.TXTVerified,
		"routing_method": result.RoutingMethod,
		"auto_activate":  autoActivate,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return updated, &result, nil
}

func (s *SubsiteService) CheckOwnerDomainCNAME(ctx context.Context, subsite *Subsite, domainID int64) (*SubsiteDomainCNAMECheckResult, error) {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsite.ID {
		return nil, ErrSubsiteDomainNotFound
	}
	cnameTarget, _, _ := s.ResolveCnameTarget(ctx)
	res := &SubsiteDomainCNAMECheckResult{
		Domain:      dom.Domain,
		CnameTarget: cnameTarget,
	}
	if cnameTarget == "" {
		res.Detail = "cname target not configured"
		return res, nil
	}
	method, resolved, matched := matchSubsiteDomainRoutingTarget(ctx, s.dnsResolver, dom.Domain, cnameTarget)
	res.Matched = matched
	res.MatchMethod = method
	res.ResolvedTarget = resolved
	return res, nil
}

func (s *SubsiteService) CheckOwnerDomainHTTPS(ctx context.Context, subsite *Subsite, domainID int64) (*SubsiteDomainHTTPSCheckResult, error) {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsite.ID {
		return nil, ErrSubsiteDomainNotFound
	}
	res := &SubsiteDomainHTTPSCheckResult{Domain: dom.Domain}
	if _, err := urlvalidator.ValidateHTTPSURL("https://"+dom.Domain, urlvalidator.ValidationOptions{AllowPrivate: false}); err != nil {
		res.ErrorCode = "disallowed_address"
		res.Detail = err.Error()
		return res, nil
	}
	client, closeProbe := s.acquireHTTPSProbeClient()
	defer closeProbe()
	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, "https://"+dom.Domain+"/api/v1/settings/public", nil)
	if err != nil {
		res.ErrorCode = "invalid_request"
		res.Detail = err.Error()
		return res, nil
	}
	resp, err := client.Do(req)
	if err != nil {
		var netErr net.Error
		var certErr *tls.CertificateVerificationError
		var authErr x509.UnknownAuthorityError
		if errors.As(err, &netErr) && netErr.Timeout() {
			res.ErrorCode = "timeout"
		} else if errors.As(err, &certErr) || errors.As(err, &authErr) {
			res.ErrorCode = "tls_cert_not_ready"
		} else {
			res.ErrorCode = "dns_not_resolved"
		}
		res.Detail = err.Error()
		return res, nil
	}
	defer func() { _, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096)); _ = resp.Body.Close() }()
	res.StatusCode = resp.StatusCode
	if resp.StatusCode >= 200 && resp.StatusCode < 400 {
		res.Reachable = true
		return res, nil
	}
	res.ErrorCode = "http_status_error"
	res.Detail = fmt.Sprintf("HTTP %d", resp.StatusCode)
	return res, nil
}

func (s *SubsiteService) acquireHTTPSProbeClient() (*http.Client, func()) {
	if s.httpsProbeClient != nil {
		return s.httpsProbeClient, func() {}
	}
	dialer := &net.Dialer{Timeout: 4 * time.Second}
	transport := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil || len(ips) == 0 {
				return nil, fmt.Errorf("dns lookup failed")
			}
			var selectedIP net.IP
			for _, ip := range ips {
				if !isPublicUnicastIP(ip.IP) {
					return nil, fmt.Errorf("non-public IP blocked")
				}
				if selectedIP == nil && ip.IP != nil {
					selectedIP = ip.IP
				}
			}
			if selectedIP == nil {
				return nil, fmt.Errorf("no valid public IP")
			}
			// Dial the validated IP directly to prevent DNS rebinding TOCTOU while keeping req Host/SNI intact.
			return dialer.DialContext(ctx, network, net.JoinHostPort(selectedIP.String(), port))
		},
	}
	client := &http.Client{
		Timeout: 8 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: transport,
	}
	return client, transport.CloseIdleConnections
}

func (s *SubsiteService) SetPrimaryOwnerDomain(ctx context.Context, subsite *Subsite, domainID, actorID int64, ip string) (*SubsiteDomain, error) {
	dom, err := s.repo.SetPrimaryDomain(ctx, subsite.ID, domainID)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.domain.set_primary", "domain", dom.Domain, nil, ip)
	s.invalidateClusterCaches(ctx)
	return dom, nil
}

func (s *SubsiteService) DeleteOwnerDomain(ctx context.Context, subsite *Subsite, domainID, actorID int64, ip string) error {
	dom, err := s.repo.GetDomainByID(ctx, domainID)
	if err != nil || dom.SubsiteID != subsite.ID {
		return ErrSubsiteDomainNotFound
	}
	if dom.Status == SubsiteDomainStatusDisabled || dom.Status == SubsiteDomainStatusRevoked {
		return ErrSubsiteDomainDisabledCannotDelete
	}
	if err := s.repo.DeleteDomain(ctx, subsite.ID, domainID); err != nil {
		return err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.domain.delete", "domain", dom.Domain, nil, ip)
	s.invalidateClusterCaches(ctx)
	return nil
}

// --- Self-Service Applications ---

func (s *SubsiteService) GetMySubsiteApplicationStatus(ctx context.Context, userID int64) (*SubsiteApplicationStatusView, error) {
	cfg := s.ResolveSelfApplyConfig(ctx)
	if !s.IsSubsiteEnabled(ctx) {
		cfg.Enabled = false
	}
	totalRecharged, balance, userSubsiteID, err := s.repo.GetUserApplicationStats(ctx, userID)
	if err != nil {
		return nil, err
	}
	owned, err := s.repo.GetSubsiteByOwnerUserID(ctx, userID)
	if err != nil && !errors.Is(err, ErrSubsiteNotFound) {
		return nil, err
	}
	latest, err := s.repo.GetLatestApplicationByUserID(ctx, userID)
	if err != nil && !errors.Is(err, ErrSubsiteApplicationNotFound) {
		return nil, err
	}
	hasTeamConflict, err := s.repo.HasTeamConflict(ctx, userID)
	if err != nil {
		return nil, err
	}

	view := &SubsiteApplicationStatusView{
		Config:             cfg,
		OwnedSubsite:       owned,
		LatestApplication:  latest,
		UserTotalRecharged: totalRecharged,
		UserBalance:        balance,
	}

	meetsRecharge := totalRecharged >= cfg.MinTotalRecharged
	view.MeetsCumulativeRecharge = meetsRecharge
	if meetsRecharge {
		view.QualificationMethod = SubsiteQualificationCumulativeRecharge
		view.RequiredBalanceFee = 0
	} else {
		view.QualificationMethod = SubsiteQualificationBalanceFee
		view.RequiredBalanceFee = cfg.BalanceFee
	}

	switch {
	case owned != nil:
		view.IneligibleReason = "already_owner"
	case userSubsiteID != nil && *userSubsiteID > 0:
		view.IneligibleReason = "subsite_user"
	case hasTeamConflict:
		view.IneligibleReason = "team_conflict"
	case !cfg.Enabled:
		view.IneligibleReason = "disabled"
	case latest != nil && latest.Status == SubsiteApplicationStatusPending:
		view.IneligibleReason = "pending_application"
	case !meetsRecharge && balance < cfg.BalanceFee:
		view.IneligibleReason = "insufficient_balance"
	default:
		view.CanApply = true
	}
	return view, nil
}

func (s *SubsiteService) SubmitSubsiteApplication(ctx context.Context, userID int64, siteName, applyReason string, maxFeeAmount *float64) (*SubsiteApplicationStatusView, error) {
	if !s.IsSubsiteEnabled(ctx) {
		return nil, ErrSubsiteSelfApplyDisabled
	}
	cfg := s.ResolveSelfApplyConfig(ctx)
	if !cfg.Enabled {
		return nil, ErrSubsiteSelfApplyDisabled
	}
	cleanName := SanitizeSubsitePlainText(siteName, 120)
	cleanReason := SanitizeSubsitePlainText(applyReason, 2000)
	if cleanName == "" || cleanReason == "" {
		return nil, ErrSubsiteInvalidInput
	}
	totalRecharged, balance, userSubsiteID, err := s.repo.GetUserApplicationStats(ctx, userID)
	if err != nil {
		return nil, err
	}
	if userSubsiteID != nil && *userSubsiteID > 0 {
		return nil, ErrSubsiteDownstreamUserForbidden
	}
	if owned, err := s.repo.GetSubsiteByOwnerUserID(ctx, userID); err == nil && owned != nil {
		return nil, ErrSubsiteAlreadyExists
	}
	if hasTeamConflict, err := s.repo.HasTeamConflict(ctx, userID); err != nil {
		return nil, err
	} else if hasTeamConflict {
		return nil, ErrSubsiteTeamConflict
	}

	qualType := SubsiteQualificationBalanceFee
	fee := cfg.BalanceFee
	threshold := cfg.MinTotalRecharged
	deductBalance := true
	if totalRecharged >= cfg.MinTotalRecharged {
		qualType = SubsiteQualificationCumulativeRecharge
		fee = 0
		deductBalance = false
	}
	if maxFeeAmount != nil && fee > *maxFeeAmount+1e-9 {
		return nil, ErrSubsiteApplyTermsChanged
	}
	if deductBalance && balance < fee {
		return nil, ErrSubsiteInsufficientBalance
	}

	now := time.Now().UTC()
	var feePaidAt *time.Time
	var feeRefID string
	if deductBalance && fee > 0 {
		feePaidAt = &now
		feeRefID = resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("subsite_apply_fee:%d", userID))
	} else {
		deductBalance = false
	}

	app := &SubsiteApplication{
		UserID:                 userID,
		SiteName:               cleanName,
		ApplyReason:            cleanReason,
		Status:                 SubsiteApplicationStatusPending,
		QualificationType:      qualType,
		ThresholdSnapshot:      threshold,
		TotalRechargedSnapshot: totalRecharged,
		FeeAmount:              fee,
		FeePaidAt:              feePaidAt,
		FeeRefID:               feeRefID,
		CreatedAt:              now,
		UpdatedAt:              now,
	}
	if err := s.repo.SubmitApplicationAtomic(ctx, app, deductBalance); err != nil {
		return nil, err
	}
	if deductBalance && fee > 0 {
		s.invalidateUserBalanceAndAuthCache(ctx, userID)
	}

	if cfg.AutoApprove {
		if _, _, err := s.repo.ApproveApplicationAtomic(ctx, app.ID, userID, "auto-approved", true); err == nil {
			s.invalidateClusterCaches(ctx)
		}
	}
	return s.GetMySubsiteApplicationStatus(ctx, userID)
}

func (s *SubsiteService) ListApplications(ctx context.Context, filter SubsiteApplicationFilter) ([]SubsiteApplication, *pagination.PaginationResult, error) {
	return s.repo.ListApplications(ctx, filter)
}

func (s *SubsiteService) ApproveApplication(ctx context.Context, appID, adminID int64, note, ip string) (*SubsiteApplication, *Subsite, error) {
	app, sub, err := s.repo.ApproveApplicationAtomic(ctx, appID, adminID, SanitizeSubsitePlainText(note, 500), true)
	if err != nil {
		return nil, nil, err
	}
	if sub != nil {
		s.recordAudit(ctx, sub.ID, adminID, "admin.application.approve", "application", fmt.Sprintf("%d", appID), nil, ip)
	}
	s.invalidateClusterCaches(ctx)
	return app, sub, nil
}

func (s *SubsiteService) RejectApplication(ctx context.Context, appID, adminID int64, note, ip string) (*SubsiteApplication, error) {
	clean := SanitizeSubsitePlainText(note, 500)
	if clean == "" {
		return nil, ErrSubsiteInvalidInput
	}
	app, err := s.repo.RejectApplicationAtomic(ctx, appID, adminID, clean)
	if err != nil {
		return nil, err
	}
	if app != nil && app.UserID > 0 && app.FeeAmount > 0 {
		s.invalidateUserBalanceAndAuthCache(ctx, app.UserID)
	}
	return app, nil
}

func (s *SubsiteService) ListAuditLogs(ctx context.Context, filter SubsiteAuditFilter) ([]SubsiteAuditLog, *pagination.PaginationResult, error) {
	return s.repo.ListAuditLogs(ctx, filter)
}

func (s *SubsiteService) recordAudit(ctx context.Context, subsiteID, actorID int64, action, targetType, targetID string, detail map[string]any, ip string) {
	if s == nil || s.repo == nil || subsiteID <= 0 || actorID <= 0 {
		return
	}
	detailJSON := json.RawMessage("{}")
	if len(detail) > 0 {
		if b, err := json.Marshal(detail); err == nil {
			detailJSON = b
		}
	}
	_ = s.repo.CreateAuditLog(ctx, &SubsiteAuditLog{
		SubsiteID:   subsiteID,
		ActorUserID: actorID,
		Action:      action,
		TargetType:  targetType,
		TargetID:    targetID,
		DetailJSON:  detailJSON,
		IP:          strings.TrimSpace(ip),
		CreatedAt:   time.Now().UTC(),
	})
}

func generateSubsiteVerifyToken() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", infraerrors.InternalServer("TOKEN_GEN_FAILED", "failed to generate verify token")
	}
	return hex.EncodeToString(buf), nil
}

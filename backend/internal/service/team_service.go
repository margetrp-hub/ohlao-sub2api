package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

const (
	TeamStatusPending   = "pending"
	TeamStatusActive    = "active"
	TeamStatusSuspended = "suspended"
	TeamStatusClosed    = "closed"

	TeamRoleOwner  = "owner"
	TeamRoleAdmin  = "admin"
	TeamRoleMember = "member"

	TeamMemberStatusActive   = "active"
	TeamMemberStatusDisabled = "disabled"
	TeamMemberStatusInvited  = "invited"

	TeamAppStatusPending  = "pending"
	TeamAppStatusApproved = "approved"
	TeamAppStatusRejected = "rejected"

	TeamQualRecharge   = "recharge"
	TeamQualBalanceFee = "balance_fee"

	TeamDefaultMinRecharge = 500.0
	TeamDefaultBalanceFee  = 99.0
	TeamDefaultMaxMembers  = 20
	TeamMaxKeysPerMember   = 5
)

var (
	ErrTeamDisabled                   = infraerrors.Forbidden("TEAM_DISABLED", "enterprise team feature is currently disabled")
	ErrTeamSelfApplyDisabled          = infraerrors.Forbidden("TEAM_SELF_APPLY_DISABLED", "enterprise team self-application is disabled")
	ErrTeamNotFound                   = infraerrors.NotFound("TEAM_NOT_FOUND", "enterprise team not found")
	ErrTeamForbidden                  = infraerrors.Forbidden("TEAM_FORBIDDEN", "no permission to access or manage this team")
	ErrTeamInvalidInput               = infraerrors.BadRequest("TEAM_INVALID_INPUT", "invalid enterprise team input")
	ErrTeamAlreadyOwner               = infraerrors.Conflict("TEAM_ALREADY_OWNER", "user already owns an enterprise team")
	ErrTeamAppPending                 = infraerrors.Conflict("TEAM_APPLICATION_PENDING", "you already have a pending team application")
	ErrTeamSubsiteConflict            = infraerrors.Forbidden("TEAM_SUBSITE_CONFLICT", "subsite accounts cannot open an enterprise team")
	ErrTeamInsufficientFunds          = infraerrors.BadRequest("TEAM_INSUFFICIENT_BALANCE", "insufficient balance to pay team setup fee")
	ErrTeamMemberExists               = infraerrors.Conflict("TEAM_MEMBER_EXISTS", "user is already a member of this team")
	ErrTeamMemberLimit                = infraerrors.BadRequest("TEAM_MEMBER_LIMIT", "team member count has reached the limit")
	ErrTeamUserNotFound               = infraerrors.NotFound("TEAM_USER_NOT_FOUND", "target user email not found")
	ErrTeamAppNotFound                = infraerrors.NotFound("TEAM_APP_NOT_FOUND", "team application not found")
	ErrTeamAppAlreadyHandled          = infraerrors.BadRequest("TEAM_APP_ALREADY_HANDLED", "application has already been reviewed")
	ErrTeamKeyLimit                   = infraerrors.BadRequest("TEAM_KEY_LIMIT", "member team API key limit reached")
	ErrTeamMemberDailyQuotaExceeded   = infraerrors.TooManyRequests("TEAM_MEMBER_DAILY_QUOTA_EXCEEDED", "team member daily usage quota exceeded")
	ErrTeamMemberMonthlyQuotaExceeded = infraerrors.TooManyRequests("TEAM_MEMBER_MONTHLY_QUOTA_EXCEEDED", "team member monthly usage quota exceeded")
	ErrTeamMemberDisabled             = infraerrors.Forbidden("TEAM_MEMBER_DISABLED", "enterprise team or member is inactive")
)

type EnterpriseTeam struct {
	ID                int64     `json:"id"`
	Name              string    `json:"name"`
	Description       string    `json:"description"`
	OwnerUserID       int64     `json:"owner_user_id"`
	OwnerEmail        string    `json:"owner_email,omitempty"`
	OwnerUsername     string    `json:"owner_username,omitempty"`
	OwnerBalance      float64   `json:"owner_balance"`
	Status            string    `json:"status"`
	DiscountRate      float64   `json:"discount_rate"`
	MaxMembers        int       `json:"max_members"`
	AllowedGroupIDs   []int64   `json:"allowed_group_ids"`
	InviteCode        string    `json:"invite_code"`
	QualificationType string    `json:"qualification_type"`
	FeeAmount         float64   `json:"fee_amount"`
	MemberCount       int64     `json:"member_count,omitempty"`
	MyRole            string    `json:"my_role,omitempty"`
	TodayCost         float64   `json:"today_cost"`
	MonthCost         float64   `json:"month_cost"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type EnterpriseTeamMember struct {
	ID           int64     `json:"id"`
	TeamID       int64     `json:"team_id"`
	UserID       int64     `json:"user_id"`
	Email        string    `json:"email"`
	Username     string    `json:"username"`
	Role         string    `json:"role"`
	Status       string    `json:"status"`
	DailyQuota   float64   `json:"daily_quota"`
	MonthlyQuota float64   `json:"monthly_quota"`
	Note         string    `json:"note"`
	TodayUsed    float64   `json:"today_used"`
	MonthUsed    float64   `json:"month_used"`
	KeyCount     int64     `json:"key_count"`
	JoinedAt     time.Time `json:"joined_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type EnterpriseTeamInvitation struct {
	TeamID       int64     `json:"team_id"`
	TeamName     string    `json:"team_name"`
	OwnerEmail   string    `json:"owner_email,omitempty"`
	Role         string    `json:"role"`
	DailyQuota   float64   `json:"daily_quota"`
	MonthlyQuota float64   `json:"monthly_quota"`
	Note         string    `json:"note,omitempty"`
	InvitedAt    time.Time `json:"invited_at"`
}

type EnterpriseTeamKey struct {
	ID             int64      `json:"id"`
	TeamID         int64      `json:"team_id"`
	MemberUserID   int64      `json:"member_user_id"`
	MemberEmail    string     `json:"member_email,omitempty"`
	MemberUsername string     `json:"member_username,omitempty"`
	APIKeyID       int64      `json:"api_key_id"`
	KeyName        string     `json:"key_name"`
	MaskedKey      string     `json:"masked_key,omitempty"`
	GroupID        *int64     `json:"group_id,omitempty"`
	GroupName      string     `json:"group_name,omitempty"`
	Status         string     `json:"status"`
	Quota          float64    `json:"quota"`
	QuotaUsed      float64    `json:"quota_used"`
	RateLimit1d    float64    `json:"rate_limit_1d"`
	Usage1d        float64    `json:"usage_1d"`
	LastUsedAt     *time.Time `json:"last_used_at,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
}

type TeamMemberUsageStat struct {
	UserID       int64   `json:"user_id"`
	Email        string  `json:"email"`
	Username     string  `json:"username"`
	Role         string  `json:"role"`
	Requests     int64   `json:"requests"`
	TotalTokens  int64   `json:"total_tokens"`
	ActualCost   float64 `json:"actual_cost"`
	DailyQuota   float64 `json:"daily_quota"`
	MonthlyQuota float64 `json:"monthly_quota"`
}

type TeamApplication struct {
	ID                int64      `json:"id"`
	UserID            int64      `json:"user_id"`
	UserEmail         string     `json:"user_email,omitempty"`
	Username          string     `json:"username,omitempty"`
	TeamName          string     `json:"team_name"`
	ApplyReason       string     `json:"apply_reason"`
	QualificationType string     `json:"qualification_type"`
	FeeAmount         float64    `json:"fee_amount"`
	FeeRefundedAt     *time.Time `json:"fee_refunded_at,omitempty"`
	Status            string     `json:"status"`
	ReviewNote        string     `json:"review_note"`
	ReviewedBy        *int64     `json:"reviewed_by,omitempty"`
	ReviewedAt        *time.Time `json:"reviewed_at,omitempty"`
	TeamID            *int64     `json:"team_id,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

type TeamSelfApplyConfig struct {
	Enabled           bool    `json:"enabled"`
	AutoApprove       bool    `json:"auto_approve"`
	MinTotalRecharged float64 `json:"min_total_recharged"`
	BalanceFee        float64 `json:"balance_fee"`
}

type TeamQualificationStatus struct {
	SelfApplyEnabled  bool             `json:"self_apply_enabled"`
	AutoApprove       bool             `json:"auto_approve"`
	IsSubsiteAccount  bool             `json:"is_subsite_account"`
	AlreadyTeamOwner  bool             `json:"already_team_owner"`
	TotalRecharged    float64          `json:"total_recharged"`
	MinTotalRecharged float64          `json:"min_total_recharged"`
	MeetsRecharge     bool             `json:"meets_recharge"`
	CurrentBalance    float64          `json:"current_balance"`
	RequiredFee       float64          `json:"required_fee"`
	MeetsBalance      bool             `json:"meets_balance"`
	CanSubmit         bool             `json:"can_submit"`
	LatestApplication *TeamApplication `json:"latest_application,omitempty"`
}

type TeamWorkspaceView struct {
	Team        *EnterpriseTeam        `json:"team"`
	MyMember    *EnterpriseTeamMember  `json:"my_member"`
	Members     []EnterpriseTeamMember `json:"members"`
	Keys        []EnterpriseTeamKey    `json:"keys"`
	UsageStats  []TeamMemberUsageStat  `json:"usage_stats"`
	UsagePeriod string                 `json:"usage_period"`
}

type TeamUserSnapshot struct {
	UserID               int64
	Email                string
	Balance              float64
	TotalRecharged       float64
	IsSubsiteUser        bool
	IsSubsiteOwner       bool
	HasPendingSubsiteApp bool
	IsTeamMember         bool
	HasTeam              bool
	HasPendingApp        bool
}

type TeamMemberQuotaSnapshot struct {
	TeamID       int64
	MemberUserID int64
	TeamStatus   string
	MemberStatus string
	DailyQuota   float64
	MonthlyQuota float64
	TodayUsed    float64
	MonthUsed    float64
}

type TeamMemberQuotaLoader interface {
	GetTeamMemberQuotaByAPIKeyID(ctx context.Context, apiKeyID int64, now time.Time) (*TeamMemberQuotaSnapshot, error)
}

// TeamKeyBindingPolicy describes team constraints enforced when modifying a team-bound API key.
type TeamKeyBindingPolicy struct {
	TeamID          int64
	TeamStatus      string
	MemberStatus    string
	AllowedGroupIDs []int64
}

type TeamKeyPolicyLoader interface {
	GetTeamKeyBindingPolicy(ctx context.Context, apiKeyID int64) (*TeamKeyBindingPolicy, error)
}

type TeamRepository interface {
	GetUserSnapshot(ctx context.Context, userID int64) (*TeamUserSnapshot, error)
	GetLatestApplication(ctx context.Context, userID int64) (*TeamApplication, error)
	CreateApplicationAtomic(ctx context.Context, userID int64, teamName, reason, qualType string, feeAmount float64, autoApprove bool, maxMembers int, inviteCode string) (*TeamApplication, *EnterpriseTeam, error)

	ListTeamsByUser(ctx context.Context, userID int64) ([]EnterpriseTeam, error)
	ListPendingInvitationsByUser(ctx context.Context, userID int64) ([]EnterpriseTeamInvitation, error)
	AcceptInvitationAtomic(ctx context.Context, teamID, userID int64) (*EnterpriseTeam, error)
	DeclineInvitation(ctx context.Context, teamID, userID int64) error
	GetTeamByID(ctx context.Context, teamID int64) (*EnterpriseTeam, error)
	GetTeamByInviteCode(ctx context.Context, code string) (*EnterpriseTeam, error)
	GetMember(ctx context.Context, teamID, userID int64) (*EnterpriseTeamMember, error)
	ListMembers(ctx context.Context, teamID int64) ([]EnterpriseTeamMember, error)
	FindUserByEmail(ctx context.Context, email string) (int64, string, error)
	AddMemberAtomic(ctx context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error)
	InviteMemberAtomic(ctx context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error)
	UpdateMemberAndSyncKeys(ctx context.Context, teamID, memberUserID int64, role, status *string, dailyQuota, monthlyQuota *float64, note *string) (*EnterpriseTeamMember, []string, error)
	RemoveMemberAndCollectKeys(ctx context.Context, teamID, memberUserID int64) ([]string, error)

	ListTeamKeys(ctx context.Context, teamID, filterMemberID int64) ([]EnterpriseTeamKey, error)
	CountMemberKeys(ctx context.Context, teamID, memberUserID int64) (int64, error)
	BindTeamKey(ctx context.Context, teamID, memberUserID, apiKeyID int64, keyName string) error
	GetTeamKeyByID(ctx context.Context, teamID, teamKeyID int64) (*EnterpriseTeamKey, error)
	GetTeamMemberQuotaByAPIKeyID(ctx context.Context, apiKeyID int64, now time.Time) (*TeamMemberQuotaSnapshot, error)
	GetTeamKeyBindingPolicy(ctx context.Context, apiKeyID int64) (*TeamKeyBindingPolicy, error)

	UpdateTeamInfo(ctx context.Context, teamID int64, name, desc *string, allowedGroupIDs *[]int64) (*EnterpriseTeam, []string, error)
	RegenerateInviteCode(ctx context.Context, teamID int64, newCode string) (string, error)
	GetTeamUsageWindowCosts(ctx context.Context, teamID int64, startAt, endAt time.Time) ([]TeamMemberUsageStat, error)
	GetTeamQuickTotals(ctx context.Context, teamID int64) (todayCost, monthCost float64, err error)

	AdminListTeams(ctx context.Context, status, search string, params pagination.PaginationParams) ([]EnterpriseTeam, *pagination.PaginationResult, error)
	AdminCreateTeam(ctx context.Context, ownerUserID int64, name, desc string, discountRate float64, maxMembers int, allowedGroupIDs []int64, inviteCode string) (*EnterpriseTeam, error)
	AdminUpdateTeam(ctx context.Context, teamID int64, status *string, discountRate *float64, maxMembers *int, allowedGroupIDs *[]int64) (*EnterpriseTeam, []string, error)
	AdminListApplications(ctx context.Context, status, search string, params pagination.PaginationParams) ([]TeamApplication, *pagination.PaginationResult, error)
	AdminApproveApplicationAtomic(ctx context.Context, appID, adminID int64, note string, discountRate float64, maxMembers int, allowedGroupIDs []int64, inviteCode string) (*TeamApplication, *EnterpriseTeam, error)
	AdminRejectApplicationAtomic(ctx context.Context, appID, adminID int64, note string) (*TeamApplication, error)
}

type TeamService struct {
	repo                       TeamRepository
	settingRepo                SettingRepository
	settingSvc                 *SettingService
	apiKeySvc                  *APIKeyService
	billingCache               BillingCache
	membershipCacheInvalidator func(userID int64)
}

func NewTeamService(
	repo TeamRepository,
	settingRepo SettingRepository,
	settingSvc *SettingService,
	apiKeySvc *APIKeyService,
	billingCache BillingCache,
) *TeamService {
	return &TeamService{
		repo:         repo,
		settingRepo:  settingRepo,
		settingSvc:   settingSvc,
		apiKeySvc:    apiKeySvc,
		billingCache: billingCache,
	}
}

func (s *TeamService) SetMembershipCacheInvalidator(fn func(userID int64)) {
	if s != nil {
		s.membershipCacheInvalidator = fn
	}
}

func (s *TeamService) invalidateMembershipCache(userID int64) {
	if s != nil && s.membershipCacheInvalidator != nil && userID > 0 {
		s.membershipCacheInvalidator(userID)
	}
}

func generateTeamInviteCode() string {
	var b [6]byte
	_, _ = rand.Read(b[:])
	return "TM-" + strings.ToUpper(hex.EncodeToString(b[:]))
}

func (s *TeamService) IsEnabled(ctx context.Context) bool {
	if s == nil || s.settingSvc == nil {
		return TeamEnabledDefault
	}
	return s.settingSvc.IsTeamEnabled(ctx)
}

func (s *TeamService) ResolveSelfApplyConfig(ctx context.Context) TeamSelfApplyConfig {
	cfg := TeamSelfApplyConfig{
		Enabled:           true,
		AutoApprove:       false,
		MinTotalRecharged: TeamDefaultMinRecharge,
		BalanceFee:        TeamDefaultBalanceFee,
	}
	if s == nil || s.settingRepo == nil {
		return cfg
	}
	vals, err := s.settingRepo.GetMultiple(ctx, []string{
		SettingKeyTeamSelfApplyEnabled,
		SettingKeyTeamSelfApplyAutoApprove,
		SettingKeyTeamSelfApplyMinRecharge,
		SettingKeyTeamSelfApplyBalanceFee,
	})
	if err != nil {
		return cfg
	}
	if v, ok := vals[SettingKeyTeamSelfApplyEnabled]; ok && strings.TrimSpace(v) != "" {
		cfg.Enabled = !isFalseSettingValue(v)
	}
	cfg.AutoApprove = isTrueSettingValue(vals[SettingKeyTeamSelfApplyAutoApprove])
	if v, err := strconv.ParseFloat(strings.TrimSpace(vals[SettingKeyTeamSelfApplyMinRecharge]), 64); err == nil && v >= 0 && v <= 100000 {
		cfg.MinTotalRecharged = v
	}
	if v, err := strconv.ParseFloat(strings.TrimSpace(vals[SettingKeyTeamSelfApplyBalanceFee]), 64); err == nil && v >= 0 && v <= 100000 {
		cfg.BalanceFee = v
	}
	return cfg
}

func (s *TeamService) UpdateSelfApplyConfig(ctx context.Context, cfg TeamSelfApplyConfig) (TeamSelfApplyConfig, error) {
	if s == nil || s.settingRepo == nil || cfg.MinTotalRecharged < 0 || cfg.BalanceFee < 0 {
		return TeamSelfApplyConfig{}, ErrTeamInvalidInput
	}
	updates := map[string]string{
		SettingKeyTeamSelfApplyEnabled:     strconv.FormatBool(cfg.Enabled),
		SettingKeyTeamSelfApplyAutoApprove: strconv.FormatBool(cfg.AutoApprove),
		SettingKeyTeamSelfApplyMinRecharge: strconv.FormatFloat(cfg.MinTotalRecharged, 'f', -1, 64),
		SettingKeyTeamSelfApplyBalanceFee:  strconv.FormatFloat(cfg.BalanceFee, 'f', -1, 64),
	}
	if err := s.settingRepo.SetMultiple(ctx, updates); err != nil {
		return TeamSelfApplyConfig{}, err
	}
	return s.ResolveSelfApplyConfig(ctx), nil
}

func (s *TeamService) GetApplyQualification(ctx context.Context, userID int64) (*TeamQualificationStatus, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTeamDisabled
	}
	snap, err := s.repo.GetUserSnapshot(ctx, userID)
	if err != nil {
		return nil, err
	}
	cfg := s.ResolveSelfApplyConfig(ctx)
	latestApp, _ := s.repo.GetLatestApplication(ctx, userID)

	meetsRecharge := snap.TotalRecharged+1e-9 >= cfg.MinTotalRecharged
	reqFee := 0.0
	if !meetsRecharge {
		reqFee = cfg.BalanceFee
	}
	meetsBalance := snap.Balance+1e-9 >= reqFee
	isSubsite := snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp
	canSubmit := cfg.Enabled && !isSubsite && !snap.IsTeamMember && !snap.HasTeam && !snap.HasPendingApp && (meetsRecharge || meetsBalance)

	return &TeamQualificationStatus{
		SelfApplyEnabled:  cfg.Enabled,
		AutoApprove:       cfg.AutoApprove,
		IsSubsiteAccount:  isSubsite,
		AlreadyTeamOwner:  snap.HasTeam,
		TotalRecharged:    snap.TotalRecharged,
		MinTotalRecharged: cfg.MinTotalRecharged,
		MeetsRecharge:     meetsRecharge,
		CurrentBalance:    snap.Balance,
		RequiredFee:       reqFee,
		MeetsBalance:      meetsBalance,
		CanSubmit:         canSubmit,
		LatestApplication: latestApp,
	}, nil
}

func (s *TeamService) SubmitApplication(ctx context.Context, userID int64, teamName, reason string) (*TeamApplication, *EnterpriseTeam, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, nil, ErrTeamDisabled
	}
	cfg := s.ResolveSelfApplyConfig(ctx)
	if !cfg.Enabled {
		return nil, nil, ErrTeamSelfApplyDisabled
	}
	cleanName := SanitizeSubsitePlainText(teamName, 120)
	cleanReason := SanitizeSubsitePlainText(reason, 500)
	if cleanName == "" {
		return nil, nil, ErrTeamInvalidInput
	}

	snap, err := s.repo.GetUserSnapshot(ctx, userID)
	if err != nil {
		return nil, nil, err
	}
	if snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp {
		return nil, nil, ErrTeamSubsiteConflict
	}
	if snap.HasTeam || snap.IsTeamMember {
		return nil, nil, ErrTeamAlreadyOwner
	}
	if snap.HasPendingApp {
		return nil, nil, ErrTeamAppPending
	}

	qualType := TeamQualRecharge
	fee := 0.0
	if snap.TotalRecharged+1e-9 < cfg.MinTotalRecharged {
		qualType = TeamQualBalanceFee
		fee = cfg.BalanceFee
		if snap.Balance+1e-9 < fee {
			return nil, nil, ErrTeamInsufficientFunds
		}
	}

	app, team, err := s.repo.CreateApplicationAtomic(ctx, userID, cleanName, cleanReason, qualType, fee, cfg.AutoApprove, TeamDefaultMaxMembers, generateTeamInviteCode())
	if err != nil {
		return nil, nil, err
	}
	if fee > 0 && s.billingCache != nil {
		_ = s.billingCache.InvalidateUserBalance(ctx, userID)
	}
	if team != nil {
		s.invalidateMembershipCache(userID)
	}
	return app, team, nil
}

func (s *TeamService) JoinByInviteCode(ctx context.Context, userID int64, inviteCode string) (*EnterpriseTeam, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTeamDisabled
	}
	code := strings.ToUpper(strings.TrimSpace(inviteCode))
	if code == "" {
		return nil, ErrTeamInvalidInput
	}
	team, err := s.repo.GetTeamByInviteCode(ctx, code)
	if err != nil {
		return nil, err
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	snap, err := s.repo.GetUserSnapshot(ctx, userID)
	if err != nil {
		return nil, err
	}
	if snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp {
		return nil, ErrTeamSubsiteConflict
	}
	if existing, _ := s.repo.GetMember(ctx, team.ID, userID); existing != nil && existing.Status != TeamMemberStatusInvited {
		return nil, ErrTeamMemberExists
	}
	if _, err := s.repo.AddMemberAtomic(ctx, team.ID, userID, TeamRoleMember, 0, 0, ""); err != nil {
		return nil, err
	}
	s.invalidateMembershipCache(userID)
	return team, nil
}

func (s *TeamService) ListMyTeams(ctx context.Context, userID int64) ([]EnterpriseTeam, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return []EnterpriseTeam{}, nil
	}
	return s.repo.ListTeamsByUser(ctx, userID)
}

func (s *TeamService) ListPendingInvitationsByUser(ctx context.Context, userID int64) ([]EnterpriseTeamInvitation, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return []EnterpriseTeamInvitation{}, nil
	}
	return s.repo.ListPendingInvitationsByUser(ctx, userID)
}

func (s *TeamService) AcceptInvitation(ctx context.Context, userID, teamID int64) (*EnterpriseTeam, error) {
	if s == nil || s.repo == nil || userID <= 0 || teamID <= 0 {
		return nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTeamDisabled
	}
	team, err := s.repo.GetTeamByID(ctx, teamID)
	if err != nil {
		return nil, err
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	snap, err := s.repo.GetUserSnapshot(ctx, userID)
	if err != nil {
		return nil, err
	}
	if snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp {
		return nil, ErrTeamSubsiteConflict
	}
	existing, err := s.repo.GetMember(ctx, teamID, userID)
	if err != nil {
		return nil, ErrTeamNotFound
	}
	if existing.Status == TeamMemberStatusActive {
		return nil, ErrTeamMemberExists
	}
	if existing.Status != TeamMemberStatusInvited {
		return nil, ErrTeamForbidden
	}
	acceptedTeam, err := s.repo.AcceptInvitationAtomic(ctx, teamID, userID)
	if err != nil {
		return nil, err
	}
	s.invalidateMemberQuotaCache(ctx, teamID, userID)
	s.invalidateMembershipCache(userID)
	return acceptedTeam, nil
}

func (s *TeamService) DeclineInvitation(ctx context.Context, userID, teamID int64) error {
	if s == nil || s.repo == nil || userID <= 0 || teamID <= 0 {
		return ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return ErrTeamDisabled
	}
	existing, err := s.repo.GetMember(ctx, teamID, userID)
	if err != nil {
		return ErrTeamNotFound
	}
	if existing.Status != TeamMemberStatusInvited {
		return ErrTeamForbidden
	}
	if err := s.repo.DeclineInvitation(ctx, teamID, userID); err != nil {
		return err
	}
	s.invalidateMembershipCache(userID)
	return nil
}

func resolveTeamUsageWindow(period string, now time.Time) (string, time.Time, time.Time) {
	utcNow := now.UTC()
	switch strings.ToLower(strings.TrimSpace(period)) {
	case "today", "1d":
		start := time.Date(utcNow.Year(), utcNow.Month(), utcNow.Day(), 0, 0, 0, 0, time.UTC)
		return "today", start, utcNow.Add(time.Second)
	case "30d":
		return "30d", utcNow.AddDate(0, 0, -30), utcNow.Add(time.Second)
	default:
		start := time.Date(utcNow.Year(), utcNow.Month(), 1, 0, 0, 0, 0, time.UTC)
		return "month", start, utcNow.Add(time.Second)
	}
}

func (s *TeamService) requireTeamMember(ctx context.Context, userID, teamID int64, requireManager bool) (*EnterpriseTeam, *EnterpriseTeamMember, error) {
	if s == nil || s.repo == nil || userID <= 0 || teamID <= 0 {
		return nil, nil, ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, nil, ErrTeamDisabled
	}
	team, err := s.repo.GetTeamByID(ctx, teamID)
	if err != nil {
		return nil, nil, err
	}
	member, err := s.repo.GetMember(ctx, teamID, userID)
	if err != nil {
		return nil, nil, ErrTeamForbidden
	}
	if member.Status != TeamMemberStatusActive {
		return nil, nil, ErrTeamForbidden
	}
	if requireManager && member.Role != TeamRoleOwner && member.Role != TeamRoleAdmin {
		return nil, nil, ErrTeamForbidden
	}
	return team, member, nil
}

func (s *TeamService) GetTeamWorkspace(ctx context.Context, userID, teamID int64, period string) (*TeamWorkspaceView, error) {
	team, me, err := s.requireTeamMember(ctx, userID, teamID, false)
	if err != nil {
		return nil, err
	}
	isManager := me.Role == TeamRoleOwner || me.Role == TeamRoleAdmin
	todayCost, monthCost, _ := s.repo.GetTeamQuickTotals(ctx, teamID)
	team.TodayCost = todayCost
	team.MonthCost = monthCost
	team.MyRole = me.Role
	if !isManager {
		team.InviteCode = ""
	}

	var members []EnterpriseTeamMember
	if isManager {
		members, err = s.repo.ListMembers(ctx, teamID)
		if err != nil {
			return nil, err
		}
	} else {
		members = []EnterpriseTeamMember{*me}
	}

	filterMember := userID
	if isManager {
		filterMember = 0
	}
	keys, err := s.repo.ListTeamKeys(ctx, teamID, filterMember)
	if err != nil {
		return nil, err
	}

	normPeriod, startAt, endAt := resolveTeamUsageWindow(period, time.Now())
	stats, err := s.repo.GetTeamUsageWindowCosts(ctx, teamID, startAt, endAt)
	if err != nil {
		stats = []TeamMemberUsageStat{}
	}
	if !isManager {
		filtered := make([]TeamMemberUsageStat, 0, 1)
		for _, st := range stats {
			if st.UserID == userID {
				filtered = append(filtered, st)
			}
		}
		stats = filtered
	}

	return &TeamWorkspaceView{
		Team:        team,
		MyMember:    me,
		Members:     members,
		Keys:        keys,
		UsageStats:  stats,
		UsagePeriod: normPeriod,
	}, nil
}

func (s *TeamService) UpdateTeamSettings(ctx context.Context, actorID, teamID int64, name, desc *string, allowedGroupIDs *[]int64) (*EnterpriseTeam, error) {
	team, me, err := s.requireTeamMember(ctx, actorID, teamID, true)
	if err != nil {
		return nil, err
	}
	if me.Role != TeamRoleOwner && me.Role != TeamRoleAdmin {
		return nil, ErrTeamForbidden
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	var cleanName *string
	if name != nil {
		v := SanitizeSubsitePlainText(*name, 120)
		if v == "" {
			return nil, ErrTeamInvalidInput
		}
		cleanName = &v
	}
	var cleanDesc *string
	if desc != nil {
		v := SanitizeSubsitePlainText(*desc, 500)
		cleanDesc = &v
	}
	updated, keysToInvalidate, err := s.repo.UpdateTeamInfo(ctx, teamID, cleanName, cleanDesc, allowedGroupIDs)
	if err != nil {
		return nil, err
	}
	if s.apiKeySvc != nil {
		for _, k := range keysToInvalidate {
			s.apiKeySvc.InvalidateAuthCacheByKey(ctx, k)
		}
	}
	invalidatedUsers := make(map[int64]struct{})
	if members, mErr := s.repo.ListMembers(ctx, teamID); mErr == nil {
		for _, m := range members {
			s.invalidateMemberQuotaCache(ctx, teamID, m.UserID)
			s.invalidateMembershipCache(m.UserID)
			invalidatedUsers[m.UserID] = struct{}{}
		}
	}
	if updated != nil && updated.OwnerUserID > 0 {
		if _, seen := invalidatedUsers[updated.OwnerUserID]; !seen {
			s.invalidateMemberQuotaCache(ctx, teamID, updated.OwnerUserID)
			s.invalidateMembershipCache(updated.OwnerUserID)
		}
	}
	return updated, nil
}

func (s *TeamService) RegenerateInviteCode(ctx context.Context, actorID, teamID int64) (string, error) {
	team, _, err := s.requireTeamMember(ctx, actorID, teamID, true)
	if err != nil {
		return "", err
	}
	if team.Status != TeamStatusActive {
		return "", ErrTeamForbidden
	}
	return s.repo.RegenerateInviteCode(ctx, teamID, generateTeamInviteCode())
}

func (s *TeamService) AddMemberByEmail(ctx context.Context, actorID, teamID int64, email, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error) {
	team, _, err := s.requireTeamMember(ctx, actorID, teamID, true)
	if err != nil {
		return nil, err
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	targetUID, _, err := s.repo.FindUserByEmail(ctx, strings.TrimSpace(strings.ToLower(email)))
	if err != nil {
		return nil, ErrTeamUserNotFound
	}
	snap, err := s.repo.GetUserSnapshot(ctx, targetUID)
	if err != nil {
		return nil, err
	}
	if snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp {
		return nil, ErrTeamSubsiteConflict
	}
	normRole := TeamRoleMember
	if strings.EqualFold(strings.TrimSpace(role), TeamRoleAdmin) {
		normRole = TeamRoleAdmin
	}
	if dailyQuota < 0 || monthlyQuota < 0 || math.IsNaN(dailyQuota) || math.IsNaN(monthlyQuota) {
		return nil, ErrTeamInvalidInput
	}
	// 通过邮箱添加成员默认落入 'invited' 待确认状态，避免未经目标用户同意强行剥夺其 C2C VIP/返利资格；
	// 目标用户使用团队邀请码加入后自动激活，也可随时主动退出。
	added, err := s.repo.InviteMemberAtomic(ctx, teamID, targetUID, normRole, dailyQuota, monthlyQuota, SanitizeSubsitePlainText(note, 120))
	if err != nil {
		return nil, err
	}
	return added, nil
}

func (s *TeamService) UpdateMember(ctx context.Context, actorID, teamID, targetUserID int64, role, status *string, dailyQuota, monthlyQuota *float64, note *string) (*EnterpriseTeamMember, error) {
	team, me, err := s.requireTeamMember(ctx, actorID, teamID, true)
	if err != nil {
		return nil, err
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	target, err := s.repo.GetMember(ctx, teamID, targetUserID)
	if err != nil {
		return nil, ErrTeamNotFound
	}
	if target.Status == TeamMemberStatusInvited && status != nil && strings.EqualFold(strings.TrimSpace(*status), TeamMemberStatusActive) {
		return nil, ErrTeamForbidden
	}
	if target.Role == TeamRoleOwner {
		if role != nil && *role != TeamRoleOwner {
			return nil, ErrTeamForbidden
		}
		if status != nil && *status != TeamMemberStatusActive {
			return nil, ErrTeamForbidden
		}
	}
	if role != nil {
		normRole := strings.ToLower(strings.TrimSpace(*role))
		if normRole == TeamRoleOwner {
			if target.Role != TeamRoleOwner {
				return nil, ErrTeamForbidden
			}
		} else if normRole != TeamRoleAdmin && normRole != TeamRoleMember {
			return nil, ErrTeamInvalidInput
		} else if me.Role != TeamRoleOwner {
			return nil, ErrTeamForbidden
		}
		role = &normRole
	}
	if me.Role == TeamRoleAdmin && target.Role != TeamRoleMember && target.UserID != actorID {
		return nil, ErrTeamForbidden
	}
	if dailyQuota != nil && (*dailyQuota < 0 || math.IsNaN(*dailyQuota)) {
		return nil, ErrTeamInvalidInput
	}
	if monthlyQuota != nil && (*monthlyQuota < 0 || math.IsNaN(*monthlyQuota)) {
		return nil, ErrTeamInvalidInput
	}
	var cleanNote *string
	if note != nil {
		v := SanitizeSubsitePlainText(*note, 120)
		cleanNote = &v
	}
	updated, keysToInvalidate, err := s.repo.UpdateMemberAndSyncKeys(ctx, teamID, targetUserID, role, status, dailyQuota, monthlyQuota, cleanNote)
	if err != nil {
		return nil, err
	}
	if s.apiKeySvc != nil {
		for _, k := range keysToInvalidate {
			s.apiKeySvc.InvalidateAuthCacheByKey(ctx, k)
		}
	}
	s.invalidateMemberQuotaCache(ctx, teamID, targetUserID)
	s.invalidateMembershipCache(targetUserID)
	return updated, nil
}

func (s *TeamService) RemoveMember(ctx context.Context, actorID, teamID, targetUserID int64) error {
	if s == nil || s.repo == nil || actorID <= 0 || teamID <= 0 || targetUserID <= 0 {
		return ErrTeamInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return ErrTeamDisabled
	}
	isSelfLeave := actorID == targetUserID
	var (
		team *EnterpriseTeam
		me   *EnterpriseTeamMember
		err  error
	)
	if isSelfLeave {
		team, err = s.repo.GetTeamByID(ctx, teamID)
		if err != nil {
			return err
		}
	} else {
		team, me, err = s.requireTeamMember(ctx, actorID, teamID, true)
		if err != nil {
			return err
		}
	}
	if targetUserID == team.OwnerUserID {
		return ErrTeamForbidden
	}
	target, err := s.repo.GetMember(ctx, teamID, targetUserID)
	if err != nil {
		return ErrTeamNotFound
	}
	if target.Role == TeamRoleOwner {
		return ErrTeamForbidden
	}
	if !isSelfLeave && me.Role == TeamRoleAdmin && target.Role != TeamRoleMember {
		return ErrTeamForbidden
	}
	rawKeys, err := s.repo.RemoveMemberAndCollectKeys(ctx, teamID, targetUserID)
	if err != nil {
		return err
	}
	if len(rawKeys) > 0 {
		if s.apiKeySvc == nil {
			return ErrTeamInvalidInput
		}
		for _, rawKey := range rawKeys {
			s.apiKeySvc.InvalidateAuthCacheByKey(ctx, rawKey)
		}
	}
	s.invalidateMemberQuotaCache(ctx, teamID, targetUserID)
	s.invalidateMembershipCache(targetUserID)
	return nil
}

func (s *TeamService) invalidateMemberQuotaCache(ctx context.Context, teamID, memberUserID int64) {
	if s == nil || s.billingCache == nil || teamID <= 0 || memberUserID <= 0 {
		return
	}
	if tc, ok := s.billingCache.(TeamMemberQuotaCache); ok {
		_ = tc.InvalidateTeamMemberQuotaCache(ctx, teamID, memberUserID)
	}
}

func (s *TeamService) CreateTeamKey(ctx context.Context, actorID, teamID, targetMemberUserID int64, name string, groupID *int64) (*EnterpriseTeamKey, *APIKey, error) {
	team, me, err := s.requireTeamMember(ctx, actorID, teamID, false)
	if err != nil {
		return nil, nil, err
	}
	if team.Status != TeamStatusActive {
		return nil, nil, ErrTeamForbidden
	}
	if targetMemberUserID <= 0 {
		targetMemberUserID = actorID
	}
	if targetMemberUserID != actorID && me.Role != TeamRoleOwner && me.Role != TeamRoleAdmin {
		return nil, nil, ErrTeamForbidden
	}
	member, err := s.repo.GetMember(ctx, teamID, targetMemberUserID)
	if err != nil || member.Status != TeamMemberStatusActive {
		return nil, nil, ErrTeamForbidden
	}
	cnt, err := s.repo.CountMemberKeys(ctx, teamID, targetMemberUserID)
	if err != nil {
		return nil, nil, err
	}
	if cnt >= TeamMaxKeysPerMember {
		return nil, nil, ErrTeamKeyLimit
	}
	if len(team.AllowedGroupIDs) > 0 {
		if groupID == nil {
			gid := team.AllowedGroupIDs[0]
			groupID = &gid
		} else {
			allowed := false
			for _, g := range team.AllowedGroupIDs {
				if g == *groupID {
					allowed = true
					break
				}
			}
			if !allowed {
				return nil, nil, ErrTeamInvalidInput
			}
		}
	}
	cleanName := SanitizeSubsitePlainText(name, 80)
	if cleanName == "" {
		cleanName = "team-key"
	}
	if s.apiKeySvc == nil {
		return nil, nil, ErrTeamInvalidInput
	}
	createdKey, err := s.apiKeySvc.Create(ctx, team.OwnerUserID, CreateAPIKeyRequest{
		Name:        fmt.Sprintf("[Team:%s] %s", SanitizeSubsitePlainText(team.Name, 24), cleanName),
		GroupID:     groupID,
		Quota:       member.MonthlyQuota,
		RateLimit1d: member.DailyQuota,
	})
	if err != nil {
		return nil, nil, err
	}
	if err := s.repo.BindTeamKey(ctx, teamID, targetMemberUserID, createdKey.ID, cleanName); err != nil {
		_ = s.apiKeySvc.Delete(ctx, createdKey.ID, team.OwnerUserID)
		return nil, nil, err
	}
	if tc, ok := s.billingCache.(TeamMemberQuotaCache); ok && s.billingCache != nil {
		_ = tc.InvalidateAPIKeyTeamMapping(ctx, createdKey.ID)
	}
	return &EnterpriseTeamKey{
		TeamID:       teamID,
		MemberUserID: targetMemberUserID,
		APIKeyID:     createdKey.ID,
		KeyName:      cleanName,
		GroupID:      createdKey.GroupID,
		Status:       createdKey.Status,
		Quota:        createdKey.Quota,
		RateLimit1d:  createdKey.RateLimit1d,
		CreatedAt:    createdKey.CreatedAt,
	}, createdKey, nil
}

func (s *TeamService) DeleteTeamKey(ctx context.Context, actorID, teamID, teamKeyID int64) error {
	team, me, err := s.requireTeamMember(ctx, actorID, teamID, false)
	if err != nil {
		return err
	}
	tk, err := s.repo.GetTeamKeyByID(ctx, teamID, teamKeyID)
	if err != nil {
		return err
	}
	if tk.MemberUserID != actorID && me.Role != TeamRoleOwner && me.Role != TeamRoleAdmin {
		return ErrTeamForbidden
	}
	if s.apiKeySvc == nil {
		return ErrTeamInvalidInput
	}
	if err := s.apiKeySvc.Delete(ctx, tk.APIKeyID, team.OwnerUserID); err != nil {
		return err
	}
	if tc, ok := s.billingCache.(TeamMemberQuotaCache); ok && s.billingCache != nil {
		_ = tc.InvalidateAPIKeyTeamMapping(ctx, tk.APIKeyID)
	}
	return nil
}

func (s *TeamService) GetTeamUsageForExport(ctx context.Context, actorID, teamID int64, period string) (*EnterpriseTeam, []TeamMemberUsageStat, string, error) {
	team, me, err := s.requireTeamMember(ctx, actorID, teamID, false)
	if err != nil {
		return nil, nil, "", err
	}
	normPeriod, startAt, endAt := resolveTeamUsageWindow(period, time.Now())
	stats, err := s.repo.GetTeamUsageWindowCosts(ctx, teamID, startAt, endAt)
	if err != nil {
		return nil, nil, "", err
	}
	if me.Role != TeamRoleOwner && me.Role != TeamRoleAdmin {
		filtered := make([]TeamMemberUsageStat, 0, 1)
		for _, st := range stats {
			if st.UserID == actorID {
				filtered = append(filtered, st)
			}
		}
		stats = filtered
	}
	return team, stats, normPeriod, nil
}

func (s *TeamService) AdminListTeams(ctx context.Context, status, search string, params pagination.PaginationParams) ([]EnterpriseTeam, *pagination.PaginationResult, error) {
	return s.repo.AdminListTeams(ctx, status, search, params)
}

func (s *TeamService) AdminCreateTeam(ctx context.Context, ownerEmail, name, desc string, discountRate float64, maxMembers int, allowedGroupIDs []int64) (*EnterpriseTeam, error) {
	cleanName := SanitizeSubsitePlainText(name, 120)
	if cleanName == "" || discountRate < 0.5 || discountRate > 1.0 {
		return nil, ErrTeamInvalidInput
	}
	if maxMembers <= 0 {
		maxMembers = TeamDefaultMaxMembers
	}
	ownerUID, _, err := s.repo.FindUserByEmail(ctx, strings.TrimSpace(strings.ToLower(ownerEmail)))
	if err != nil {
		return nil, ErrTeamUserNotFound
	}
	snap, err := s.repo.GetUserSnapshot(ctx, ownerUID)
	if err != nil {
		return nil, err
	}
	if snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp {
		return nil, ErrTeamSubsiteConflict
	}
	if snap.HasTeam {
		return nil, ErrTeamAlreadyOwner
	}
	created, err := s.repo.AdminCreateTeam(ctx, ownerUID, cleanName, SanitizeSubsitePlainText(desc, 500), discountRate, maxMembers, allowedGroupIDs, generateTeamInviteCode())
	if err != nil {
		return nil, err
	}
	s.invalidateMembershipCache(ownerUID)
	return created, nil
}

func (s *TeamService) AdminUpdateTeam(ctx context.Context, teamID int64, status *string, discountRate *float64, maxMembers *int, allowedGroupIDs *[]int64) (*EnterpriseTeam, error) {
	if status != nil {
		normStatus := strings.ToLower(strings.TrimSpace(*status))
		switch normStatus {
		case TeamStatusPending, TeamStatusActive, TeamStatusSuspended, TeamStatusClosed:
			status = &normStatus
		default:
			return nil, ErrTeamInvalidInput
		}
	}
	if discountRate != nil && (*discountRate < 0.5 || *discountRate > 1.0) {
		return nil, ErrTeamInvalidInput
	}
	if maxMembers != nil && (*maxMembers < 1 || *maxMembers > 500) {
		return nil, ErrTeamInvalidInput
	}
	updated, keysToInvalidate, err := s.repo.AdminUpdateTeam(ctx, teamID, status, discountRate, maxMembers, allowedGroupIDs)
	if err != nil {
		return nil, err
	}
	if s.apiKeySvc != nil {
		for _, k := range keysToInvalidate {
			s.apiKeySvc.InvalidateAuthCacheByKey(ctx, k)
		}
	}
	invalidatedUsers := make(map[int64]struct{})
	if members, mErr := s.repo.ListMembers(ctx, teamID); mErr == nil {
		for _, m := range members {
			s.invalidateMemberQuotaCache(ctx, teamID, m.UserID)
			s.invalidateMembershipCache(m.UserID)
			invalidatedUsers[m.UserID] = struct{}{}
		}
	}
	if updated != nil && updated.OwnerUserID > 0 {
		if _, seen := invalidatedUsers[updated.OwnerUserID]; !seen {
			s.invalidateMemberQuotaCache(ctx, teamID, updated.OwnerUserID)
			s.invalidateMembershipCache(updated.OwnerUserID)
		}
	}
	return updated, nil
}

func (s *TeamService) AdminListApplications(ctx context.Context, status, search string, params pagination.PaginationParams) ([]TeamApplication, *pagination.PaginationResult, error) {
	return s.repo.AdminListApplications(ctx, status, search, params)
}

func (s *TeamService) AdminApproveApplication(ctx context.Context, appID, adminID int64, note string, discountRate float64, maxMembers int, allowedGroupIDs []int64) (*TeamApplication, *EnterpriseTeam, error) {
	if discountRate <= 0 {
		discountRate = 1.0
	}
	if discountRate < 0.5 || discountRate > 1.0 {
		return nil, nil, ErrTeamInvalidInput
	}
	if maxMembers <= 0 {
		maxMembers = TeamDefaultMaxMembers
	}
	app, team, err := s.repo.AdminApproveApplicationAtomic(ctx, appID, adminID, SanitizeSubsitePlainText(note, 300), discountRate, maxMembers, allowedGroupIDs, generateTeamInviteCode())
	if err != nil {
		return nil, nil, err
	}
	if team != nil {
		s.invalidateMembershipCache(team.OwnerUserID)
	}
	return app, team, nil
}

func (s *TeamService) AdminRejectApplication(ctx context.Context, appID, adminID int64, note string) (*TeamApplication, error) {
	app, err := s.repo.AdminRejectApplicationAtomic(ctx, appID, adminID, SanitizeSubsitePlainText(note, 300))
	if err != nil {
		return nil, err
	}
	if app.FeeAmount > 0 && s.billingCache != nil {
		_ = s.billingCache.InvalidateUserBalance(ctx, app.UserID)
	}
	return app, nil
}

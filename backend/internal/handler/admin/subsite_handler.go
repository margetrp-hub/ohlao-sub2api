package admin

import (
	"errors"
	"io"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// SubsiteHandler handles platform-level subsite administration endpoints.
type SubsiteHandler struct {
	subsiteService *service.SubsiteService
}

func NewSubsiteHandler(subsiteService *service.SubsiteService) *SubsiteHandler {
	return &SubsiteHandler{subsiteService: subsiteService}
}

type updateSubsiteAdminConfigRequest struct {
	CnameTarget  *string                                  `json:"cname_target"`
	SelfApply    *service.SubsiteSelfApplyConfig          `json:"self_apply"`
	SelfOperated *service.SubsiteSelfOperatedGlobalConfig `json:"self_operated"`
	Refund       *service.SubsiteRefundGlobalConfig       `json:"refund"`
}

type createSubsiteRequest struct {
	OwnerUserID                  int64    `json:"owner_user_id"`
	OwnerEmail                   string   `json:"owner_email"`
	SiteName                     string   `json:"site_name" binding:"required"`
	InitialDomain                string   `json:"initial_domain"`
	RebateMode                   string   `json:"rebate_mode"`
	MaxMarkupRatio               float64  `json:"max_markup_ratio"`
	CommissionFreezeDays         int      `json:"commission_freeze_days"`
	DailyTransferLimit           float64  `json:"daily_transfer_limit"`
	DiscountRate                 float64  `json:"discount_rate"`
	AllowStudio                  bool     `json:"allow_studio"`
	StudioEnabled                bool     `json:"studio_enabled"`
	AllowGame                    bool     `json:"allow_game"`
	GameEnabled                  bool     `json:"game_enabled"`
	SelfOperatedEnabled          *bool    `json:"self_operated_enabled"`
	SelfOperatedBalanceFeeRate   *float64 `json:"self_operated_balance_fee_rate"`
	SelfOperatedBonusBaseFeeRate *float64 `json:"self_operated_bonus_base_fee_rate"`
	SelfOperatedMaxAccounts      *int     `json:"self_operated_max_accounts"`
	SelfOperatedMaxGroups        *int     `json:"self_operated_max_groups"`
	AdminNote                    string   `json:"admin_note"`
}

type subsiteReasonRequest struct {
	Reason string `json:"reason"`
	Note   string `json:"note"`
}

type updateSubsitePolicyRequest struct {
	SiteName                          *string  `json:"site_name"`
	RebateMode                        *string  `json:"rebate_mode"`
	MaxMarkupRatio                    *float64 `json:"max_markup_ratio"`
	CommissionFreezeDays              *int     `json:"commission_freeze_days"`
	DailyTransferLimit                *float64 `json:"daily_transfer_limit"`
	DiscountRate                      *float64 `json:"discount_rate"`
	AllowStudio                       *bool    `json:"allow_studio"`
	StudioEnabled                     *bool    `json:"studio_enabled"`
	AllowGame                         *bool    `json:"allow_game"`
	GameEnabled                       *bool    `json:"game_enabled"`
	SelfOperatedEnabled               *bool    `json:"self_operated_enabled"`
	SelfOperatedBalanceFeeRate        *float64 `json:"self_operated_balance_fee_rate"`
	ClearSelfOperatedBalanceFeeRate   bool     `json:"clear_self_operated_balance_fee_rate"`
	SelfOperatedBonusBaseFeeRate      *float64 `json:"self_operated_bonus_base_fee_rate"`
	ClearSelfOperatedBonusBaseFeeRate bool     `json:"clear_self_operated_bonus_base_fee_rate"`
	SelfOperatedMaxAccounts           *int     `json:"self_operated_max_accounts"`
	SelfOperatedMaxGroups             *int     `json:"self_operated_max_groups"`
	AdminNote                         *string  `json:"admin_note"`
}

func parseSubsiteIDParam(c *gin.Context, name string) (int64, bool) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param(name)), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid "+name)
		return 0, false
	}
	return id, true
}

func currentAdminActorID(c *gin.Context) int64 {
	if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
		return subject.UserID
	}
	return 0
}

// GetConfig returns global subsite edge & self-application configuration.
// GET /api/v1/admin/subsites/config
func (h *SubsiteHandler) GetConfig(c *gin.Context) {
	cfg, err := h.subsiteService.GetAdminConfig(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, cfg)
}

// UpdateConfig updates global CNAME target and self-application policy.
// PUT /api/v1/admin/subsites/config
func (h *SubsiteHandler) UpdateConfig(c *gin.Context) {
	var req updateSubsiteAdminConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	cfg, err := h.subsiteService.UpdateAdminConfig(c.Request.Context(), service.SubsiteAdminConfigUpdateInput{
		CnameTarget:  req.CnameTarget,
		SelfApply:    req.SelfApply,
		SelfOperated: req.SelfOperated,
		Refund:       req.Refund,
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, cfg)
}

// List lists all subsites with optional status/search/awaiting_domains filters.
// GET /api/v1/admin/subsites
func (h *SubsiteHandler) List(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	filter := service.SubsiteListFilter{
		Status:          strings.TrimSpace(c.Query("status")),
		Search:          strings.TrimSpace(c.Query("search")),
		AwaitingDomains: strings.EqualFold(strings.TrimSpace(c.Query("awaiting_domains")), "true"),
		Params: pagination.PaginationParams{
			Page:     page,
			PageSize: pageSize,
		},
	}
	items, pg, err := h.subsiteService.ListSubsites(c.Request.Context(), filter)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// Create provisions a new subsite for an existing user.
// POST /api/v1/admin/subsites
func (h *SubsiteHandler) Create(c *gin.Context) {
	var req createSubsiteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	if req.OwnerUserID <= 0 && strings.TrimSpace(req.OwnerEmail) == "" {
		response.BadRequest(c, "owner_email or owner_user_id is required")
		return
	}
	sub, err := h.subsiteService.CreateSubsite(c.Request.Context(), service.SubsiteCreateInput{
		OwnerUserID:                  req.OwnerUserID,
		OwnerEmail:                   strings.TrimSpace(req.OwnerEmail),
		SiteName:                     req.SiteName,
		InitialDomain:                req.InitialDomain,
		RebateMode:                   req.RebateMode,
		MaxMarkupRatio:               req.MaxMarkupRatio,
		CommissionFreezeDays:         req.CommissionFreezeDays,
		DailyTransferLimit:           req.DailyTransferLimit,
		DiscountRate:                 req.DiscountRate,
		AllowStudio:                  req.AllowStudio,
		StudioEnabled:                req.StudioEnabled,
		AllowGame:                    req.AllowGame,
		GameEnabled:                  req.GameEnabled,
		SelfOperatedEnabled:          req.SelfOperatedEnabled,
		SelfOperatedBalanceFeeRate:   req.SelfOperatedBalanceFeeRate,
		SelfOperatedBonusBaseFeeRate: req.SelfOperatedBonusBaseFeeRate,
		SelfOperatedMaxAccounts:      req.SelfOperatedMaxAccounts,
		SelfOperatedMaxGroups:        req.SelfOperatedMaxGroups,
		AutoApprove:                  true,
		AdminID:                      currentAdminActorID(c),
		AdminNote:                    req.AdminNote,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, sub)
}

// Approve activates a pending subsite.
// POST /api/v1/admin/subsites/:id/approve
func (h *SubsiteHandler) Approve(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	sub, err := h.subsiteService.ApproveSubsite(c.Request.Context(), id, currentAdminActorID(c), ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, sub)
}

// Suspend suspends an active subsite with a required reason.
// POST /api/v1/admin/subsites/:id/suspend
func (h *SubsiteHandler) Suspend(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req subsiteReasonRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = strings.TrimSpace(req.Note)
	}
	sub, err := h.subsiteService.SuspendSubsite(c.Request.Context(), id, currentAdminActorID(c), reason, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, sub)
}

// Resume restores a suspended subsite to active.
// POST /api/v1/admin/subsites/:id/resume
func (h *SubsiteHandler) Resume(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req subsiteReasonRequest
	_ = c.ShouldBindJSON(&req)
	note := strings.TrimSpace(req.Note)
	if note == "" {
		note = strings.TrimSpace(req.Reason)
	}
	sub, err := h.subsiteService.ResumeSubsite(c.Request.Context(), id, currentAdminActorID(c), note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, sub)
}

// Close permanently closes a subsite.
// POST /api/v1/admin/subsites/:id/close
func (h *SubsiteHandler) Close(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req subsiteReasonRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = strings.TrimSpace(req.Note)
	}
	sub, err := h.subsiteService.CloseSubsite(c.Request.Context(), id, currentAdminActorID(c), reason, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, sub)
}

// UpdatePolicy updates subsite operating policy thresholds.
// PUT /api/v1/admin/subsites/:id/policy
func (h *SubsiteHandler) UpdatePolicy(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req updateSubsitePolicyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	sub, err := h.subsiteService.AdminUpdateSubsitePolicy(c.Request.Context(), id, currentAdminActorID(c), service.SubsitePolicyUpdateInput{
		SiteName:                          req.SiteName,
		RebateMode:                        req.RebateMode,
		MaxMarkupRatio:                    req.MaxMarkupRatio,
		CommissionFreezeDays:              req.CommissionFreezeDays,
		DailyTransferLimit:                req.DailyTransferLimit,
		DiscountRate:                      req.DiscountRate,
		AllowStudio:                       req.AllowStudio,
		StudioEnabled:                     req.StudioEnabled,
		AllowGame:                         req.AllowGame,
		GameEnabled:                       req.GameEnabled,
		SelfOperatedEnabled:               req.SelfOperatedEnabled,
		SelfOperatedBalanceFeeRate:        req.SelfOperatedBalanceFeeRate,
		ClearSelfOperatedBalanceFeeRate:   req.ClearSelfOperatedBalanceFeeRate,
		SelfOperatedBonusBaseFeeRate:      req.SelfOperatedBonusBaseFeeRate,
		ClearSelfOperatedBonusBaseFeeRate: req.ClearSelfOperatedBonusBaseFeeRate,
		SelfOperatedMaxAccounts:           req.SelfOperatedMaxAccounts,
		SelfOperatedMaxGroups:             req.SelfOperatedMaxGroups,
		AdminNote:                         req.AdminNote,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, sub)
}

// ListDomains returns domains bound to a subsite.
// GET /api/v1/admin/subsites/:id/domains
func (h *SubsiteHandler) ListDomains(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	domains, err := h.subsiteService.ListSubsiteDomains(c.Request.Context(), id)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, domains)
}

// ActivateDomain activates a DNS-verified domain.
// POST /api/v1/admin/subsites/:id/domains/:domain_id/activate
func (h *SubsiteHandler) ActivateDomain(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	domainID, ok := parseSubsiteIDParam(c, "domain_id")
	if !ok {
		return
	}
	dom, err := h.subsiteService.AdminActivateDomain(c.Request.Context(), id, domainID, currentAdminActorID(c), ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, dom)
}

// DisableDomain disables an active domain.
// POST /api/v1/admin/subsites/:id/domains/:domain_id/disable
func (h *SubsiteHandler) DisableDomain(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	domainID, ok := parseSubsiteIDParam(c, "domain_id")
	if !ok {
		return
	}
	dom, err := h.subsiteService.AdminDisableDomain(c.Request.Context(), id, domainID, currentAdminActorID(c), ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, dom)
}

// DeleteDomain deletes a subsite domain.
// DELETE /api/v1/admin/subsites/:id/domains/:domain_id
func (h *SubsiteHandler) DeleteDomain(c *gin.Context) {
	id, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	domainID, ok := parseSubsiteIDParam(c, "domain_id")
	if !ok {
		return
	}
	if err := h.subsiteService.AdminDeleteDomain(c.Request.Context(), id, domainID, currentAdminActorID(c), ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// ListApplications lists self-service subsite applications.
// GET /api/v1/admin/subsites/applications
func (h *SubsiteHandler) ListApplications(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListApplications(c.Request.Context(), service.SubsiteApplicationFilter{
		Status: strings.TrimSpace(c.Query("status")),
		Search: strings.TrimSpace(c.Query("search")),
		Params: pagination.PaginationParams{
			Page:     page,
			PageSize: pageSize,
		},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// ApproveApplication approves a pending self-service subsite application.
// POST /api/v1/admin/subsites/applications/:app_id/approve
func (h *SubsiteHandler) ApproveApplication(c *gin.Context) {
	appID, ok := parseSubsiteIDParam(c, "app_id")
	if !ok {
		return
	}
	var req subsiteReasonRequest
	_ = c.ShouldBindJSON(&req)
	note := strings.TrimSpace(req.Note)
	if note == "" {
		note = strings.TrimSpace(req.Reason)
	}
	app, sub, err := h.subsiteService.ApproveApplication(c.Request.Context(), appID, currentAdminActorID(c), note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"application": app,
		"subsite":     sub,
	})
}

// RejectApplication rejects a pending self-service subsite application and refunds any paid balance fee.
// POST /api/v1/admin/subsites/applications/:app_id/reject
func (h *SubsiteHandler) RejectApplication(c *gin.Context) {
	appID, ok := parseSubsiteIDParam(c, "app_id")
	if !ok {
		return
	}
	var req subsiteReasonRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	note := strings.TrimSpace(req.Note)
	if note == "" {
		note = strings.TrimSpace(req.Reason)
	}
	app, err := h.subsiteService.RejectApplication(c.Request.Context(), appID, currentAdminActorID(c), note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, app)
}

// ListAuditLogs lists subsite audit logs across subsites or filtered by subsite_id.
// GET /api/v1/admin/subsites/audit-logs
func (h *SubsiteHandler) ListAuditLogs(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	var subsiteID int64
	if raw := strings.TrimSpace(c.Query("subsite_id")); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			response.BadRequest(c, "Invalid subsite_id")
			return
		}
		subsiteID = parsed
	}
	items, pg, err := h.subsiteService.ListAuditLogs(c.Request.Context(), service.SubsiteAuditFilter{
		SubsiteID: subsiteID,
		Action:    strings.TrimSpace(c.Query("action")),
		Params: pagination.PaginationParams{
			Page:     page,
			PageSize: pageSize,
		},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

type updateGroupDistributionRequest struct {
	SubsiteDistributable     bool     `json:"subsite_distributable"`
	SubsiteMinRateMultiplier *float64 `json:"subsite_min_rate_multiplier"`
}

type batchUpdateGroupDistributionRequest struct {
	Items []service.BatchGroupDistributionInput `json:"items"`
}

// ListDistributableGroups lists standard platform groups and their subsite distribution base rates.
// GET /api/v1/admin/subsites/distributable-groups
func (h *SubsiteHandler) ListDistributableGroups(c *gin.Context) {
	items, err := h.subsiteService.ListAdminDistributableGroups(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// UpdateGroupDistribution toggles subsite distribution and optional L0 floor multiplier on a group.
// PUT /api/v1/admin/subsites/distributable-groups/:group_id
func (h *SubsiteHandler) UpdateGroupDistribution(c *gin.Context) {
	groupID, ok := parseSubsiteIDParam(c, "group_id")
	if !ok {
		return
	}
	var req updateGroupDistributionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.subsiteService.AdminUpdateGroupDistribution(
		c.Request.Context(),
		groupID,
		currentAdminActorID(c),
		req.SubsiteDistributable,
		req.SubsiteMinRateMultiplier,
		ip.GetClientIP(c),
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

// BatchUpdateGroupDistribution updates subsite distribution and floor multipliers for multiple groups.
// POST /api/v1/admin/subsites/distributable-groups/batch
func (h *SubsiteHandler) BatchUpdateGroupDistribution(c *gin.Context) {
	var req batchUpdateGroupDistributionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	items, err := h.subsiteService.AdminBatchUpdateGroupDistribution(
		c.Request.Context(),
		currentAdminActorID(c),
		req.Items,
		ip.GetClientIP(c),
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// ListCommissionLedger lists commission ledger rows for a specific subsite.
// GET /api/v1/admin/subsites/:id/commission-ledger
func (h *SubsiteHandler) ListCommissionLedger(c *gin.Context) {
	subsiteID, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListCommissionLedger(c.Request.Context(), service.SubsiteCommissionLedgerFilter{
		SubsiteID:  subsiteID,
		SourceType: strings.TrimSpace(c.Query("source_type")),
		Status:     strings.TrimSpace(c.Query("status")),
		Search:     strings.TrimSpace(c.Query("search")),
		Params: pagination.PaginationParams{
			Page:     page,
			PageSize: pageSize,
		},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

type thawSubsiteCommissionsRequest struct {
	Force bool   `json:"force"`
	Note  string `json:"note"`
}

// ThawCommissions releases frozen commissions for a subsite.
// When payload sets {"force": true}, super-admin can immediately thaw all frozen entries
// including immature ones (still strictly capped by current wallet frozen_commission).
// POST /api/v1/admin/subsites/:id/thaw
func (h *SubsiteHandler) ThawCommissions(c *gin.Context) {
	subsiteID, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req thawSubsiteCommissionsRequest
	if c.Request.Body != nil && c.Request.ContentLength != 0 {
		if err := c.ShouldBindJSON(&req); err != nil && !errors.Is(err, io.EOF) {
			response.BadRequest(c, "Invalid thaw payload: "+err.Error())
			return
		}
	}
	cnt, amt, err := h.subsiteService.AdminThawSubsiteCommissions(c.Request.Context(), subsiteID, currentAdminActorID(c), req.Force, req.Note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"thawed_count":  cnt,
		"thawed_amount": amt,
		"force":         req.Force,
	})
}

type adjustSubsiteWalletRequest struct {
	Action string  `json:"action" binding:"required"`
	Amount float64 `json:"amount" binding:"required"`
	Note   string  `json:"note" binding:"required"`
}

// AdjustWallet applies an audited super-admin wallet adjustment to a subsite wallet.
// POST /api/v1/admin/subsites/:id/wallet-adjust
func (h *SubsiteHandler) AdjustWallet(c *gin.Context) {
	subsiteID, ok := parseSubsiteIDParam(c, "id")
	if !ok {
		return
	}
	var req adjustSubsiteWalletRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid wallet adjustment payload: "+err.Error())
		return
	}
	idemKey := strings.TrimSpace(c.GetHeader("X-Idempotency-Key"))
	if idemKey == "" {
		idemKey = strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	}
	ctx := service.WithSubsiteIdempotencyKey(c.Request.Context(), idemKey)
	wallet, err := h.subsiteService.AdminAdjustSubsiteWallet(ctx, subsiteID, currentAdminActorID(c), service.SubsiteWalletAdjustInput{
		Action: req.Action,
		Amount: req.Amount,
		Note:   req.Note,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, wallet)
}

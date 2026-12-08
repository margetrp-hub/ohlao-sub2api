package handler

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// SubsiteAdminHandler handles Subsite Owner Workspace endpoints (/api/v1/subsite-admin/*).
type SubsiteAdminHandler struct {
	subsiteService *service.SubsiteService
}

func NewSubsiteAdminHandler(subsiteService *service.SubsiteService) *SubsiteAdminHandler {
	return &SubsiteAdminHandler{subsiteService: subsiteService}
}

type updateSubsiteBrandingRequest struct {
	SiteName              *string  `json:"site_name"`
	SiteSubtitle          *string  `json:"site_subtitle"`
	LogoURL               *string  `json:"logo_url"`
	ContactURL            *string  `json:"contact_url"`
	FooterText            *string  `json:"footer_text"`
	HomeTheme             *string  `json:"home_theme"`
	HomeCustomURL         *string  `json:"home_custom_url"`
	DefaultThemePalette   *string  `json:"default_theme_palette"`
	DefaultThemeMode      *string  `json:"default_theme_mode"`
	TicketMinBalance      *float64 `json:"ticket_min_balance"`
	ModelPlazaDescription *string  `json:"model_plaza_description"`
	ShowMainAnnouncements *bool    `json:"show_main_announcements"`
	StudioEnabled         *bool    `json:"studio_enabled"`
	GameEnabled           *bool    `json:"game_enabled"`
}

type addSubsiteDomainRequest struct {
	Domain string `json:"domain" binding:"required"`
}

func requireOwnedSubsiteContext(c *gin.Context) (*service.Subsite, int64, bool) {
	subsite, ok := middleware2.GetOwnedSubsiteFromContext(c)
	if !ok || subsite == nil {
		response.Forbidden(c, "Subsite owner access required")
		return nil, 0, false
	}
	actorID := subsite.OwnerUserID
	if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
		actorID = subject.UserID
	}
	return subsite, actorID, true
}

func parseSubsiteDomainIDParam(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid domain id")
		return 0, false
	}
	return id, true
}

// GetOverview returns the owner's subsite workspace summary, wallet, domains, and CNAME target.
// GET /api/v1/subsite-admin/overview
func (h *SubsiteAdminHandler) GetOverview(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	overview, err := h.subsiteService.GetOwnerOverview(c.Request.Context(), subsite)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, overview)
}

// UpdateBranding updates whitelabel brand properties for the owner's subsite.
// PUT /api/v1/subsite-admin/brand
func (h *SubsiteAdminHandler) UpdateBranding(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req updateSubsiteBrandingRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid branding request: "+err.Error())
		return
	}
	updated, err := h.subsiteService.UpdateOwnerBranding(c.Request.Context(), subsite, actorID, service.SubsiteBrandUpdateInput{
		SiteName:              req.SiteName,
		SiteSubtitle:          req.SiteSubtitle,
		LogoURL:               req.LogoURL,
		ContactURL:            req.ContactURL,
		FooterText:            req.FooterText,
		HomeTheme:             req.HomeTheme,
		HomeCustomURL:         req.HomeCustomURL,
		DefaultThemePalette:   req.DefaultThemePalette,
		DefaultThemeMode:      req.DefaultThemeMode,
		TicketMinBalance:      req.TicketMinBalance,
		ModelPlazaDescription: req.ModelPlazaDescription,
		ShowMainAnnouncements: req.ShowMainAnnouncements,
		StudioEnabled:         req.StudioEnabled,
		GameEnabled:           req.GameEnabled,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// AddDomain registers a new custom domain for the subsite.
// POST /api/v1/subsite-admin/domains
func (h *SubsiteAdminHandler) AddDomain(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req addSubsiteDomainRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid domain request: "+err.Error())
		return
	}
	dom, err := h.subsiteService.AddOwnerDomain(c.Request.Context(), subsite, actorID, req.Domain, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, dom)
}

// VerifyDomainDNS verifies DNS ownership: TXT (_ohlao-verify.<domain>) is mandatory and the domain
// must route to the platform via CNAME or A/AAAA records; activates the domain if permitted.
// POST /api/v1/subsite-admin/domains/:id/verify-dns
func (h *SubsiteAdminHandler) VerifyDomainDNS(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	domainID, ok := parseSubsiteDomainIDParam(c)
	if !ok {
		return
	}
	dom, result, err := h.subsiteService.VerifyOwnerDomainDNS(c.Request.Context(), subsite, domainID, actorID, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	verified := dom != nil && dom.DNSVerifiedAt != nil
	payload := gin.H{
		"domain":   dom,
		"verified": verified,
		"method":   "",
	}
	if result != nil {
		payload["method"] = result.Method
		payload["txt_verified"] = result.TXTVerified
		payload["txt_host"] = result.TXTHost
		payload["txt_value"] = result.TXTValue
		payload["routing_matched"] = result.RoutingMatched
		payload["routing_method"] = result.RoutingMethod
		payload["resolved_target"] = result.ResolvedTarget
		payload["cname_target"] = result.CnameTarget
	}
	response.Success(c, payload)
}

// CheckDomainCNAME performs live DNS CNAME/A resolution check for the domain.
// POST /api/v1/subsite-admin/domains/:id/check-cname
func (h *SubsiteAdminHandler) CheckDomainCNAME(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	domainID, ok := parseSubsiteDomainIDParam(c)
	if !ok {
		return
	}
	res, err := h.subsiteService.CheckOwnerDomainCNAME(c.Request.Context(), subsite, domainID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

// CheckDomainHTTPS probes live HTTPS availability for the bound custom domain.
// POST /api/v1/subsite-admin/domains/:id/check-https
func (h *SubsiteAdminHandler) CheckDomainHTTPS(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	domainID, ok := parseSubsiteDomainIDParam(c)
	if !ok {
		return
	}
	res, err := h.subsiteService.CheckOwnerDomainHTTPS(c.Request.Context(), subsite, domainID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

// SetPrimaryDomain sets a custom domain as the subsite's primary domain.
// POST /api/v1/subsite-admin/domains/:id/primary
func (h *SubsiteAdminHandler) SetPrimaryDomain(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	domainID, ok := parseSubsiteDomainIDParam(c)
	if !ok {
		return
	}
	dom, err := h.subsiteService.SetPrimaryOwnerDomain(c.Request.Context(), subsite, domainID, actorID, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, dom)
}

// DeleteDomain removes an owner's domain.
// DELETE /api/v1/subsite-admin/domains/:id
func (h *SubsiteAdminHandler) DeleteDomain(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	domainID, ok := parseSubsiteDomainIDParam(c)
	if !ok {
		return
	}
	if err := h.subsiteService.DeleteOwnerDomain(c.Request.Context(), subsite, domainID, actorID, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// ListAuditLogs lists audit logs strictly scoped to the owner's subsite.
// GET /api/v1/subsite-admin/audit-logs
func (h *SubsiteAdminHandler) ListAuditLogs(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListAuditLogs(c.Request.Context(), service.SubsiteAuditFilter{
		SubsiteID: subsite.ID,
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

type updateSubsiteUserStatusRequest struct {
	Status string `json:"status" binding:"required"`
}

type setSubsiteUserGroupRateRequest struct {
	RateMultiplier float64 `json:"rate_multiplier" binding:"required"`
}

type transferCommissionRequest struct {
	Amount float64 `json:"amount" binding:"required"`
	Note   string  `json:"note"`
}

type upsertSubsiteAnnouncementRequest struct {
	Title      string     `json:"title" binding:"required"`
	Content    string     `json:"content" binding:"required"`
	Status     string     `json:"status"`
	NotifyMode string     `json:"notify_mode"`
	StartsAt   *time.Time `json:"starts_at"`
	EndsAt     *time.Time `json:"ends_at"`
}

type issueSubsiteRedeemCodesRequest struct {
	Count         int     `json:"count" binding:"required"`
	Value         float64 `json:"value" binding:"required"`
	FundingSource string  `json:"funding_source" binding:"required"`
	ExpiresInDays int     `json:"expires_in_days"`
	Notes         string  `json:"notes"`
}

func parsePositiveParam(c *gin.Context, name string) (int64, bool) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param(name)), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid "+name)
		return 0, false
	}
	return id, true
}

// ListGroups returns distributable groups and this subsite's L1 rate & whitelabel overrides.
// GET /api/v1/subsite-admin/groups
func (h *SubsiteAdminHandler) ListGroups(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	items, err := h.subsiteService.ListOwnerGroups(c.Request.Context(), subsite)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// UpsertGroup updates L1 rate multiplier and whitelabel presentation for a distributable group.
// PUT /api/v1/subsite-admin/groups/:group_id
func (h *SubsiteAdminHandler) UpsertGroup(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	groupID, ok := parsePositiveParam(c, "group_id")
	if !ok {
		return
	}
	var req service.SubsiteGroupConfigUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid group config: "+err.Error())
		return
	}
	item, err := h.subsiteService.UpsertOwnerGroupConfig(c.Request.Context(), subsite, actorID, groupID, req, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

type batchUpsertOwnerGroupsRequest struct {
	Items []service.BatchSubsiteGroupConfigInput `json:"items"`
}

// BatchUpsertGroups updates multiple distributable group configs for the owner's subsite.
// POST /api/v1/subsite-admin/groups/batch
func (h *SubsiteAdminHandler) BatchUpsertGroups(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req batchUpsertOwnerGroupsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid batch group config: "+err.Error())
		return
	}
	items, err := h.subsiteService.BatchUpsertOwnerGroupConfigs(c.Request.Context(), subsite, actorID, req.Items, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// ListUsers lists downstream users registered under the owner's subsite.
// GET /api/v1/subsite-admin/users
func (h *SubsiteAdminHandler) ListUsers(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListOwnerUsers(
		c.Request.Context(),
		subsite,
		strings.TrimSpace(c.Query("search")),
		strings.TrimSpace(c.Query("status")),
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// UpdateUserStatus activates or disables a downstream user strictly scoped to this subsite.
// PUT /api/v1/subsite-admin/users/:id/status
func (h *SubsiteAdminHandler) UpdateUserStatus(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	targetUserID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	var req updateSubsiteUserStatusRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid status request: "+err.Error())
		return
	}
	if err := h.subsiteService.UpdateOwnerUserStatus(c.Request.Context(), subsite, actorID, targetUserID, req.Status, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"updated": true})
}

// ListUserGroupRates returns L2 per-user custom group rates for a downstream user.
// GET /api/v1/subsite-admin/users/:id/group-rates
func (h *SubsiteAdminHandler) ListUserGroupRates(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	targetUserID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	items, err := h.subsiteService.ListOwnerUserGroupRates(c.Request.Context(), subsite, targetUserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// SetUserGroupRate sets an L2 per-user group rate multiplier bounded by [L0, L0 * max_markup_ratio].
// PUT /api/v1/subsite-admin/users/:id/group-rates/:group_id
func (h *SubsiteAdminHandler) SetUserGroupRate(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	targetUserID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	groupID, ok := parsePositiveParam(c, "group_id")
	if !ok {
		return
	}
	var req setSubsiteUserGroupRateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid rate request: "+err.Error())
		return
	}
	if err := h.subsiteService.SetOwnerUserGroupRate(c.Request.Context(), subsite, actorID, targetUserID, groupID, req.RateMultiplier, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"updated": true})
}

// DeleteUserGroupRate removes an L2 override so the user falls back to L1 subsite pricing.
// DELETE /api/v1/subsite-admin/users/:id/group-rates/:group_id
func (h *SubsiteAdminHandler) DeleteUserGroupRate(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	targetUserID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	groupID, ok := parsePositiveParam(c, "group_id")
	if !ok {
		return
	}
	if err := h.subsiteService.DeleteOwnerUserGroupRate(c.Request.Context(), subsite, actorID, targetUserID, groupID, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// ListCommissionLedger lists commission ledger records scoped to the owner's subsite.
// GET /api/v1/subsite-admin/commission-ledger
func (h *SubsiteAdminHandler) ListCommissionLedger(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListCommissionLedger(c.Request.Context(), service.SubsiteCommissionLedgerFilter{
		SubsiteID:  subsite.ID,
		SourceType: strings.TrimSpace(c.Query("source_type")),
		Status:     strings.TrimSpace(c.Query("status")),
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

// ThawDueCommissions releases any matured frozen commissions for the owner's subsite.
// POST /api/v1/subsite-admin/commission/thaw
func (h *SubsiteAdminHandler) ThawDueCommissions(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	cnt, amt, err := h.subsiteService.ThawOwnerDueCommissions(c.Request.Context(), subsite, actorID, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"thawed_count":  cnt,
		"thawed_amount": amt,
	})
}

// TransferCommissionToBalance transfers available subsite commission into the owner's main-site balance.
// POST /api/v1/subsite-admin/commission/transfer-to-balance
func (h *SubsiteAdminHandler) TransferCommissionToBalance(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req transferCommissionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid transfer request: "+err.Error())
		return
	}
	ctx := subsiteContextWithIdempotencyKey(c)
	wallet, newBalance, err := h.subsiteService.TransferCommissionToBalance(ctx, subsite, actorID, req.Amount, req.Note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"wallet":           wallet,
		"new_user_balance": newBalance,
	})
}

// GetUsageSummary returns daily aggregated subsite revenue & usage rows.
// GET /api/v1/subsite-admin/usage-summary
func (h *SubsiteAdminHandler) GetUsageSummary(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	days := 14
	if raw := strings.TrimSpace(c.Query("days")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			days = parsed
		}
	}
	items, err := h.subsiteService.ListOwnerUsageDaily(c.Request.Context(), subsite, days)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

// ListAnnouncements lists subsite-private announcements.
// GET /api/v1/subsite-admin/announcements
func (h *SubsiteAdminHandler) ListAnnouncements(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListSubsiteAnnouncements(
		c.Request.Context(),
		subsite.ID,
		strings.TrimSpace(c.Query("status")),
		strings.TrimSpace(c.Query("search")),
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// CreateAnnouncement creates a subsite-private announcement.
// POST /api/v1/subsite-admin/announcements
func (h *SubsiteAdminHandler) CreateAnnouncement(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req upsertSubsiteAnnouncementRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid announcement payload: "+err.Error())
		return
	}
	created, err := h.subsiteService.CreateSubsiteAnnouncement(c.Request.Context(), subsite, actorID, service.SubsiteAnnouncementInput{
		Title:      req.Title,
		Content:    req.Content,
		Status:     req.Status,
		NotifyMode: req.NotifyMode,
		StartsAt:   req.StartsAt,
		EndsAt:     req.EndsAt,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, created)
}

// UpdateAnnouncement updates a subsite-private announcement.
// PUT /api/v1/subsite-admin/announcements/:id
func (h *SubsiteAdminHandler) UpdateAnnouncement(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	announcementID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	var req upsertSubsiteAnnouncementRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid announcement payload: "+err.Error())
		return
	}
	updated, err := h.subsiteService.UpdateSubsiteAnnouncement(c.Request.Context(), subsite, actorID, announcementID, service.SubsiteAnnouncementInput{
		Title:      req.Title,
		Content:    req.Content,
		Status:     req.Status,
		NotifyMode: req.NotifyMode,
		StartsAt:   req.StartsAt,
		EndsAt:     req.EndsAt,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// DeleteAnnouncement deletes a subsite-private announcement.
// DELETE /api/v1/subsite-admin/announcements/:id
func (h *SubsiteAdminHandler) DeleteAnnouncement(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	announcementID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	if err := h.subsiteService.DeleteSubsiteAnnouncement(c.Request.Context(), subsite, actorID, announcementID, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// ListRedeemCodes lists subsite-scoped redeem codes with summary metrics.
// GET /api/v1/subsite-admin/redeem-codes
func (h *SubsiteAdminHandler) ListRedeemCodes(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, summary, pg, err := h.subsiteService.ListSubsiteRedeemCodes(
		c.Request.Context(),
		subsite.ID,
		strings.TrimSpace(c.Query("status")),
		strings.TrimSpace(c.Query("search")),
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"items":     items,
		"summary":   summary,
		"total":     pg.Total,
		"page":      pg.Page,
		"page_size": pg.PageSize,
		"pages":     pg.Pages,
	})
}

// IssueRedeemCodes mints subsite-exclusive balance redeem codes backed by wallet or owner balance.
// POST /api/v1/subsite-admin/redeem-codes
func (h *SubsiteAdminHandler) IssueRedeemCodes(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req issueSubsiteRedeemCodesRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid redeem issue payload: "+err.Error())
		return
	}
	ctx := subsiteContextWithIdempotencyKey(c)
	res, err := h.subsiteService.IssueSubsiteRedeemCodes(ctx, subsite, actorID, service.SubsiteRedeemIssueInput{
		Count:         req.Count,
		Value:         req.Value,
		FundingSource: req.FundingSource,
		ExpiresInDays: req.ExpiresInDays,
		Notes:         req.Notes,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

// RevokeRedeemCode disables an unused subsite redeem code and refunds its original funding source.
// POST /api/v1/subsite-admin/redeem-codes/:id/revoke
func (h *SubsiteAdminHandler) RevokeRedeemCode(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	codeID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	item, wallet, fundingSource, err := h.subsiteService.RevokeSubsiteRedeemCode(c.Request.Context(), subsite, actorID, codeID, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"code":           item,
		"wallet":         wallet,
		"funding_source": fundingSource,
	})
}

// ListOrders lists downstream payment orders attributed to the subsite.
// GET /api/v1/subsite-admin/orders
func (h *SubsiteAdminHandler) ListOrders(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.subsiteService.ListSubsiteOrders(
		c.Request.Context(),
		subsite.ID,
		strings.TrimSpace(c.Query("status")),
		strings.TrimSpace(c.Query("search")),
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// TransferBalanceToUser transfers available commission directly to a downstream subsite user's balance.
// POST /api/v1/subsite-admin/users/:id/transfer-balance
func (h *SubsiteAdminHandler) TransferBalanceToUser(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	targetUserID, ok := parsePositiveParam(c, "id")
	if !ok {
		return
	}
	var req transferCommissionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid transfer request: "+err.Error())
		return
	}
	ctx := subsiteContextWithIdempotencyKey(c)
	wallet, newTargetBalance, err := h.subsiteService.TransferCommissionToSubUser(ctx, subsite, actorID, targetUserID, req.Amount, req.Note, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"wallet":             wallet,
		"new_target_balance": newTargetBalance,
	})
}

func subsiteContextWithIdempotencyKey(c *gin.Context) context.Context {
	ctx := c.Request.Context()
	key := strings.TrimSpace(c.GetHeader("X-Idempotency-Key"))
	if key == "" {
		key = strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	}
	return service.WithSubsiteIdempotencyKey(ctx, key)
}

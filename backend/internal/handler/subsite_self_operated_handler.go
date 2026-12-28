package handler

import (
	"bytes"
	"encoding/json"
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

// SubsiteSelfOperatedHandler 提供分站自营、零成本赠金、用户赠金钱包与超管自营监管接口。
type SubsiteSelfOperatedHandler struct {
	service    *service.SubsiteSelfOperatedService
	subsiteSvc *service.SubsiteService
}

func NewSubsiteSelfOperatedHandler(svc *service.SubsiteSelfOperatedService, subsiteSvc *service.SubsiteService) *SubsiteSelfOperatedHandler {
	return &SubsiteSelfOperatedHandler{
		service:    svc,
		subsiteSvc: subsiteSvc,
	}
}

// --- Owner Endpoints (/api/v1/subsite-admin/self-operated/*) ---

func (h *SubsiteSelfOperatedHandler) GetOwnerOverview(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	res, err := h.service.GetOwnerOverview(c.Request.Context(), subsite)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

func (h *SubsiteSelfOperatedHandler) ListOwnerAccounts(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.service.ListOwnerAccounts(
		c.Request.Context(),
		subsite,
		strings.TrimSpace(c.Query("platform")),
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

func (h *SubsiteSelfOperatedHandler) CreateOwnerAccount(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req service.SubsiteSelfOperatedAccountCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.service.CreateOwnerAccount(c.Request.Context(), subsite, actorID, req, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, item)
}

func (h *SubsiteSelfOperatedHandler) UpdateOwnerAccount(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	accountID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req service.SubsiteSelfOperatedAccountUpdateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.service.UpdateOwnerAccount(c.Request.Context(), subsite, actorID, accountID, req, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

func (h *SubsiteSelfOperatedHandler) DeleteOwnerAccount(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	accountID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	if err := h.service.DeleteOwnerAccount(c.Request.Context(), subsite, actorID, accountID, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

func (h *SubsiteSelfOperatedHandler) ListOwnerGroups(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	items, err := h.service.ListOwnerGroups(c.Request.Context(), subsite)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

func (h *SubsiteSelfOperatedHandler) CreateOwnerGroup(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req service.SubsiteSelfOperatedGroupCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.service.CreateOwnerGroup(c.Request.Context(), subsite, actorID, req, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, item)
}

type optionalNullableFloat64 struct {
	Set   bool
	Value *float64
}

func (o *optionalNullableFloat64) UnmarshalJSON(data []byte) error {
	o.Set = true
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		o.Value = nil
		return nil
	}
	var v float64
	if err := json.Unmarshal(trimmed, &v); err != nil {
		return err
	}
	o.Value = &v
	return nil
}

type updateSelfOperatedGroupRequest struct {
	Name                    *string                 `json:"name"`
	Description             *string                 `json:"description"`
	Status                  *string                 `json:"status"`
	RateMultiplier          *float64                `json:"rate_multiplier"`
	SearchPricePer1k        optionalNullableFloat64 `json:"search_price_per_1k"`
	SelfOperatedFundingMode *string                 `json:"self_operated_funding_mode"`
	SortOrder               *int                    `json:"sort_order"`
	AccountIDs              *[]int64                `json:"account_ids"`
}

func (h *SubsiteSelfOperatedHandler) UpdateOwnerGroup(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	groupID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req updateSelfOperatedGroupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.service.UpdateOwnerGroup(c.Request.Context(), subsite, actorID, groupID, service.SubsiteSelfOperatedGroupUpdateInput{
		Name:                    req.Name,
		Description:             req.Description,
		Status:                  req.Status,
		RateMultiplier:          req.RateMultiplier,
		SearchPricePer1k:        req.SearchPricePer1k.Value,
		SearchPricePer1kSet:     req.SearchPricePer1k.Set,
		SelfOperatedFundingMode: req.SelfOperatedFundingMode,
		SortOrder:               req.SortOrder,
		AccountIDs:              req.AccountIDs,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

func (h *SubsiteSelfOperatedHandler) DeleteOwnerGroup(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	groupID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	if err := h.service.DeleteOwnerGroup(c.Request.Context(), subsite, actorID, groupID, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

type bindSelfOperatedGroupAccountsRequest struct {
	AccountIDs []int64 `json:"account_ids"`
}

func (h *SubsiteSelfOperatedHandler) BindOwnerGroupAccounts(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	groupID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req bindSelfOperatedGroupAccountsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	item, err := h.service.BindOwnerGroupAccounts(c.Request.Context(), subsite, actorID, groupID, req.AccountIDs, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

type issueSubsiteBonusCodesRequest struct {
	Count         int     `json:"count" binding:"required"`
	AmountPerCode float64 `json:"amount_per_code" binding:"required"`
	ExpiresAt     *string `json:"expires_at"`
	Notes         string  `json:"notes"`
}

func (h *SubsiteSelfOperatedHandler) ListOwnerBonusCodes(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, summary, pg, err := h.service.ListBonusRedeemCodes(
		c.Request.Context(),
		subsite,
		strings.TrimSpace(c.Query("status")),
		strings.TrimSpace(c.Query("search")),
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"items":   items,
		"summary": summary,
		"total":   pg.Total,
		"page":    pg.Page,
		"pages":   pg.Pages,
	})
}

func (h *SubsiteSelfOperatedHandler) IssueOwnerBonusCodes(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	var req issueSubsiteBonusCodesRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	var exp *time.Time
	if req.ExpiresAt != nil && strings.TrimSpace(*req.ExpiresAt) != "" {
		parsed, pErr := time.Parse(time.RFC3339, strings.TrimSpace(*req.ExpiresAt))
		if pErr != nil {
			response.BadRequest(c, "Invalid expires_at RFC3339 format")
			return
		}
		exp = &parsed
	}
	items, err := h.service.IssueBonusRedeemCodes(c.Request.Context(), subsite, actorID, service.SubsiteBonusRedeemCodeIssueInput{
		Count:         req.Count,
		AmountPerCode: req.AmountPerCode,
		ExpiresAt:     exp,
		Notes:         req.Notes,
	}, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, items)
}

func (h *SubsiteSelfOperatedHandler) RevokeOwnerBonusCode(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	codeID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	item, err := h.service.RevokeBonusRedeemCode(c.Request.Context(), subsite, actorID, codeID, ip.GetClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, item)
}

// --- Downstream User Endpoints (/api/v1/user/subsite-bonus/*) ---

func (h *SubsiteSelfOperatedHandler) ListMyBonusWallets(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	items, err := h.service.ListUserBonusWallets(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, items)
}

func (h *SubsiteSelfOperatedHandler) ListMyBonusLedger(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	var subsiteID int64
	if raw := strings.TrimSpace(c.Query("subsite_id")); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			response.BadRequest(c, "Invalid subsite_id")
			return
		}
		subsiteID = parsed
	} else if h.subsiteSvc != nil {
		subsiteID, _ = h.subsiteSvc.GetUserSubsiteID(c.Request.Context(), subject.UserID)
	}
	if subsiteID <= 0 {
		response.Paginated(c, []service.SubsiteBonusLedgerItem{}, 0, page, pageSize)
		return
	}
	items, pg, err := h.service.ListUserBonusLedger(
		c.Request.Context(),
		subsiteID,
		subject.UserID,
		pagination.PaginationParams{Page: page, PageSize: pageSize},
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// --- Super Admin Governance Endpoints (/api/v1/admin/subsites/self-operated/*) ---

func (h *SubsiteSelfOperatedHandler) ListAdminOverview(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.service.ListAdminOverview(c.Request.Context(), service.AdminSubsiteSelfOperatedFilter{
		Search: strings.TrimSpace(c.Query("search")),
		Status: strings.TrimSpace(c.Query("status")),
		Params: pagination.PaginationParams{Page: page, PageSize: pageSize},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

type adminToggleSelfOperatedRequest struct {
	Enabled bool   `json:"enabled"`
	Reason  string `json:"reason"`
}

func (h *SubsiteSelfOperatedHandler) AdminToggleSubsite(c *gin.Context) {
	subsiteID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req adminToggleSelfOperatedRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	var adminID int64
	if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
		adminID = subject.UserID
	}
	if err := h.service.AdminSetSubsiteSelfOperatedEnabled(c.Request.Context(), subsiteID, adminID, req.Enabled, req.Reason, ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"subsite_id": subsiteID, "self_operated_enabled": req.Enabled})
}

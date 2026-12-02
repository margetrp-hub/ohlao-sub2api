package admin

import (
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// TeamHandler 处理主站超级管理员企业团队管理台接口 (/api/v1/admin/teams/*)。
type TeamHandler struct {
	teamService *service.TeamService
}

func NewTeamHandler(teamService *service.TeamService) *TeamHandler {
	return &TeamHandler{teamService: teamService}
}

type adminCreateTeamRequest struct {
	OwnerEmail      string  `json:"owner_email" binding:"required"`
	Name            string  `json:"name" binding:"required"`
	Description     string  `json:"description"`
	DiscountRate    float64 `json:"discount_rate"`
	MaxMembers      int     `json:"max_members"`
	AllowedGroupIDs []int64 `json:"allowed_group_ids"`
}

type adminUpdateTeamRequest struct {
	Status          *string  `json:"status"`
	DiscountRate    *float64 `json:"discount_rate"`
	MaxMembers      *int     `json:"max_members"`
	AllowedGroupIDs *[]int64 `json:"allowed_group_ids"`
}

type adminApproveTeamAppRequest struct {
	Note            string  `json:"note"`
	DiscountRate    float64 `json:"discount_rate"`
	MaxMembers      int     `json:"max_members"`
	AllowedGroupIDs []int64 `json:"allowed_group_ids"`
}

type adminRejectTeamAppRequest struct {
	Note string `json:"note"`
}

func parseAdminTeamPositiveID(c *gin.Context, param string) (int64, bool) {
	v, err := strconv.ParseInt(strings.TrimSpace(c.Param(param)), 10, 64)
	if err != nil || v <= 0 {
		response.BadRequest(c, "Invalid "+param)
		return 0, false
	}
	return v, true
}

// GetConfig GET /api/v1/admin/teams/config
func (h *TeamHandler) GetConfig(c *gin.Context) {
	cfg := h.teamService.ResolveSelfApplyConfig(c.Request.Context())
	response.Success(c, cfg)
}

// UpdateConfig PUT /api/v1/admin/teams/config
func (h *TeamHandler) UpdateConfig(c *gin.Context) {
	var req service.TeamSelfApplyConfig
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid config request: "+err.Error())
		return
	}
	updated, err := h.teamService.UpdateSelfApplyConfig(c.Request.Context(), req)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// ListTeams GET /api/v1/admin/teams
func (h *TeamHandler) ListTeams(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.teamService.AdminListTeams(
		c.Request.Context(),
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

// CreateTeam POST /api/v1/admin/teams
func (h *TeamHandler) CreateTeam(c *gin.Context) {
	var req adminCreateTeamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	if req.DiscountRate <= 0 {
		req.DiscountRate = 1.0
	}
	created, err := h.teamService.AdminCreateTeam(
		c.Request.Context(),
		req.OwnerEmail, req.Name, req.Description,
		req.DiscountRate, req.MaxMembers, req.AllowedGroupIDs,
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, created)
}

// UpdateTeam PUT /api/v1/admin/teams/:id
func (h *TeamHandler) UpdateTeam(c *gin.Context) {
	id, ok := parseAdminTeamPositiveID(c, "id")
	if !ok {
		return
	}
	var req adminUpdateTeamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	updated, err := h.teamService.AdminUpdateTeam(c.Request.Context(), id, req.Status, req.DiscountRate, req.MaxMembers, req.AllowedGroupIDs)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// ListApplications GET /api/v1/admin/teams/applications
func (h *TeamHandler) ListApplications(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.teamService.AdminListApplications(
		c.Request.Context(),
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

// ApproveApplication POST /api/v1/admin/teams/applications/:id/approve
func (h *TeamHandler) ApproveApplication(c *gin.Context) {
	id, ok := parseAdminTeamPositiveID(c, "id")
	if !ok {
		return
	}
	var req adminApproveTeamAppRequest
	_ = c.ShouldBindJSON(&req)
	var adminID int64
	if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok {
		adminID = subject.UserID
	}
	app, team, err := h.teamService.AdminApproveApplication(
		c.Request.Context(), id, adminID, req.Note, req.DiscountRate, req.MaxMembers, req.AllowedGroupIDs,
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"application": app, "team": team})
}

// RejectApplication POST /api/v1/admin/teams/applications/:id/reject
func (h *TeamHandler) RejectApplication(c *gin.Context) {
	id, ok := parseAdminTeamPositiveID(c, "id")
	if !ok {
		return
	}
	var req adminRejectTeamAppRequest
	_ = c.ShouldBindJSON(&req)
	var adminID int64
	if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok {
		adminID = subject.UserID
	}
	app, err := h.teamService.AdminRejectApplication(c.Request.Context(), id, adminID, req.Note)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, app)
}

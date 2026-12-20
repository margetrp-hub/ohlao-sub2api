package handler

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// TeamHandler 处理终端用户企业团队准入申请与团队工作台接口 (/api/v1/teams/*)。
type TeamHandler struct {
	teamService *service.TeamService
}

func NewTeamHandler(teamService *service.TeamService) *TeamHandler {
	return &TeamHandler{teamService: teamService}
}

type applyTeamRequest struct {
	TeamName    string `json:"team_name" binding:"required"`
	ApplyReason string `json:"apply_reason"`
}

type joinTeamRequest struct {
	InviteCode string `json:"invite_code" binding:"required"`
}

type updateTeamSettingsRequest struct {
	Name            *string  `json:"name"`
	Description     *string  `json:"description"`
	AllowedGroupIDs *[]int64 `json:"allowed_group_ids"`
}

type addTeamMemberRequest struct {
	Email        string  `json:"email" binding:"required"`
	Role         string  `json:"role"`
	DailyQuota   float64 `json:"daily_quota"`
	MonthlyQuota float64 `json:"monthly_quota"`
	Note         string  `json:"note"`
}

type updateTeamMemberRequest struct {
	Role         *string  `json:"role"`
	Status       *string  `json:"status"`
	DailyQuota   *float64 `json:"daily_quota"`
	MonthlyQuota *float64 `json:"monthly_quota"`
	Note         *string  `json:"note"`
}

type createTeamKeyRequest struct {
	MemberUserID int64  `json:"member_user_id"`
	Name         string `json:"name" binding:"required"`
	GroupID      *int64 `json:"group_id"`
}

// GetQualification GET /api/v1/teams/apply/qualification
func (h *TeamHandler) GetQualification(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	res, err := h.teamService.GetApplyQualification(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

// SubmitApplication POST /api/v1/teams/apply
func (h *TeamHandler) SubmitApplication(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	var req applyTeamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	app, team, err := h.teamService.SubmitApplication(c.Request.Context(), subject.UserID, req.TeamName, req.ApplyReason)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, gin.H{"application": app, "team": team})
}

// JoinByInviteCode POST /api/v1/teams/join
func (h *TeamHandler) JoinByInviteCode(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	var req joinTeamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	team, err := h.teamService.JoinByInviteCode(c.Request.Context(), subject.UserID, req.InviteCode)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, team)
}

// ListMyTeams GET /api/v1/teams
func (h *TeamHandler) ListMyTeams(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	items, err := h.teamService.ListMyTeams(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"items": items})
}

// ListMyInvitations GET /api/v1/teams/invitations
func (h *TeamHandler) ListMyInvitations(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	items, err := h.teamService.ListPendingInvitationsByUser(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"items": items})
}

// AcceptInvitation POST /api/v1/teams/:id/invitations/accept
func (h *TeamHandler) AcceptInvitation(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	team, err := h.teamService.AcceptInvitation(c.Request.Context(), subject.UserID, teamID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, team)
}

// DeclineInvitation POST /api/v1/teams/:id/invitations/decline
func (h *TeamHandler) DeclineInvitation(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	if err := h.teamService.DeclineInvitation(c.Request.Context(), subject.UserID, teamID); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"declined": true})
}

// GetWorkspace GET /api/v1/teams/:id
func (h *TeamHandler) GetWorkspace(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	view, err := h.teamService.GetTeamWorkspace(c.Request.Context(), subject.UserID, teamID, c.Query("period"))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, view)
}

// UpdateTeamSettings PUT /api/v1/teams/:id
func (h *TeamHandler) UpdateTeamSettings(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req updateTeamSettingsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	updated, err := h.teamService.UpdateTeamSettings(c.Request.Context(), subject.UserID, teamID, req.Name, req.Description, req.AllowedGroupIDs)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// RegenerateInviteCode POST /api/v1/teams/:id/invite-code
func (h *TeamHandler) RegenerateInviteCode(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	code, err := h.teamService.RegenerateInviteCode(c.Request.Context(), subject.UserID, teamID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"invite_code": code})
}

// AddMember POST /api/v1/teams/:id/members
func (h *TeamHandler) AddMember(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req addTeamMemberRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	member, err := h.teamService.AddMemberByEmail(c.Request.Context(), subject.UserID, teamID, req.Email, req.Role, req.DailyQuota, req.MonthlyQuota, req.Note)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, member)
}

// UpdateMember PUT /api/v1/teams/:id/members/:user_id
func (h *TeamHandler) UpdateMember(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	targetUID, ok := parsePositiveIDParam(c, "user_id")
	if !ok {
		return
	}
	var req updateTeamMemberRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	member, err := h.teamService.UpdateMember(c.Request.Context(), subject.UserID, teamID, targetUID, req.Role, req.Status, req.DailyQuota, req.MonthlyQuota, req.Note)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, member)
}

// RemoveMember DELETE /api/v1/teams/:id/members/:user_id
func (h *TeamHandler) RemoveMember(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	targetUID, ok := parsePositiveIDParam(c, "user_id")
	if !ok {
		return
	}
	if err := h.teamService.RemoveMember(c.Request.Context(), subject.UserID, teamID, targetUID); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"removed": true})
}

// CreateTeamKey POST /api/v1/teams/:id/keys
func (h *TeamHandler) CreateTeamKey(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req createTeamKeyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	tk, rawKey, err := h.teamService.CreateTeamKey(c.Request.Context(), subject.UserID, teamID, req.MemberUserID, req.Name, req.GroupID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	secretKey := ""
	if rawKey != nil {
		secretKey = rawKey.Key
	}
	response.Created(c, gin.H{"team_key": tk, "api_key": secretKey})
}

// DeleteTeamKey DELETE /api/v1/teams/:id/keys/:key_id
func (h *TeamHandler) DeleteTeamKey(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	keyID, ok := parsePositiveIDParam(c, "key_id")
	if !ok {
		return
	}
	if err := h.teamService.DeleteTeamKey(c.Request.Context(), subject.UserID, teamID, keyID); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// ExportUsageCSV GET /api/v1/teams/:id/usage/export
func (h *TeamHandler) ExportUsageCSV(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	teamID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	team, stats, period, err := h.teamService.GetTeamUsageForExport(c.Request.Context(), subject.UserID, teamID, c.Query("period"))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	var buf bytes.Buffer
	_, _ = buf.WriteString("\xEF\xBB\xBF")
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"Team", "Member Email", "Username", "Role", "Requests", "Total Tokens", "Actual Cost (USD)", "Daily Quota", "Monthly Quota"})
	for _, st := range stats {
		_ = w.Write([]string{
			sanitizeCSVCell(team.Name),
			sanitizeCSVCell(st.Email),
			sanitizeCSVCell(st.Username),
			sanitizeCSVCell(st.Role),
			fmt.Sprintf("%d", st.Requests),
			fmt.Sprintf("%d", st.TotalTokens),
			fmt.Sprintf("%.4f", st.ActualCost),
			fmt.Sprintf("%.2f", st.DailyQuota),
			fmt.Sprintf("%.2f", st.MonthlyQuota),
		})
	}
	w.Flush()
	filename := fmt.Sprintf("team-%d-usage-%s.csv", team.ID, strings.ToLower(period))
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	c.Data(http.StatusOK, "text/csv; charset=utf-8", buf.Bytes())
}

func sanitizeCSVCell(v string) string {
	if v == "" {
		return ""
	}
	switch v[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + v
	}
	return v
}

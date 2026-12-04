package handler

import (
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// GetMyIPWhitelist GET /api/v1/user/ip-whitelist
// 返回当前用户实充额度、可自动审批名额及本人白名单申请列表。
func (h *UserHandler) GetMyIPWhitelist(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	if h.settingService == nil || h.userService == nil {
		response.InternalError(c, "IP whitelist service not initialized")
		return
	}
	user, err := h.userService.GetByID(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	overview, err := h.settingService.GetUserIPWhitelistOverview(c.Request.Context(), user, middleware2.SecurityClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, overview)
}

type submitMyIPWhitelistRequest struct {
	IP   string `json:"ip"`
	Note string `json:"note"`
}

// SubmitMyIPWhitelist POST /api/v1/user/ip-whitelist
// 提交自助 IP 白名单申请，达实充配额立即自动审批生效。
func (h *UserHandler) SubmitMyIPWhitelist(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	if h.settingService == nil || h.userService == nil {
		response.InternalError(c, "IP whitelist service not initialized")
		return
	}
	var req submitMyIPWhitelistRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	user, err := h.userService.GetByID(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	entry, err := h.settingService.SubmitUserIPWhitelist(c.Request.Context(), user, strings.TrimSpace(req.IP), strings.TrimSpace(req.Note))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	overview, err := h.settingService.GetUserIPWhitelistOverview(c.Request.Context(), user, middleware2.SecurityClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"entry":    entry,
		"overview": overview,
	})
}

// DeleteMyIPWhitelist DELETE /api/v1/user/ip-whitelist/:id
// 删除或撤回本人提交的白名单 IP。
func (h *UserHandler) DeleteMyIPWhitelist(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	if h.settingService == nil || h.userService == nil {
		response.InternalError(c, "IP whitelist service not initialized")
		return
	}
	entryID := strings.TrimSpace(c.Param("id"))
	if err := h.settingService.DeleteUserIPWhitelist(c.Request.Context(), subject.UserID, entryID); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	user, err := h.userService.GetByID(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	overview, err := h.settingService.GetUserIPWhitelistOverview(c.Request.Context(), user, middleware2.SecurityClientIP(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, overview)
}

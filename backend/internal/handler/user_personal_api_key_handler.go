package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// UserPersonalAPIKeyHandler 处理用户个人 / Partner 密钥的 JWT-only 管理接口。
type UserPersonalAPIKeyHandler struct {
	service *service.UserPersonalAPIKeyService
}

// NewUserPersonalAPIKeyHandler 创建个人密钥管理器。
func NewUserPersonalAPIKeyHandler(svc *service.UserPersonalAPIKeyService) *UserPersonalAPIKeyHandler {
	return &UserPersonalAPIKeyHandler{service: svc}
}

type createPersonalAPIKeyRequest struct {
	Name        string     `json:"name" binding:"required"`
	Description string     `json:"description"`
	Scopes      []string   `json:"scopes" binding:"required"`
	AllowedIPs  []string   `json:"allowed_ips"`
	ExpiresAt   *time.Time `json:"expires_at"`
	Password    string     `json:"password" binding:"required"`
}

type updatePersonalAPIKeyRequest struct {
	Name        *string    `json:"name"`
	Description *string    `json:"description"`
	Scopes      *[]string  `json:"scopes"`
	AllowedIPs  *[]string  `json:"allowed_ips"`
	Enabled     *bool      `json:"enabled"`
	ExpiresAt   *time.Time `json:"expires_at"`
	ClearExpiry bool       `json:"clear_expiry"`
}

func requireJWTSessionSubject(c *gin.Context) (middleware2.AuthSubject, bool) {
	if middleware2.IsPersonalAPIKeyAuth(c) {
		response.Forbidden(c, "Personal API keys cannot manage personal API keys")
		return middleware2.AuthSubject{}, false
	}
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "User not authenticated")
		return middleware2.AuthSubject{}, false
	}
	return subject, true
}

func respondPersonalAPIKeyServiceError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, service.ErrPersonalAPIKeyNotFound):
		response.NotFound(c, "Personal API key not found")
	case errors.Is(err, service.ErrPersonalAPIKeyLimitExceeded):
		response.ErrorWithDetails(c, http.StatusBadRequest, "Personal API key limit exceeded", "PERSONAL_KEY_LIMIT_EXCEEDED", nil)
	case errors.Is(err, service.ErrPersonalAPIKeyInvalidScope):
		response.ErrorWithDetails(c, http.StatusBadRequest, "Invalid or empty scope selection", "PERSONAL_KEY_INVALID_SCOPE", nil)
	case errors.Is(err, service.ErrPersonalAPIKeyInvalidIP):
		response.ErrorWithDetails(c, http.StatusBadRequest, "Invalid IP or CIDR rule in allowed_ips", "PERSONAL_KEY_INVALID_IP", nil)
	case errors.Is(err, service.ErrPersonalAPIKeyInvalidInput):
		response.BadRequest(c, "Invalid personal API key parameters")
	case errors.Is(err, service.ErrPersonalAPIKeyPasswordRequired):
		response.ErrorWithDetails(c, http.StatusBadRequest, "Login password is required to create personal API key", "PERSONAL_KEY_PASSWORD_REQUIRED", nil)
	case errors.Is(err, service.ErrPersonalAPIKeyInvalidPassword):
		response.ErrorWithDetails(c, http.StatusUnauthorized, "Invalid login password", "PERSONAL_KEY_INVALID_PASSWORD", nil)
	case errors.Is(err, service.ErrPersonalAPIKeyPasswordNotSet):
		response.ErrorWithDetails(c, http.StatusBadRequest, "Please set a login password in profile security settings first", "PERSONAL_KEY_PASSWORD_NOT_SET", nil)
	default:
		response.ErrorWithDetails(c, http.StatusInternalServerError, "Failed to process personal API key request", "INTERNAL_ERROR", nil)
	}
}

// List 获取当前用户的个人 / Partner API 密钥列表。
// GET /api/v1/user/personal-keys
func (h *UserPersonalAPIKeyHandler) List(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if h == nil || h.service == nil {
		response.ErrorWithDetails(c, http.StatusServiceUnavailable, "Personal API key service is unavailable", "SERVICE_UNAVAILABLE", nil)
		return
	}
	items, err := h.service.List(c.Request.Context(), subject.UserID)
	if err != nil {
		respondPersonalAPIKeyServiceError(c, err)
		return
	}
	response.Success(c, gin.H{
		"items":          items,
		"allowed_scopes": service.AllowedPersonalAPIKeyScopes(),
	})
}

// Create 创建新的个人 / Partner API 密钥（明文仅此次返回）。
// POST /api/v1/user/personal-keys
func (h *UserPersonalAPIKeyHandler) Create(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if h == nil || h.service == nil {
		response.ErrorWithDetails(c, http.StatusServiceUnavailable, "Personal API key service is unavailable", "SERVICE_UNAVAILABLE", nil)
		return
	}
	var req createPersonalAPIKeyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}

	result, err := h.service.Create(c.Request.Context(), subject.UserID, service.UserPersonalAPIKeyCreateInput{
		Name:        req.Name,
		Description: req.Description,
		Scopes:      req.Scopes,
		AllowedIPs:  req.AllowedIPs,
		ExpiresAt:   req.ExpiresAt,
		Password:    req.Password,
	})
	if err != nil {
		respondPersonalAPIKeyServiceError(c, err)
		return
	}
	response.Success(c, result)
}

// Update 更新指定个人 / Partner API 密钥的属性。
// PATCH /api/v1/user/personal-keys/:id
func (h *UserPersonalAPIKeyHandler) Update(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if h == nil || h.service == nil {
		response.ErrorWithDetails(c, http.StatusServiceUnavailable, "Personal API key service is unavailable", "SERVICE_UNAVAILABLE", nil)
		return
	}
	keyID := strings.TrimSpace(c.Param("id"))
	if keyID == "" {
		response.BadRequest(c, "Invalid personal API key ID")
		return
	}
	var req updatePersonalAPIKeyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}

	updated, err := h.service.Update(c.Request.Context(), subject.UserID, keyID, service.UserPersonalAPIKeyUpdateInput{
		Name:        req.Name,
		Description: req.Description,
		Scopes:      req.Scopes,
		AllowedIPs:  req.AllowedIPs,
		Enabled:     req.Enabled,
		ExpiresAt:   req.ExpiresAt,
		ClearExpiry: req.ClearExpiry,
	})
	if err != nil {
		respondPersonalAPIKeyServiceError(c, err)
		return
	}
	response.Success(c, updated)
}

// Revoke 吊销指定个人 / Partner API 密钥。
// DELETE /api/v1/user/personal-keys/:id
func (h *UserPersonalAPIKeyHandler) Revoke(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if h == nil || h.service == nil {
		response.ErrorWithDetails(c, http.StatusServiceUnavailable, "Personal API key service is unavailable", "SERVICE_UNAVAILABLE", nil)
		return
	}
	keyID := strings.TrimSpace(c.Param("id"))
	if keyID == "" {
		response.BadRequest(c, "Invalid personal API key ID")
		return
	}
	if err := h.service.Revoke(c.Request.Context(), subject.UserID, keyID); err != nil {
		respondPersonalAPIKeyServiceError(c, err)
		return
	}
	response.Success(c, gin.H{"revoked": true})
}

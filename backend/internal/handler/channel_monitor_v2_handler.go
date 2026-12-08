package handler

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type ChannelMonitorV2Handler struct {
	service       *service.ChannelMonitorV2Service
	apiKeyService channelMonitorV2GroupAuthorizer
}

type channelMonitorV2GroupAuthorizer interface {
	GetAvailableGroups(ctx context.Context, userID int64) ([]service.Group, error)
}

type channelMonitorV2PublicGroupProvider interface {
	GetPublicGroups(ctx context.Context) ([]service.Group, error)
}

type publicMonitorGroupDTO struct {
	ID             int64   `json:"id"`
	Name           string  `json:"name"`
	Platform       string  `json:"platform"`
	RateMultiplier float64 `json:"rate_multiplier"`
}

func NewChannelMonitorV2Handler(svc *service.ChannelMonitorV2Service, apiKeyService *service.APIKeyService) *ChannelMonitorV2Handler {
	return &ChannelMonitorV2Handler{service: svc, apiKeyService: apiKeyService}
}

// channelMonitorV2IsAdmin is true when the request already passed admin auth
// (shared Dimensions/Errors handlers serve both user and admin route groups).
func channelMonitorV2IsAdmin(c *gin.Context) bool {
	role, ok := middleware.GetUserRoleFromContext(c)
	return ok && role == service.RoleAdmin
}

func (h *ChannelMonitorV2Handler) GetConfig(c *gin.Context) {
	cfg, err := h.service.GetConfig(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, cfg)
}

func (h *ChannelMonitorV2Handler) UpdateConfig(c *gin.Context) {
	var input service.ChannelMonitorV2Config
	if err := c.ShouldBindJSON(&input); err != nil {
		response.BadRequest(c, "invalid channel monitor v2 config")
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "user not found in context")
		return
	}
	updated, err := h.service.UpdateConfig(c.Request.Context(), input, input.Version, subject.UserID)
	if err != nil {
		if errors.Is(err, service.ErrChannelMonitorV2ConfigConflict) {
			response.Error(c, http.StatusConflict, err.Error())
			return
		}
		if errors.Is(err, service.ErrChannelMonitorV2InvalidConfig) {
			response.BadRequest(c, err.Error())
			return
		}
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

func (h *ChannelMonitorV2Handler) Dimensions(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	admin := channelMonitorV2IsAdmin(c)
	groupNames, ok := h.scopeFilterWithNames(c, &filter, admin)
	if !ok {
		return
	}
	result, err := h.service.Dimensions(c.Request.Context(), filter)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	// Admin and user share this handler; only non-admin responses strip volume and apply subsite display names.
	if !admin {
		service.RedactChannelMonitorV2Dimensions(result)
		applyChannelMonitorV2GroupNamesToDimensions(result, groupNames)
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) Snapshot(c *gin.Context)      { h.snapshot(c, false) }
func (h *ChannelMonitorV2Handler) AdminSnapshot(c *gin.Context) { h.snapshot(c, true) }
func (h *ChannelMonitorV2Handler) Models(c *gin.Context)        { h.models(c, false) }
func (h *ChannelMonitorV2Handler) AdminModels(c *gin.Context)   { h.models(c, true) }
func (h *ChannelMonitorV2Handler) Matrix(c *gin.Context)        { h.matrix(c, false) }
func (h *ChannelMonitorV2Handler) AdminMatrix(c *gin.Context)   { h.matrix(c, true) }
func (h *ChannelMonitorV2Handler) Users(c *gin.Context)         { h.users(c, false) }
func (h *ChannelMonitorV2Handler) AdminUsers(c *gin.Context)    { h.users(c, true) }

// PublicDimensions / PublicSnapshot / PublicModels / PublicMatrix / PublicGroups
// 面向未登录游客提供严格脱敏的只读渠道状态视图：仅包含公开可见分组（并遵守分站隔离与改名改价），
// 剥离内部量级且绝不暴露用户明细与错误明细接口。
func (h *ChannelMonitorV2Handler) PublicDimensions(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	groupNames, ok := h.scopePublicFilterWithNames(c, &filter)
	if !ok {
		return
	}
	result, err := h.service.Dimensions(c.Request.Context(), filter)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	service.RedactChannelMonitorV2Dimensions(result)
	applyChannelMonitorV2GroupNamesToDimensions(result, groupNames)
	c.Writer.Header().Add("Vary", "Accept-Language")
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) PublicSnapshot(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	if _, ok := h.scopePublicFilterWithNames(c, &filter); !ok {
		return
	}
	result, err := h.service.Snapshot(c.Request.Context(), filter, false)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) PublicModels(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	if _, ok := h.scopePublicFilterWithNames(c, &filter); !ok {
		return
	}
	result, err := h.service.Models(c.Request.Context(), filter, false)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) PublicMatrix(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	groupBy, err := service.ParseChannelMonitorV2GroupBy(c.Query("group_by"))
	if err != nil {
		response.BadRequest(c, err.Error())
		return
	}
	groupNames, ok := h.scopePublicFilterWithNames(c, &filter)
	if !ok {
		return
	}
	result, err := h.service.Matrix(c.Request.Context(), filter, groupBy, false)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	applyChannelMonitorV2GroupNamesToMatrix(result, groupNames)
	c.Writer.Header().Add("Vary", "Accept-Language")
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) PublicGroups(c *gin.Context) {
	groups, ok := h.loadPublicGroups(c)
	if !ok {
		return
	}
	acceptLanguage := c.GetHeader("Accept-Language")
	items := make([]publicMonitorGroupDTO, 0, len(groups))
	for i := range groups {
		items = append(items, publicMonitorGroupDTO{
			ID:             groups[i].ID,
			Name:           groups[i].I18n.LocalizeName(acceptLanguage, groups[i].Name),
			Platform:       groups[i].Platform,
			RateMultiplier: groups[i].RateMultiplier,
		})
	}
	c.Writer.Header().Add("Vary", "Accept-Language")
	response.Success(c, items)
}

func (h *ChannelMonitorV2Handler) loadPublicGroups(c *gin.Context) ([]service.Group, bool) {
	provider, ok := h.apiKeyService.(channelMonitorV2PublicGroupProvider)
	if !ok || provider == nil {
		response.Error(c, http.StatusInternalServerError, "public channel monitor groups unavailable")
		return nil, false
	}
	groups, err := provider.GetPublicGroups(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return nil, false
	}
	return groups, true
}

func (h *ChannelMonitorV2Handler) scopePublicFilterWithNames(c *gin.Context, filter *service.ChannelMonitorV2Filter) (map[int64]string, bool) {
	groups, ok := h.loadPublicGroups(c)
	if !ok {
		return nil, false
	}
	acceptLanguage := c.GetHeader("Accept-Language")
	filter.RestrictGroups = true
	filter.AllowedGroupIDs = make([]int64, 0, len(groups))
	groupNames := make(map[int64]string, len(groups))
	for i := range groups {
		filter.AllowedGroupIDs = append(filter.AllowedGroupIDs, groups[i].ID)
		groupNames[groups[i].ID] = groups[i].I18n.LocalizeName(acceptLanguage, groups[i].Name)
	}
	return groupNames, true
}

func (h *ChannelMonitorV2Handler) snapshot(c *gin.Context, admin bool) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	if !h.scopeFilter(c, &filter, admin) {
		return
	}
	result, err := h.service.Snapshot(c.Request.Context(), filter, admin)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) models(c *gin.Context, admin bool) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	if !h.scopeFilter(c, &filter, admin) {
		return
	}
	result, err := h.service.Models(c.Request.Context(), filter, admin)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) matrix(c *gin.Context, admin bool) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	groupBy, err := service.ParseChannelMonitorV2GroupBy(c.Query("group_by"))
	if err != nil {
		response.BadRequest(c, err.Error())
		return
	}
	groupNames, ok := h.scopeFilterWithNames(c, &filter, admin)
	if !ok {
		return
	}
	result, err := h.service.Matrix(c.Request.Context(), filter, groupBy, admin)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if !admin {
		applyChannelMonitorV2GroupNamesToMatrix(result, groupNames)
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) Errors(c *gin.Context) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	admin := channelMonitorV2IsAdmin(c)
	if !h.scopeFilter(c, &filter, admin) {
		return
	}
	result, err := h.service.ErrorsForViewer(c.Request.Context(), filter, admin)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) users(c *gin.Context, admin bool) {
	filter, ok := h.parseFilter(c)
	if !ok {
		return
	}
	subject, exists := middleware.GetAuthSubjectFromContext(c)
	if !exists {
		response.Error(c, http.StatusUnauthorized, "user not found in context")
		return
	}
	if !h.scopeFilter(c, &filter, admin) {
		return
	}
	result, err := h.service.Users(c.Request.Context(), filter, subject.UserID, admin)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

func (h *ChannelMonitorV2Handler) scopeFilter(c *gin.Context, filter *service.ChannelMonitorV2Filter, admin bool) bool {
	_, ok := h.scopeFilterWithNames(c, filter, admin)
	return ok
}

func (h *ChannelMonitorV2Handler) scopeFilterWithNames(c *gin.Context, filter *service.ChannelMonitorV2Filter, admin bool) (map[int64]string, bool) {
	if admin {
		return nil, true
	}
	if h.apiKeyService == nil {
		response.Error(c, http.StatusInternalServerError, "channel monitor group authorization unavailable")
		return nil, false
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "user not found in context")
		return nil, false
	}
	groups, err := h.apiKeyService.GetAvailableGroups(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return nil, false
	}
	acceptLanguage := c.GetHeader("Accept-Language")
	filter.RestrictGroups = true
	filter.AllowedGroupIDs = make([]int64, 0, len(groups))
	groupNames := make(map[int64]string, len(groups))
	for i := range groups {
		filter.AllowedGroupIDs = append(filter.AllowedGroupIDs, groups[i].ID)
		groupNames[groups[i].ID] = groups[i].I18n.LocalizeName(acceptLanguage, groups[i].Name)
	}
	return groupNames, true
}

func applyChannelMonitorV2GroupNamesToDimensions(result *service.ChannelMonitorV2Dimensions, names map[int64]string) {
	if result == nil || len(names) == 0 {
		return
	}
	for i := range result.Groups {
		if displayName, ok := names[result.Groups[i].ID]; ok && strings.TrimSpace(displayName) != "" {
			result.Groups[i].Name = displayName
		}
	}
}

func applyChannelMonitorV2GroupNamesToMatrix(result *service.ChannelMonitorV2Matrix, names map[int64]string) {
	if result == nil || len(names) == 0 {
		return
	}
	for i := range result.Items {
		if result.Items[i].GroupID != nil {
			if displayName, ok := names[*result.Items[i].GroupID]; ok && strings.TrimSpace(displayName) != "" {
				result.Items[i].GroupName = displayName
			}
		}
	}
}

func (h *ChannelMonitorV2Handler) parseFilter(c *gin.Context) (service.ChannelMonitorV2Filter, bool) {
	groups, err := parseChannelMonitorV2GroupIDs(queryList(c, "group_id"))
	if err != nil {
		response.BadRequest(c, "invalid group_id")
		return service.ChannelMonitorV2Filter{}, false
	}
	filter, err := h.service.ParseFilter(c.Query("range"), queryList(c, "platform"), queryList(c, "model"), groups)
	if err != nil {
		response.BadRequest(c, err.Error())
		return service.ChannelMonitorV2Filter{}, false
	}
	return filter, true
}

func queryList(c *gin.Context, key string) []string {
	values := c.QueryArray(key)
	result := make([]string, 0, len(values))
	for _, value := range values {
		for _, part := range strings.Split(value, ",") {
			if part = strings.TrimSpace(part); part != "" {
				result = append(result, part)
			}
		}
	}
	return result
}

func parseChannelMonitorV2GroupIDs(values []string) ([]int64, error) {
	result := make([]int64, 0, len(values))
	for _, value := range values {
		id, err := strconv.ParseInt(value, 10, 64)
		if err != nil || id <= 0 {
			return nil, errors.New("invalid group id")
		}
		result = append(result, id)
	}
	return result, nil
}

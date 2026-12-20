package handler

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

var (
	gptDegradeProbeMu  sync.Mutex
	gptDegradeProbeSvc *service.GPTDegradeProbeService
)

// StopAdminGPTDegradeProbeService stops the background GPT degrade probe scheduler registered on router setup.
func StopAdminGPTDegradeProbeService() {
	gptDegradeProbeMu.Lock()
	svc := gptDegradeProbeSvc
	gptDegradeProbeSvc = nil
	gptDegradeProbeMu.Unlock()
	if svc != nil {
		svc.Stop()
	}
}

// AdminGPTDegradeHandler 仅面向管理员提供私有 GPT 分组降智动态监控接口（不对外暴露）。
type AdminGPTDegradeHandler struct {
	svc *service.GPTDegradeProbeService
}

// NewAdminGPTDegradeHandler 创建管理员 GPT 降智监控处理器。
func NewAdminGPTDegradeHandler(svc *service.GPTDegradeProbeService) *AdminGPTDegradeHandler {
	return &AdminGPTDegradeHandler{svc: svc}
}

// GetOverview GET /api/v1/admin/gpt-degrade/overview
func (h *AdminGPTDegradeHandler) GetOverview(c *gin.Context) {
	if h == nil || h.svc == nil {
		response.Error(c, http.StatusServiceUnavailable, "gpt degrade probe service unavailable")
		return
	}
	overview, err := h.svc.GetOverview(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, overview)
}

// UpdateConfig PUT /api/v1/admin/gpt-degrade/config
func (h *AdminGPTDegradeHandler) UpdateConfig(c *gin.Context) {
	if h == nil || h.svc == nil {
		response.Error(c, http.StatusServiceUnavailable, "gpt degrade probe service unavailable")
		return
	}
	var input service.GPTDegradeConfig
	if err := c.ShouldBindJSON(&input); err != nil {
		response.BadRequest(c, "invalid gpt degrade monitor config")
		return
	}
	updated := h.svc.UpdateConfig(input)
	response.Success(c, updated)
}

type runGPTDegradeRequest struct {
	GroupID int64 `json:"group_id"`
}

// RunNow POST /api/v1/admin/gpt-degrade/run
func (h *AdminGPTDegradeHandler) RunNow(c *gin.Context) {
	if h == nil || h.svc == nil {
		response.Error(c, http.StatusServiceUnavailable, "gpt degrade probe service unavailable")
		return
	}
	var req runGPTDegradeRequest
	_ = c.ShouldBindJSON(&req)

	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Minute)
	defer cancel()

	runs, err := h.svc.RunNow(ctx, req.GroupID)
	if err != nil {
		response.Error(c, http.StatusConflict, err.Error())
		return
	}
	overview, _ := h.svc.GetOverview(c.Request.Context())
	response.Success(c, gin.H{
		"runs":     runs,
		"overview": overview,
	})
}

// RegisterAdminGPTDegradeRoutes 严格在管理员鉴权路由下注册私有 GPT 降智监控接口。
func RegisterAdminGPTDegradeRoutes(
	v1 *gin.RouterGroup,
	adminAuth middleware2.AdminAuthMiddleware,
	auditLog middleware2.AuditLogMiddleware,
	dataDir string,
	adminHandlers *Handlers,
) {
	if adminHandlers == nil || adminHandlers.Admin == nil || adminHandlers.Admin.Account == nil {
		return
	}
	accountHandler := adminHandlers.Admin.Account
	svc := service.NewGPTDegradeProbeService(dataDir, accountHandler.AdminService(), accountHandler.AccountTestService())
	gptDegradeProbeMu.Lock()
	prev := gptDegradeProbeSvc
	gptDegradeProbeSvc = svc
	gptDegradeProbeMu.Unlock()
	if prev != nil && prev != svc {
		prev.Stop()
	}
	h := NewAdminGPTDegradeHandler(svc)

	admin := v1.Group("/admin/gpt-degrade")
	admin.Use(gin.HandlerFunc(adminAuth))
	if auditLog != nil {
		admin.Use(gin.HandlerFunc(auditLog))
	}
	{
		admin.GET("/overview", h.GetOverview)
		admin.PUT("/config", h.UpdateConfig)
		admin.POST("/run", h.RunNow)
	}
}

package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

var validMascotFilenamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}\.(mp4|png|webp)$`)

const (
	publicTelemetrySSEHeartbeatInterval = 15 * time.Second
	publicMascotCacheControl            = "public, max-age=2592000, immutable"
)

// PublicTelemetryHandler 提供公开遥测、测速、聚合状态流与主站看板娘素材静态服务。
type PublicTelemetryHandler struct {
	telemetryService *service.PublicTelemetryService
	mascotDir        string
}

// NewPublicTelemetryHandler 创建公开遥测 Handler。
func NewPublicTelemetryHandler(dataDir string, usageService *service.UsageService) *PublicTelemetryHandler {
	var svc *service.PublicTelemetryService
	if usageService != nil {
		svc = usageService.NewPublicTelemetryService()
	} else {
		svc = service.NewPublicTelemetryServiceFromEnt(nil, service.DefaultPublicTelemetryHub())
	}
	mascotDir := ""
	if strings.TrimSpace(dataDir) != "" {
		mascotDir = filepath.Join(strings.TrimSpace(dataDir), "mascot")
	}
	return &PublicTelemetryHandler{
		telemetryService: svc,
		mascotDir:        mascotDir,
	}
}

// NewPublicTelemetryHandlerWithService 便于单测直接注入自定义 service 与目录。
func NewPublicTelemetryHandlerWithService(svc *service.PublicTelemetryService, mascotDir string) *PublicTelemetryHandler {
	return &PublicTelemetryHandler{
		telemetryService: svc,
		mascotDir:        mascotDir,
	}
}

// Ping 提供前端一键 RTT 测速探针，极轻量且禁止缓存。
// GET /api/v1/public/telemetry/ping
func (h *PublicTelemetryHandler) Ping(c *gin.Context) {
	c.Header("Cache-Control", "no-store, no-cache, must-revalidate")
	c.Header("Pragma", "no-cache")
	response.Success(c, gin.H{
		"ok":        true,
		"server_ts": time.Now().UTC().UnixMilli(),
	})
}

func isSubsiteTelemetryRequest(c *gin.Context) bool {
	if _, ok := middleware2.GetSubsiteTenantFromContext(c); ok {
		return true
	}
	if c != nil && c.Request != nil {
		if _, ok := service.SubsiteTenantFromContext(c.Request.Context()); ok {
			return true
		}
	}
	return false
}

// Overview 返回聚合可用性、AI 天气和核验指标。
// 分站域名访问时强制返回 404，避免暴露主站全量 group_id 与主站车队遥测。
// GET /api/v1/public/telemetry/overview
func (h *PublicTelemetryHandler) Overview(c *gin.Context) {
	if isSubsiteTelemetryRequest(c) {
		c.Status(http.StatusNotFound)
		return
	}
	if h == nil || h.telemetryService == nil {
		response.InternalError(c, "Telemetry service unavailable")
		return
	}
	overview, err := h.telemetryService.GetOverview(c.Request.Context())
	if err != nil {
		response.InternalError(c, "Failed to load telemetry overview")
		return
	}
	c.Header("Cache-Control", "public, max-age=10")
	response.Success(c, overview)
}

// Stream sends aggregate health on a fixed cadence, independent of user requests.
// GET /api/v1/public/telemetry/stream
func (h *PublicTelemetryHandler) Stream(c *gin.Context) {
	if isSubsiteTelemetryRequest(c) {
		c.Status(http.StatusNotFound)
		return
	}
	if h == nil || h.telemetryService == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "telemetry stream unavailable"})
		return
	}
	h.streamHealth(c, h.telemetryService.GetOverview)
}

func (h *PublicTelemetryHandler) streamHealth(c *gin.Context, overviewFor func(context.Context) (*service.PublicTelemetryOverview, error)) {
	release, ok := h.telemetryService.Hub().ReserveHealthStream()
	if !ok {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "telemetry stream at capacity"})
		return
	}
	defer release()
	flusher, canFlush := c.Writer.(http.Flusher)

	c.Header("Content-Type", "text/event-stream; charset=utf-8")
	c.Header("Cache-Control", "no-cache, no-store, must-revalidate")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)

	writeEvent := func(eventName string, payload any) bool {
		raw, err := json.Marshal(payload)
		if err != nil {
			return true
		}
		if _, err := fmt.Fprintf(c.Writer, "event: %s\ndata: %s\n\n", eventName, raw); err != nil {
			return false
		}
		if canFlush {
			flusher.Flush()
		}
		return true
	}

	ctx := c.Request.Context()
	sendHealth := func() bool {
		overview, err := overviewFor(ctx)
		if err != nil {
			return false
		}
		return writeEvent("health", gin.H{"state": overview.HealthState, "generated_at": overview.GeneratedAt})
	}
	if !sendHealth() {
		return
	}
	heartbeat := time.NewTicker(publicTelemetrySSEHeartbeatInterval)
	defer heartbeat.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-heartbeat.C:
			if !sendHealth() {
				return
			}
		}
	}
}

// ServeMascot 为主站提供「AI 天团」看板娘静态素材（支持 HTTP Range 与 30 天强缓存）。
// 分站域名访问时强制返回 404，严格遵守白标隔离红线。
// GET /api/v1/public/mascot/:file
func (h *PublicTelemetryHandler) ServeMascot(c *gin.Context) {
	if _, isSubsite := middleware2.GetSubsiteTenantFromContext(c); isSubsite {
		c.Status(http.StatusNotFound)
		return
	}
	if h == nil || strings.TrimSpace(h.mascotDir) == "" {
		c.Status(http.StatusNotFound)
		return
	}
	filename := strings.TrimSpace(c.Param("file"))
	if !validMascotFilenamePattern.MatchString(filename) {
		c.Status(http.StatusNotFound)
		return
	}

	baseDir := filepath.Clean(h.mascotDir)
	fullPath := filepath.Clean(filepath.Join(baseDir, filename))
	if !strings.HasPrefix(fullPath, baseDir+string(filepath.Separator)) {
		c.Status(http.StatusNotFound)
		return
	}

	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		c.Status(http.StatusNotFound)
		return
	}

	c.Header("Cache-Control", publicMascotCacheControl)
	c.Header("X-Content-Type-Options", "nosniff")
	switch strings.ToLower(filepath.Ext(filename)) {
	case ".mp4":
		c.Header("Content-Type", "video/mp4")
	case ".png":
		c.Header("Content-Type", "image/png")
	case ".webp":
		c.Header("Content-Type", "image/webp")
	}
	http.ServeFile(c.Writer, c.Request, fullPath)
}

// RegisterPublicTelemetryRoutes 在 /api/v1 下注册公开遥测与主站看板娘素材路由。
func RegisterPublicTelemetryRoutes(
	v1 *gin.RouterGroup,
	dataDir string,
	usageService *service.UsageService,
	panelRateLimiter *middleware2.PanelRateLimiter,
) {
	h := NewPublicTelemetryHandler(dataDir, usageService)

	publicGroup := v1.Group("/public")
	{
		telemetry := publicGroup.Group("/telemetry")
		if panelRateLimiter != nil {
			telemetry.Use(panelRateLimiter.PublicIP())
		}
		{
			telemetry.GET("/ping", h.Ping)
			telemetry.GET("/overview", h.Overview)
			telemetry.GET("/stream", h.Stream)
		}

		// 看板娘静态视频/头像不加严苛 RPM 限流（每个页面会并行加载头像+视频+Range 分片），
		// 仅依赖强缓存 + 白名单文件名校验 + 分站域名 404 隔离。
		publicGroup.GET("/mascot/:file", h.ServeMascot)
	}
}

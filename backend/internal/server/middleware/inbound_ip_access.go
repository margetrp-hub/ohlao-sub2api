package middleware

import (
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// InboundIPAccessControl 在入口统一拦截被管理员/Cloudflare 列入黑名单的客户端 IP。
// 受保护网段（回环/内网/Cloudflare 回源）与可信白名单（管理员 + 用户已批准白名单）优先放行。
func InboundIPAccessControl(settingService *service.SettingService) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c == nil || c.Request == nil || settingService == nil {
			c.Next()
			return
		}
		lowerPath := strings.ToLower(strings.TrimSpace(c.Request.URL.Path))
		if lowerPath == "/health" || lowerPath == "/healthz" {
			c.Next()
			return
		}

		clientIP := strings.TrimSpace(SecurityClientIP(c))
		if clientIP == "" {
			c.Next()
			return
		}

		decision := settingService.CheckInboundIPAccess(c.Request.Context(), clientIP)
		if !decision.Allowed && decision.Blocked {
			AbortWithError(c, http.StatusForbidden, "IP_BLOCKED", "Access denied from your IP address")
			return
		}
		c.Next()
	}
}

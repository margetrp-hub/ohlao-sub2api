//go:build unit

package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestInboundIPAccessControlAndPublicRateLimitExemption(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()

	repo := &panelRateLimitStubRepo{values: map[string]string{}}
	cfg := &config.Config{}
	settingSvc := service.NewSettingService(repo, cfg)
	// 配置可信白名单 198.51.100.10 与封禁黑名单 198.51.100.0/24
	var in service.InboundIPAccessUpdateInput
	in.Enabled = true
	in.TrustedIPs = []string{"198.51.100.10"}
	in.BlockedIPs = []service.BlockedIPEntry{{Value: "198.51.100.0/24", Note: "test block"}}
	_, _, err := settingSvc.SetInboundIPAccessSettings(ctx, in)
	require.NoError(t, err)

	// 打开公开 IP 限流为每分钟 1 次
	require.NoError(t, settingSvc.SetPanelRateLimitSettings(ctx, &service.PanelRateLimitSettings{
		Enabled:     true,
		UserRPM:     240,
		HeavyRPM:    60,
		ExemptAdmin: true,
		PublicIPRPM: 1,
	}))

	allower := &fakePanelAllower{}
	p := &PanelRateLimiter{limiter: allower, settingService: settingSvc}

	r := gin.New()
	r.Use(SessionBindingContext(cfg))
	r.Use(InboundIPAccessControl(settingSvc))
	r.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })
	r.GET("/api/v1/public-ping", p.PublicIP(), func(c *gin.Context) { c.Status(http.StatusOK) })

	// 1. 黑名单 IP 在全局入口被拦 403
	reqBlocked := httptest.NewRequest(http.MethodGet, "/api/v1/public-ping", nil)
	reqBlocked.RemoteAddr = "198.51.100.99:12345"
	recBlocked := httptest.NewRecorder()
	r.ServeHTTP(recBlocked, reqBlocked)
	require.Equal(t, http.StatusForbidden, recBlocked.Code)
	require.Contains(t, recBlocked.Body.String(), "IP_BLOCKED")

	// 2. /health 探针保持放行
	reqHealth := httptest.NewRequest(http.MethodGet, "/health", nil)
	reqHealth.RemoteAddr = "198.51.100.99:12345"
	recHealth := httptest.NewRecorder()
	r.ServeHTTP(recHealth, reqHealth)
	require.Equal(t, http.StatusOK, recHealth.Code)

	// 3. 白名单 IP 既不被黑名单子网拦截，也豁免 PublicIP 限流（连续请求 5 次均为 200）
	for range 5 {
		reqTrusted := httptest.NewRequest(http.MethodGet, "/api/v1/public-ping", nil)
		reqTrusted.RemoteAddr = "198.51.100.10:22334"
		recTrusted := httptest.NewRecorder()
		r.ServeHTTP(recTrusted, reqTrusted)
		require.Equal(t, http.StatusOK, recTrusted.Code)
	}

	// 4. 非白名单普通公网 IP 第 2 次应触发公开 IP 限流 429
	reqPublic := httptest.NewRequest(http.MethodGet, "/api/v1/public-ping", nil)
	reqPublic.RemoteAddr = "203.0.113.5:33445"
	rec1 := httptest.NewRecorder()
	r.ServeHTTP(rec1, reqPublic)
	require.Equal(t, http.StatusOK, rec1.Code)

	rec2 := httptest.NewRecorder()
	r.ServeHTTP(rec2, reqPublic)
	require.Equal(t, http.StatusTooManyRequests, rec2.Code)
}

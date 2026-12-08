package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func TestAdminGPTDegradeHandlerPrivateAuthAndToggle(t *testing.T) {
	gin.SetMode(gin.TestMode)

	svc := service.NewGPTDegradeProbeService(t.TempDir(), nil, nil)
	defer svc.Stop()
	h := NewAdminGPTDegradeHandler(svc)

	r := gin.New()
	admin := r.Group("/api/v1/admin/gpt-degrade")
	admin.Use(func(c *gin.Context) {
		if c.GetHeader("X-Test-Admin") != "ok" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"code": 401, "message": "admin only"})
			return
		}
		c.Next()
	})
	admin.GET("/overview", h.GetOverview)
	admin.PUT("/config", h.UpdateConfig)
	admin.POST("/run", h.RunNow)

	// 1. 匿名/普通用户无管理员鉴权必须严格 401
	wUnauth := httptest.NewRecorder()
	reqUnauth := httptest.NewRequest(http.MethodGet, "/api/v1/admin/gpt-degrade/overview", nil)
	r.ServeHTTP(wUnauth, reqUnauth)
	if wUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for non-admin request, got %d", wUnauth.Code)
	}

	// 2. 管理员查询 overview 默认关闭
	wGet := httptest.NewRecorder()
	reqGet := httptest.NewRequest(http.MethodGet, "/api/v1/admin/gpt-degrade/overview", nil)
	reqGet.Header.Set("X-Test-Admin", "ok")
	r.ServeHTTP(wGet, reqGet)
	if wGet.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin overview, got %d body=%s", wGet.Code, wGet.Body.String())
	}

	// 3. 管理员一键打开巡检并关闭 OPS 展示
	body, _ := json.Marshal(map[string]any{
		"enabled":          true,
		"show_in_ops":      false,
		"interval_minutes": 45,
		"model":            "gpt-5.4",
		"reasoning_effort": "medium",
		"warn_score":       85,
		"alert_score":      60,
	})
	wPut := httptest.NewRecorder()
	reqPut := httptest.NewRequest(http.MethodPut, "/api/v1/admin/gpt-degrade/config", bytes.NewReader(body))
	reqPut.Header.Set("X-Test-Admin", "ok")
	reqPut.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(wPut, reqPut)
	if wPut.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin config update, got %d body=%s", wPut.Code, wPut.Body.String())
	}
	if !svc.GetConfig().Enabled || svc.GetConfig().ShowInOps {
		t.Fatalf("expected config updated in service, got %+v", svc.GetConfig())
	}
}

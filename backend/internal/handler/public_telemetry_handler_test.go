package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func TestPublicTelemetryHandlerPingAndOverview(t *testing.T) {
	gin.SetMode(gin.TestMode)
	hub := service.NewPublicTelemetryHub(8, 8)
	svc := service.NewPublicTelemetryServiceFromEnt(nil, hub)
	h := NewPublicTelemetryHandlerWithService(svc, "")

	r := gin.New()
	r.GET("/api/v1/public/telemetry/ping", h.Ping)
	r.GET("/api/v1/public/telemetry/overview", h.Overview)

	wPing := httptest.NewRecorder()
	r.ServeHTTP(wPing, httptest.NewRequest(http.MethodGet, "/api/v1/public/telemetry/ping", nil))
	if wPing.Code != http.StatusOK {
		t.Fatalf("expected ping 200, got %d", wPing.Code)
	}
	if !strings.Contains(wPing.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("expected no-store cache-control, got %q", wPing.Header().Get("Cache-Control"))
	}
	var pingBody map[string]any
	if err := json.Unmarshal(wPing.Body.Bytes(), &pingBody); err != nil {
		t.Fatalf("invalid ping json: %v", err)
	}
	if code, ok := pingBody["code"].(float64); !ok || code != 0 {
		t.Fatalf("unexpected ping response: %+v", pingBody)
	}
}

func TestPublicTelemetryHandlerStreamNativeSSE(t *testing.T) {
	gin.SetMode(gin.TestMode)
	hub := service.NewPublicTelemetryHub(8, 8)
	hub.SeedHistory([]service.PublicTelemetryTick{
		{Model: "claude-opus-4-6", Provider: "anthropic", TotalTokens: 1200, Verified: true},
	})
	svc := service.NewPublicTelemetryServiceFromEnt(nil, hub)
	h := NewPublicTelemetryHandlerWithService(svc, "")

	r := gin.New()
	r.GET("/api/v1/public/telemetry/stream", h.Stream)

	ctx, cancel := context.WithCancel(context.Background())
	req := httptest.NewRequest(http.MethodGet, "/api/v1/public/telemetry/stream", nil).WithContext(ctx)
	w := httptest.NewRecorder()

	done := make(chan struct{})
	go func() {
		r.ServeHTTP(w, req)
		close(done)
	}()

	time.Sleep(40 * time.Millisecond)
	hub.Publish(service.PublicTelemetryTick{
		Model:        "gpt-5.4",
		Provider:     "openai",
		TotalTokens:  2400,
		OutputTokens: 320,
		UltraFast:    true,
		Verified:     true,
	})
	time.Sleep(40 * time.Millisecond)
	cancel()

	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatalf("SSE handler did not exit cleanly after context cancel")
	}

	if w.Code != http.StatusOK {
		t.Fatalf("expected SSE 200, got %d", w.Code)
	}
	if !strings.HasPrefix(w.Header().Get("Content-Type"), "text/event-stream") {
		t.Fatalf("expected text/event-stream, got %q", w.Header().Get("Content-Type"))
	}
	if w.Header().Get("X-Accel-Buffering") != "no" {
		t.Fatalf("expected X-Accel-Buffering: no, got %q", w.Header().Get("X-Accel-Buffering"))
	}
	body := w.Body.String()
	if !strings.Contains(body, "event: snapshot\n") || !strings.Contains(body, "claude-opus-4-6") {
		t.Fatalf("expected snapshot event with seeded tick, got: %s", body)
	}
	if !strings.Contains(body, "event: token_tick\n") || !strings.Contains(body, "gpt-5.4") {
		t.Fatalf("expected live token_tick event, got: %s", body)
	}
}

func TestPublicTelemetryHandlerServeMascotWhitelistAndSubsiteIsolation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	mp4Bytes := []byte("fake-mp4-binary-payload")
	pngBytes := []byte("fake-png-binary-payload")
	if err := os.WriteFile(filepath.Join(dir, "hajimi_idle.mp4"), mp4Bytes, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "luna-lab_avatar.png"), pngBytes, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "secret.txt"), []byte("forbidden"), 0o644); err != nil {
		t.Fatal(err)
	}

	h := NewPublicTelemetryHandlerWithService(nil, dir)

	r := gin.New()
	r.GET("/api/v1/public/mascot/:file", h.ServeMascot)

	// 1. 主站正常访问白名单 mp4 与 png
	wMP4 := httptest.NewRecorder()
	r.ServeHTTP(wMP4, httptest.NewRequest(http.MethodGet, "/api/v1/public/mascot/hajimi_idle.mp4", nil))
	if wMP4.Code != http.StatusOK {
		t.Fatalf("expected 200 for mp4, got %d", wMP4.Code)
	}
	if wMP4.Header().Get("Content-Type") != "video/mp4" {
		t.Fatalf("expected video/mp4, got %q", wMP4.Header().Get("Content-Type"))
	}
	if !strings.Contains(wMP4.Header().Get("Cache-Control"), "max-age=2592000") {
		t.Fatalf("expected 30d cache-control, got %q", wMP4.Header().Get("Cache-Control"))
	}

	wPNG := httptest.NewRecorder()
	r.ServeHTTP(wPNG, httptest.NewRequest(http.MethodGet, "/api/v1/public/mascot/luna-lab_avatar.png", nil))
	if wPNG.Code != http.StatusOK || wPNG.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("expected 200 image/png, got %d %q", wPNG.Code, wPNG.Header().Get("Content-Type"))
	}

	// 2. 非白名单扩展名 / 路径穿越 / 大写均返回 404
	for _, bad := range []string{"secret.txt", "..%2Fsecret.txt", "Hajimi_idle.mp4", "missing.mp4"} {
		wBad := httptest.NewRecorder()
		r.ServeHTTP(wBad, httptest.NewRequest(http.MethodGet, "/api/v1/public/mascot/"+bad, nil))
		if wBad.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for %q, got %d", bad, wBad.Code)
		}
	}

	// 3. 分站域名请求强制返回 404（白标隔离铁律）
	rSub := gin.New()
	rSub.Use(func(c *gin.Context) {
		c.Set(string(middleware2.ContextKeySubsiteTenant), &service.SubsiteTenant{ID: 42, SiteName: "Subsite"})
		c.Next()
	})
	rSub.GET("/api/v1/public/mascot/:file", h.ServeMascot)

	wSub := httptest.NewRecorder()
	rSub.ServeHTTP(wSub, httptest.NewRequest(http.MethodGet, "/api/v1/public/mascot/hajimi_idle.mp4", nil))
	if wSub.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for subsite tenant accessing mascot, got %d", wSub.Code)
	}
}

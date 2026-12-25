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
	hub := service.NewPublicTelemetryHub(1, 8)
	svc := service.NewPublicTelemetryServiceFromEnt(nil, hub)
	h := NewPublicTelemetryHandlerWithService(svc, "")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := gin.New()
	r.GET("/stream", func(c *gin.Context) {
		h.streamHealth(c, func(context.Context) (*service.PublicTelemetryOverview, error) {
			if _, ok := hub.ReserveHealthStream(); ok {
				t.Fatal("concurrent health stream should be denied")
			}
			hub.Publish(service.PublicTelemetryTick{Model: "gpt-5.4", TotalTokens: 2400})
			cancel()
			return &service.PublicTelemetryOverview{HealthState: "healthy", Cumulative: service.PublicTelemetryCumulative{TotalTokens: 2400}}, nil
		})
	})
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/stream", nil).WithContext(ctx))
	release, ok := hub.ReserveHealthStream()
	if !ok {
		t.Fatal("stream did not release capacity")
	}
	defer release()
	full := httptest.NewRecorder()
	r.ServeHTTP(full, httptest.NewRequest(http.MethodGet, "/stream", nil))
	if full.Code != http.StatusTooManyRequests {
		t.Fatalf("stream limit returned %d", full.Code)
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
	if !strings.Contains(body, "event: health\n") || !strings.Contains(body, `"state"`) {
		t.Fatalf("missing status event: %s", body)
	}
	for _, field := range []string{"token_tick", "snapshot", "total_tokens", "seq", "claude-opus", "gpt-5.4"} {
		if strings.Contains(body, field) {
			t.Fatalf("private telemetry %q in public stream", field)
		}
	}
}

func TestTelemetryDoesNotPublishVolume(t *testing.T) {
	report := service.PublicTelemetryVerification{SampleCount: 17, CheckedCount: 16, MismatchCount: 1, ModelMatchRate: 93.75}
	data, err := json.Marshal(service.PublicTelemetryOverview{
		Providers:         []service.PublicTelemetryProviderRadar{{SampleCount: 42, ErrorCount: 4, UpstreamErrorCount: 3}},
		GroupVerification: map[string]service.PublicTelemetryVerification{"1": report},
		GroupLastKnown:    map[string]service.PublicTelemetryGroupLastKnown{"1": {LastActiveAt: "yesterday"}},
		Cumulative:        service.PublicTelemetryCumulative{TotalRequests: 99, TodayTokens: 888},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"_count", "cumulative", "last_active_at", "group_last_known", "total_requests", "today_tokens"} {
		if strings.Contains(string(data), key) {
			t.Errorf("unexpected public metric %s", key)
		}
	}
	if !strings.Contains(string(data), `"model_match_rate":93.75`) {
		t.Error("lost aggregate rate")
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

	// 3. 分站域名请求强制返回 404（白标隔离铁律），但 Ping 测速保持 200
	hub := service.NewPublicTelemetryHub(4, 4)
	hWithSvc := NewPublicTelemetryHandlerWithService(service.NewPublicTelemetryServiceFromEnt(nil, hub), dir)
	rSub := gin.New()
	rSub.Use(func(c *gin.Context) {
		tenant := &service.SubsiteTenant{ID: 42, SiteName: "Subsite"}
		c.Set(string(middleware2.ContextKeySubsiteTenant), tenant)
		c.Request = c.Request.WithContext(service.WithSubsiteTenant(c.Request.Context(), tenant))
		c.Next()
	})
	rSub.GET("/api/v1/public/mascot/:file", hWithSvc.ServeMascot)
	rSub.GET("/api/v1/public/telemetry/overview", hWithSvc.Overview)
	rSub.GET("/api/v1/public/telemetry/stream", hWithSvc.Stream)
	rSub.GET("/api/v1/public/telemetry/ping", hWithSvc.Ping)

	wSub := httptest.NewRecorder()
	rSub.ServeHTTP(wSub, httptest.NewRequest(http.MethodGet, "/api/v1/public/mascot/hajimi_idle.mp4", nil))
	if wSub.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for subsite tenant accessing mascot, got %d", wSub.Code)
	}
	wOverview := httptest.NewRecorder()
	rSub.ServeHTTP(wOverview, httptest.NewRequest(http.MethodGet, "/api/v1/public/telemetry/overview", nil))
	if wOverview.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for subsite tenant accessing telemetry overview, got %d", wOverview.Code)
	}
	wStream := httptest.NewRecorder()
	rSub.ServeHTTP(wStream, httptest.NewRequest(http.MethodGet, "/api/v1/public/telemetry/stream", nil))
	if wStream.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for subsite tenant accessing telemetry stream, got %d", wStream.Code)
	}
	wSubPing := httptest.NewRecorder()
	rSub.ServeHTTP(wSubPing, httptest.NewRequest(http.MethodGet, "/api/v1/public/telemetry/ping", nil))
	if wSubPing.Code != http.StatusOK {
		t.Fatalf("expected 200 for subsite tenant accessing telemetry ping, got %d", wSubPing.Code)
	}
}

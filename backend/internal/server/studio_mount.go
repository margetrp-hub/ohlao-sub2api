package server

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/Wei-Shaw/sub2api/internal/config"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/internal/web"
	"github.com/gin-gonic/gin"
	studioembedded "github.com/margetrp-hub/image-agent-studio/apps/server-go/embedded"
)

var (
	studioShutdownMu sync.Mutex
	studioShutdownFn func()
)

func registerStudioShutdown(fn func()) {
	studioShutdownMu.Lock()
	studioShutdownFn = fn
	studioShutdownMu.Unlock()
}

func runStudioShutdown() {
	studioShutdownMu.Lock()
	fn := studioShutdownFn
	studioShutdownFn = nil
	studioShutdownMu.Unlock()
	if fn != nil {
		fn()
	}
}

type ginInProcessTransport struct {
	engine http.Handler
}

func (t *ginInProcessTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if req == nil || req.URL == nil {
		return nil, fmt.Errorf("in-process request missing url")
	}
	p := req.URL.Path
	allowed := p == "/api/v1/auth/me" ||
		p == "/api/v1/user/profile" ||
		p == "/api/v1/keys" ||
		strings.HasPrefix(p, "/api/v1/keys/") ||
		strings.HasPrefix(p, "/v1/") ||
		strings.HasPrefix(p, "/v1beta/")
	if !allowed || strings.HasPrefix(p, "/studio-api") || strings.HasPrefix(p, "/internal/") || strings.HasPrefix(p, "/api/v1/admin/") {
		return nil, fmt.Errorf("in-process path disallowed: %s", p)
	}
	outerBinding := service.SessionBindingFromContext(req.Context())
	innerCtx := req.Context()
	if outerBinding != nil {
		innerCtx = middleware2.WithInProcessSessionBindingPreserve(innerCtx)
	}
	cloned := req.Clone(innerCtx)
	cloned.RequestURI = ""
	if outerBinding != nil && strings.TrimSpace(outerBinding.IP) != "" {
		clientIP := strings.TrimSpace(outerBinding.IP)
		cloned.RemoteAddr = net.JoinHostPort(clientIP, "0")
		cloned.Header.Del("X-Forwarded-For")
		cloned.Header.Del("X-Real-IP")
		cloned.Header.Del("CF-Connecting-IP")
		cloned.Header.Set("X-Real-IP", clientIP)
		cloned.Header.Set("X-Forwarded-For", clientIP)
		if outerBinding.UserAgent != "" {
			cloned.Header.Set("User-Agent", outerBinding.UserAgent)
		}
	} else if cloned.RemoteAddr == "" {
		cloned.RemoteAddr = "127.0.0.1:0"
	}
	rec := httptest.NewRecorder()
	t.engine.ServeHTTP(rec, cloned)
	return rec.Result(), nil
}

func resolveStudioDataDir() string {
	if custom := strings.TrimSpace(os.Getenv("STUDIO_DATA_DIR")); custom != "" {
		return custom
	}
	return filepath.Join("data", "studio")
}

func mountEmbeddedStudio(r *gin.Engine, settingService *service.SettingService, cfg *config.Config) func() {
	if r == nil {
		return nil
	}
	srv, err := studioembedded.New(studioembedded.Options{
		DataDir:              resolveStudioDataDir(),
		InProcessGatewayHost: "sub2api.internal",
		InProcessTransport:   &ginInProcessTransport{engine: r},
		AllowSameOriginEmbed: true,
		AllowPersonalProvidersFunc: func(ctx context.Context) bool {
			if settingService == nil {
				return false
			}
			return settingService.IsStudioAllowPersonalProviders(ctx)
		},
		StaticFS: web.EmbeddedStudioFS(),
	})
	if err != nil {
		slog.Error("failed to initialize embedded studio runtime", "error", err)
		unavailable := func(c *gin.Context) {
			c.Header("Cache-Control", "no-store")
			c.JSON(http.StatusServiceUnavailable, gin.H{"ok": false, "error": "STUDIO_UNAVAILABLE"})
		}
		r.Any("/studio-api", unavailable)
		r.Any("/studio-api/*path", unavailable)
		return nil
	}

	handler := func(c *gin.Context) {
		if !service.EffectiveStudioEnabled(c.Request.Context(), settingService) {
			c.Header("Cache-Control", "no-store")
			c.JSON(http.StatusForbidden, gin.H{"ok": false, "error": "STUDIO_DISABLED"})
			return
		}
		srv.ServeHTTP(c.Writer, c.Request)
	}
	r.Any("/studio-api", handler)
	r.Any("/studio-api/*path", handler)

	_ = cfg
	return func() {
		srv.BeginShutdown()
		_ = srv.Close()
	}
}

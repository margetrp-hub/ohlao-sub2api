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

type stubTenantSubsiteRepo struct {
	service.SubsiteRepository
	tenants map[string]*service.SubsiteTenant
}

func (s *stubTenantSubsiteRepo) ResolveTenantByDomain(_ context.Context, domain string) (*service.SubsiteTenant, bool, error) {
	if s.tenants == nil {
		return nil, false, nil
	}
	t, ok := s.tenants[domain]
	if !ok || t == nil {
		return nil, false, nil
	}
	cp := *t
	return &cp, true, nil
}

func TestSubsiteTenantMiddleware_SecurityAndFailClosed(t *testing.T) {
	gin.SetMode(gin.TestMode)

	cfg := &config.Config{
		Subsite: config.SubsiteConfig{
			EdgeSecret: "test-edge-secret-32-bytes-minimum!!",
		},
	}

	repo := &stubTenantSubsiteRepo{
		tenants: map[string]*service.SubsiteTenant{
			"ok.example.com": {
				ID:           101,
				OwnerUserID:  10,
				Status:       service.SubsiteStatusActive,
				Domain:       "ok.example.com",
				DomainStatus: service.SubsiteDomainStatusActive,
				SiteName:     "Partner Alpha",
			},
			"paused.example.com": {
				ID:           102,
				OwnerUserID:  11,
				Status:       service.SubsiteStatusSuspended,
				Domain:       "paused.example.com",
				DomainStatus: service.SubsiteDomainStatusActive,
				SiteName:     "Paused Site",
			},
			"closed.example.com": {
				ID:           103,
				OwnerUserID:  12,
				Status:       service.SubsiteStatusClosed,
				Domain:       "closed.example.com",
				DomainStatus: service.SubsiteDomainStatusActive,
				SiteName:     "Closed Site",
			},
		},
	}

	svc := service.NewSubsiteService(repo, nil, cfg, nil)

	buildEngine := func() *gin.Engine {
		r := gin.New()
		r.Use(SubsiteTenantMiddleware(svc, cfg))
		r.GET("/api/v1/settings/public", func(c *gin.Context) {
			tenant, ok := GetSubsiteTenantFromContext(c)
			if !ok {
				c.JSON(http.StatusOK, gin.H{"is_subsite": false})
				return
			}
			c.JSON(http.StatusOK, gin.H{"is_subsite": true, "subsite_id": tenant.ID, "site_name": tenant.SiteName})
		})
		r.GET("/", func(c *gin.Context) {
			tenant, ok := GetSubsiteTenantFromContext(c)
			if !ok {
				c.String(http.StatusOK, "MAIN_SITE")
				return
			}
			c.String(http.StatusOK, "SUBSITE:"+tenant.SiteName)
		})
		r.GET("/internal/subsites/tls-ask", func(c *gin.Context) {
			c.String(http.StatusOK, "INTERNAL_TLS_ASK_REACHED")
		})
		return r
	}

	r := buildEngine()

	t.Run("no secret goes to main site and ignores X-Forwarded-Host and spoofed X-Subsite-Host", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/settings/public", nil)
		req.Host = "main.example.com"
		req.Header.Set("X-Forwarded-Host", "ok.example.com")
		req.Header.Set(HeaderSubsiteHost, "ok.example.com")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
		require.Contains(t, w.Body.String(), `"is_subsite":false`)
		require.Contains(t, w.Header().Values("Vary"), "Host")
	})

	t.Run("valid secret with unknown domain fails closed without main site fallback", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set(HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		req.Header.Set(HeaderSubsiteHost, "unknown.example.com")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusNotFound, w.Code)
		require.NotContains(t, w.Body.String(), "MAIN_SITE")
		require.Contains(t, w.Header().Values("Vary"), "Host")
	})

	t.Run("valid secret with suspended domain fails closed 503", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/settings/public", nil)
		req.Header.Set(HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		req.Header.Set(HeaderSubsiteHost, "paused.example.com")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.Contains(t, w.Body.String(), "SUBSITE_SUSPENDED")
	})

	t.Run("valid secret with closed domain fails closed 404", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/settings/public", nil)
		req.Header.Set(HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		req.Header.Set(HeaderSubsiteHost, "closed.example.com")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "SUBSITE_INACTIVE")
	})

	t.Run("valid secret with active domain injects tenant context", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/settings/public", nil)
		req.Header.Set(HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		req.Header.Set(HeaderSubsiteHost, "ok.example.com:443")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
		require.Contains(t, w.Body.String(), `"is_subsite":true`)
		require.Contains(t, w.Body.String(), `"subsite_id":101`)
		require.Contains(t, w.Header().Values("Vary"), "Host")
	})

	t.Run("internal tls-ask bypasses tenant lookup even with valid edge secret", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.example.com", nil)
		req.Host = "127.0.0.1:8445"
		req.Header.Set(HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		req.Header.Set(HeaderSubsiteHost, "")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, "INTERNAL_TLS_ASK_REACHED", w.Body.String())
	})
}

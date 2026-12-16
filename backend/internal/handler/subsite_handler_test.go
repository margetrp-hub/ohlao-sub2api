package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type stubHandlerSubsiteRepo struct {
	service.SubsiteRepository
	subsites map[int64]*service.Subsite
	domains  map[string]*service.SubsiteDomain
}

func (s *stubHandlerSubsiteRepo) GetDomainByName(_ context.Context, domain string) (*service.SubsiteDomain, error) {
	dom, ok := s.domains[domain]
	if !ok || dom == nil {
		return nil, service.ErrSubsiteDomainNotFound
	}
	cp := *dom
	return &cp, nil
}

func (s *stubHandlerSubsiteRepo) GetSubsiteByID(_ context.Context, id int64) (*service.Subsite, error) {
	sub, ok := s.subsites[id]
	if !ok || sub == nil {
		return nil, service.ErrSubsiteNotFound
	}
	cp := *sub
	return &cp, nil
}

type stubHandlerDNS struct {
	cnames map[string]string
}

func (d *stubHandlerDNS) LookupTXT(_ context.Context, _ string) ([]string, error) {
	return nil, nil
}

func (d *stubHandlerDNS) LookupCNAME(_ context.Context, host string) (string, error) {
	key := strings.ToLower(strings.TrimSuffix(host, "."))
	return d.cnames[key], nil
}

func TestSubsiteHandler_TLSAskGate(t *testing.T) {
	gin.SetMode(gin.TestMode)

	now := time.Now().UTC()
	cfg := &config.Config{
		Subsite: config.SubsiteConfig{
			EdgeSecret:  "edge-secret-for-test-only-123456",
			CnameTarget: "edge.main.example.com",
		},
	}

	repo := &stubHandlerSubsiteRepo{
		subsites: map[int64]*service.Subsite{
			1: {ID: 1, OwnerUserID: 10, Status: service.SubsiteStatusActive, SiteName: "ActiveSite"},
			2: {ID: 2, OwnerUserID: 20, Status: service.SubsiteStatusSuspended, SiteName: "PausedSite"},
		},
		domains: map[string]*service.SubsiteDomain{
			"ok.partner.com": {
				ID:            11,
				SubsiteID:     1,
				Domain:        "ok.partner.com",
				Status:        service.SubsiteDomainStatusActive,
				DNSVerifiedAt: &now,
			},
			"paused.partner.com": {
				ID:            12,
				SubsiteID:     2,
				Domain:        "paused.partner.com",
				Status:        service.SubsiteDomainStatusActive,
				DNSVerifiedAt: &now,
			},
		},
	}

	svc := service.NewSubsiteService(repo, nil, cfg, nil)
	svc.SetDNSResolver(&stubHandlerDNS{
		cnames: map[string]string{
			"ok.partner.com":     "edge.main.example.com.",
			"paused.partner.com": "edge.main.example.com.",
		},
	})
	h := NewSubsiteHandler(svc, cfg)

	r := gin.New()
	r.GET("/internal/subsites/tls-ask", h.TLSAsk)

	t.Run("non-loopback without edge secret is forbidden", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.partner.com", nil)
		req.RemoteAddr = "198.51.100.10:5555"
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("loopback without edge secret is forbidden when edge secret configured", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.partner.com", nil)
		req.RemoteAddr = "127.0.0.1:54321"
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("valid edge secret with verified active domain succeeds", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.partner.com", nil)
		req.RemoteAddr = "198.51.100.10:5555"
		req.Header.Set(middleware2.HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
	})

	t.Run("loopback without forwarding headers succeeds when edge secret unset", func(t *testing.T) {
		unsetCfg := &config.Config{
			Subsite: config.SubsiteConfig{
				CnameTarget: "edge.main.example.com",
			},
		}
		unsetSvc := service.NewSubsiteService(repo, nil, unsetCfg, nil)
		unsetSvc.SetDNSResolver(&stubHandlerDNS{
			cnames: map[string]string{"ok.partner.com": "edge.main.example.com."},
		})
		unsetHandler := NewSubsiteHandler(unsetSvc, unsetCfg)
		unsetRouter := gin.New()
		unsetRouter.GET("/internal/subsites/tls-ask", unsetHandler.TLSAsk)

		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.partner.com", nil)
		req.RemoteAddr = "127.0.0.1:54321"
		w := httptest.NewRecorder()
		unsetRouter.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)

		proxiedReq := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=ok.partner.com", nil)
		proxiedReq.RemoteAddr = "127.0.0.1:54321"
		proxiedReq.Header.Set("X-Forwarded-For", "203.0.113.5")
		w2 := httptest.NewRecorder()
		unsetRouter.ServeHTTP(w2, proxiedReq)
		require.Equal(t, http.StatusForbidden, w2.Code)
	})

	t.Run("valid edge secret with suspended subsite is denied", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=paused.partner.com", nil)
		req.RemoteAddr = "198.51.100.10:5555"
		req.Header.Set(middleware2.HeaderSubsiteEdgeSecret, cfg.Subsite.EdgeSecret)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("unknown domain is denied", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/internal/subsites/tls-ask?domain=unknown.partner.com", nil)
		req.RemoteAddr = "127.0.0.1:54321"
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
	})
}

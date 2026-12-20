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

type tenantSubsiteRepoStub struct {
	service.SubsiteRepository
	userSubsite map[int64]*int64
}

func (r *tenantSubsiteRepoStub) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	return r.userSubsite[userID], nil
}

func TestPersonalAPIKeyMiddleware_EnforcesTenantIsolationAndOptionalJWT(t *testing.T) {
	gin.SetMode(gin.TestMode)
	defer SetPersonalAPIKeyAuthDeps(nil, nil)

	subsite10 := int64(10)
	subRepo := &tenantSubsiteRepoStub{
		userSubsite: map[int64]*int64{
			77: &subsite10, // subsite #10 user
			88: nil,        // main-site user
		},
	}
	subSvc := service.NewSubsiteService(subRepo, nil, &config.Config{}, nil)
	authSvc := &service.AuthService{}
	authSvc.SetSubsiteService(subSvc)

	stub := &personalAPIKeyAuthenticatorStub{
		fn: func(_ context.Context, rawToken, _ string) (*service.PersonalAPIKeyAuthResult, error) {
			uid := int64(77)
			if rawToken == "uak_main.secret" {
				uid = 88
			}
			return &service.PersonalAPIKeyAuthResult{
				Key: &service.UserPersonalAPIKey{
					ID:     "pk1",
					UserID: uid,
					Scopes: service.AllowedPersonalAPIKeyScopes(),
				},
				User: &service.User{
					ID:     uid,
					Role:   service.RoleUser,
					Email:  "u@example.com",
					Status: service.StatusActive,
				},
			}, nil
		},
	}
	SetPersonalAPIKeyAuthDeps(stub, nil)

	buildRouter := func(tenant *service.SubsiteTenant, optional bool) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if tenant != nil {
				c.Request = c.Request.WithContext(service.WithSubsiteTenant(c.Request.Context(), tenant))
			}
			c.Next()
		})
		if optional {
			r.Use(gin.HandlerFunc(NewOptionalJWTAuthMiddleware(authSvc, nil, nil, nil)))
		} else {
			r.Use(gin.HandlerFunc(NewJWTAuthMiddleware(authSvc, nil, nil, nil)))
		}
		r.GET("/api/v1/auth/me", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{"ok": true})
		})
		return r
	}

	t.Run("subsite user uak rejected on main site with 403 SUBSITE_ACCOUNT_MISMATCH", func(t *testing.T) {
		r := buildRouter(nil, false)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.Header.Set("Authorization", "Bearer uak_sub.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "SUBSITE_ACCOUNT_MISMATCH")
	})

	t.Run("subsite user uak rejected on inactive subsite with 403 SUBSITE_INACTIVE", func(t *testing.T) {
		r := buildRouter(&service.SubsiteTenant{ID: 10, Status: service.SubsiteStatusSuspended}, false)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.Header.Set("X-User-API-Key", "uak_sub.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "SUBSITE_INACTIVE")
	})

	t.Run("subsite user uak allowed on own active subsite", func(t *testing.T) {
		r := buildRouter(&service.SubsiteTenant{ID: 10, Status: service.SubsiteStatusActive}, false)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.Header.Set("X-User-API-Key", "uak_sub.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code)
	})

	t.Run("optional JWT also enforces tenant check on X-User-API-Key header", func(t *testing.T) {
		r := buildRouter(&service.SubsiteTenant{ID: 10, Status: service.SubsiteStatusSuspended}, true)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.Header.Set("X-User-API-Key", "uak_sub.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "SUBSITE_INACTIVE")
	})
}

func TestResolveHoneypotClientIP_IgnoresSpoofedForwardedHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	require.NoError(t, r.SetTrustedProxies(nil))

	cfg := &config.Config{}
	cfg.SetForwardedClientIPSettings(true, nil)
	r.Use(SessionBindingContext(cfg))

	var resolved string
	r.GET("/.env", func(c *gin.Context) {
		resolved = resolveHoneypotClientIP(c)
		c.Status(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodGet, "/.env", nil)
	req.RemoteAddr = "198.51.100.55:43210"
	req.Header.Set("X-Forwarded-For", "8.8.8.8")
	req.Header.Set("X-Real-IP", "1.1.1.1")
	req.Header.Set("CF-Connecting-IP", "9.9.9.9")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "198.51.100.55", resolved, "honeypot & gateway IP sharing must use trusted peer IP, never spoofable forwarding headers")
}

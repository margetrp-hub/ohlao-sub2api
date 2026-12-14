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

type stubOwnerSubsiteRepo struct {
	service.SubsiteRepository
	byOwner map[int64]*service.Subsite
}

func (s *stubOwnerSubsiteRepo) GetSubsiteByOwnerUserID(_ context.Context, ownerUserID int64) (*service.Subsite, error) {
	// Mirror the production repository: a user without an owned subsite yields
	// ErrSubsiteNotFound (not a nil, nil result), which the middleware must map to 403.
	if s.byOwner == nil {
		return nil, service.ErrSubsiteNotFound
	}
	sub, ok := s.byOwner[ownerUserID]
	if !ok || sub == nil {
		return nil, service.ErrSubsiteNotFound
	}
	cp := *sub
	return &cp, nil
}

func TestSubsiteOwnerAuth_AccessControl(t *testing.T) {
	gin.SetMode(gin.TestMode)

	repo := &stubOwnerSubsiteRepo{
		byOwner: map[int64]*service.Subsite{
			1: {ID: 10, OwnerUserID: 1, Status: service.SubsiteStatusActive, SiteName: "ActiveSite"},
			2: {ID: 20, OwnerUserID: 2, Status: service.SubsiteStatusSuspended, SiteName: "PausedSite"},
			3: {ID: 30, OwnerUserID: 3, Status: service.SubsiteStatusClosed, SiteName: "ClosedSite"},
		},
	}
	svc := service.NewSubsiteService(repo, nil, &config.Config{}, nil)

	newRouter := func(userID int64, isPersonalKey bool) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if userID > 0 {
				c.Set(string(ContextKeyUser), AuthSubject{UserID: userID})
			}
			if isPersonalKey {
				c.Set(string(ContextKeyPersonalAPIKeyID), "uak_test_key")
			}
			c.Next()
		})
		r.Use(SubsiteOwnerAuth(svc))
		r.GET("/overview", func(c *gin.Context) {
			sub, ok := GetOwnedSubsiteFromContext(c)
			require.True(t, ok)
			c.JSON(http.StatusOK, gin.H{"id": sub.ID})
		})
		r.PUT("/brand", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{"ok": true})
		})
		return r
	}

	t.Run("unauthenticated returns 401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/overview", nil)
		w := httptest.NewRecorder()
		newRouter(0, false).ServeHTTP(w, req)
		require.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("personal api key rejected 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/overview", nil)
		w := httptest.NewRecorder()
		newRouter(1, true).ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Contains(t, w.Body.String(), "SUBSITE_JWT_ONLY")
	})

	t.Run("non-owner rejected 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/overview", nil)
		w := httptest.NewRecorder()
		newRouter(999, false).ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Contains(t, w.Body.String(), "SUBSITE_OWNER_REQUIRED")
	})

	t.Run("closed subsite rejected on read", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/overview", nil)
		w := httptest.NewRecorder()
		newRouter(3, false).ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Contains(t, w.Body.String(), "SUBSITE_INACTIVE")
	})

	t.Run("suspended subsite allows GET but blocks PUT", func(t *testing.T) {
		r := newRouter(2, false)
		wGet := httptest.NewRecorder()
		r.ServeHTTP(wGet, httptest.NewRequest(http.MethodGet, "/overview", nil))
		require.Equal(t, http.StatusOK, wGet.Code)

		wPut := httptest.NewRecorder()
		r.ServeHTTP(wPut, httptest.NewRequest(http.MethodPut, "/brand", nil))
		require.Equal(t, http.StatusForbidden, wPut.Code)
		require.Contains(t, wPut.Body.String(), "SUBSITE_INACTIVE")
	})

	t.Run("active owner passes read and write", func(t *testing.T) {
		r := newRouter(1, false)
		wPut := httptest.NewRecorder()
		r.ServeHTTP(wPut, httptest.NewRequest(http.MethodPut, "/brand", nil))
		require.Equal(t, http.StatusOK, wPut.Code)
	})
}

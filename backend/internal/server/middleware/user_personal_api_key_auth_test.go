package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type personalAPIKeyAuthenticatorStub struct {
	calls int
	fn    func(ctx context.Context, rawToken, clientIP string) (*service.PersonalAPIKeyAuthResult, error)
}

func (s *personalAPIKeyAuthenticatorStub) Authenticate(ctx context.Context, rawToken, clientIP string) (*service.PersonalAPIKeyAuthResult, error) {
	s.calls++
	return s.fn(ctx, rawToken, clientIP)
}

func setupPersonalKeyTestRouter(auth PersonalAPIKeyAuthenticator, rdb *redis.Client) *gin.Engine {
	gin.SetMode(gin.TestMode)
	SetPersonalAPIKeyAuthDeps(auth, rdb)
	r := gin.New()
	mw := NewJWTAuthMiddleware(nil, nil, nil, nil)
	v1 := r.Group("/api/v1")
	v1.Use(gin.HandlerFunc(mw))

	okHandler := func(c *gin.Context) {
		subj, hasSubj := GetAuthSubjectFromContext(c)
		role, _ := GetUserRoleFromContext(c)
		keyID, isPersonal := GetPersonalAPIKeyIDFromContext(c)
		c.JSON(http.StatusOK, gin.H{
			"user_id":     subj.UserID,
			"has_subject": hasSubj,
			"role":        role,
			"is_personal": isPersonal,
			"key_id":      keyID,
		})
	}

	v1.GET("/auth/me", okHandler)
	v1.GET("/keys", okHandler)
	v1.POST("/keys", okHandler)
	v1.GET("/user/personal-keys", okHandler)
	v1.PUT("/user/password", okHandler)
	v1.POST("/user/totp/enable", okHandler)
	v1.POST("/user/aff/transfer", okHandler)
	return r
}

func TestPersonalAPIKeyMiddleware_AuthScopesAndDefaultDeny(t *testing.T) {
	defer SetPersonalAPIKeyAuthDeps(nil, nil)

	stub := &personalAPIKeyAuthenticatorStub{
		fn: func(_ context.Context, rawToken, clientIP string) (*service.PersonalAPIKeyAuthResult, error) {
			if rawToken == "uak_bad" {
				return nil, service.ErrPersonalAPIKeyUnauthorized
			}
			if clientIP == "198.51.100.99" {
				return nil, service.ErrPersonalAPIKeyIPDenied
			}
			return &service.PersonalAPIKeyAuthResult{
				Key: &service.UserPersonalAPIKey{
					ID:     "key123",
					UserID: 77,
					Scopes: service.AllowedPersonalAPIKeyScopes()[:2], // 仅 profile:read 与 keys:read
				},
				User: &service.User{
					ID:          77,
					Role:        service.RoleUser,
					Email:       "partner@example.com",
					Concurrency: 9,
					Status:      service.StatusActive,
				},
			}, nil
		},
	}
	r := setupPersonalKeyTestRouter(stub, nil)

	t.Run("bearer uak token succeeds on allowed route", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.Header.Set("Authorization", "Bearer uak_key123.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code)

		var body map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Equal(t, float64(77), body["user_id"])
		require.Equal(t, true, body["is_personal"])
		require.Equal(t, "key123", body["key_id"])
	})

	t.Run("X-User-API-Key header works for keys:read", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/keys", nil)
		req.Header.Set("X-User-API-Key", "uak_key123.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code)
	})

	t.Run("missing scope returns 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/keys", nil)
		req.Header.Set("Authorization", "Bearer uak_key123.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "INSUFFICIENT_SCOPE")
	})

	t.Run("sensitive routes denied by default even when key is valid", func(t *testing.T) {
		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/v1/user/personal-keys"},
			{http.MethodPut, "/api/v1/user/password"},
			{http.MethodPost, "/api/v1/user/totp/enable"},
			{http.MethodPost, "/api/v1/user/aff/transfer"},
		} {
			req := httptest.NewRequest(tc.method, tc.path, nil)
			req.Header.Set("Authorization", "Bearer uak_key123.secret")
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			require.Equal(t, http.StatusForbidden, rec.Code, "expected 403 for %s %s", tc.method, tc.path)
			require.Contains(t, rec.Body.String(), "PERSONAL_KEY_ROUTE_FORBIDDEN")
		}
	})

	t.Run("IP denied returns 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.RemoteAddr = "198.51.100.99:44321"
		req.Header.Set("X-User-API-Key", "uak_key123.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "PERSONAL_KEY_IP_DENIED")
	})

	t.Run("regular jwt path unaffected when no authorization header", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
		require.Contains(t, rec.Body.String(), "UNAUTHORIZED")
	})
}

func TestPersonalAPIKeyMiddleware_BruteForceLockout(t *testing.T) {
	defer SetPersonalAPIKeyAuthDeps(nil, nil)

	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	stub := &personalAPIKeyAuthenticatorStub{
		fn: func(_ context.Context, rawToken, clientIP string) (*service.PersonalAPIKeyAuthResult, error) {
			return nil, service.ErrPersonalAPIKeyUnauthorized
		},
	}
	r := setupPersonalKeyTestRouter(stub, rdb)

	for i := 0; i < personalKeyMaxFailures; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
		req.RemoteAddr = "198.51.100.7:12345"
		req.Header.Set("Authorization", "Bearer uak_wrong.secret")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
	}
	require.Equal(t, personalKeyMaxFailures, stub.calls)

	// 第 16 次应被 Redis 锁定直接 429 拦截，不再调用 Authenticator
	req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	req.RemoteAddr = "198.51.100.7:12345"
	req.Header.Set("Authorization", "Bearer uak_wrong.secret")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusTooManyRequests, rec.Code)
	require.Equal(t, personalKeyMaxFailures, stub.calls)
}

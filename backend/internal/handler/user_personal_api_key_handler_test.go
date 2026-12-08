package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type personalKeyHandlerRepoStub struct {
	mu    sync.Mutex
	items map[string]*service.UserPersonalAPIKey
}

func newPersonalKeyHandlerRepoStub() *personalKeyHandlerRepoStub {
	return &personalKeyHandlerRepoStub{items: make(map[string]*service.UserPersonalAPIKey)}
}

func (r *personalKeyHandlerRepoStub) Create(_ context.Context, key *service.UserPersonalAPIKey) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *key
	r.items[key.ID] = &cp
	return nil
}
func (r *personalKeyHandlerRepoStub) GetByID(_ context.Context, id string) (*service.UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.RevokedAt != nil {
		return nil, service.ErrPersonalAPIKeyNotFound
	}
	return k, nil
}
func (r *personalKeyHandlerRepoStub) ListByUserID(_ context.Context, userID int64) ([]*service.UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]*service.UserPersonalAPIKey, 0)
	for _, k := range r.items {
		if k.UserID == userID && k.RevokedAt == nil {
			out = append(out, k)
		}
	}
	return out, nil
}
func (r *personalKeyHandlerRepoStub) CountActiveByUserID(_ context.Context, userID int64) (int, error) {
	list, _ := r.ListByUserID(context.Background(), userID)
	return len(list), nil
}
func (r *personalKeyHandlerRepoStub) Update(_ context.Context, userID int64, id string, patch *service.UserPersonalAPIKeyUpdateInput, updatedAt time.Time) (*service.UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.UserID != userID || k.RevokedAt != nil {
		return nil, service.ErrPersonalAPIKeyNotFound
	}
	if patch.Name != nil {
		k.Name = *patch.Name
	}
	if patch.Enabled != nil {
		k.Enabled = *patch.Enabled
	}
	k.UpdatedAt = updatedAt
	return k, nil
}
func (r *personalKeyHandlerRepoStub) Revoke(_ context.Context, userID int64, id string, revokedAt time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.UserID != userID || k.RevokedAt != nil {
		return service.ErrPersonalAPIKeyNotFound
	}
	ts := revokedAt
	k.RevokedAt = &ts
	k.Enabled = false
	return nil
}
func (r *personalKeyHandlerRepoStub) TouchLastUsed(context.Context, string, string, string, time.Time, time.Duration) error {
	return nil
}

func setupPersonalKeyHandlerEngine(h *UserPersonalAPIKeyHandler, asPersonalKey bool) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 55, Concurrency: 4})
		if asPersonalKey {
			c.Set(string(middleware2.ContextKeyPersonalAPIKeyID), "uak_self_id")
		}
		c.Next()
	})
	g := r.Group("/api/v1/user/personal-keys")
	g.GET("", h.List)
	g.POST("", h.Create)
	g.PATCH("/:id", h.Update)
	g.DELETE("/:id", h.Revoke)
	return r
}

type personalKeyUserLoaderStub struct {
	user *service.User
}

func (s *personalKeyUserLoaderStub) GetByID(_ context.Context, id int64) (*service.User, error) {
	if s.user != nil && s.user.ID == id {
		return s.user, nil
	}
	return nil, service.ErrPersonalAPIKeyNotFound
}

func TestUserPersonalAPIKeyHandler_JWTCRUDAndSelfEscalationBlock(t *testing.T) {
	user55 := &service.User{ID: 55, Status: service.StatusActive, Role: service.RoleUser, Email: "u55@example.com"}
	require.NoError(t, user55.SetPassword("SecretPass#55"))
	svc := service.NewUserPersonalAPIKeyService(newPersonalKeyHandlerRepoStub(), &personalKeyUserLoaderStub{user: user55})
	h := NewUserPersonalAPIKeyHandler(svc)

	// 1. 禁止个人密钥调用自我管理接口
	rBlocked := setupPersonalKeyHandlerEngine(h, true)
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/api/v1/user/personal-keys", ""},
		{http.MethodPost, "/api/v1/user/personal-keys", `{"name":"x","scopes":["profile:read"]}`},
		{http.MethodPatch, "/api/v1/user/personal-keys/k1", `{"name":"y"}`},
		{http.MethodDelete, "/api/v1/user/personal-keys/k1", ""},
	} {
		req := httptest.NewRequest(tc.method, tc.path, bytes.NewBufferString(tc.body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		rBlocked.ServeHTTP(rec, req)
		require.Equal(t, http.StatusForbidden, rec.Code)
	}

	// 2. JWT 用户完整 CRUD（校验密码二次确认）
	rJWT := setupPersonalKeyHandlerEngine(h, false)

	// 缺少密码返回 400
	reqNoPwd := httptest.NewRequest(http.MethodPost, "/api/v1/user/personal-keys", bytes.NewBufferString(`{"name":"portal-a","scopes":["profile:read"]}`))
	reqNoPwd.Header.Set("Content-Type", "application/json")
	recNoPwd := httptest.NewRecorder()
	rJWT.ServeHTTP(recNoPwd, reqNoPwd)
	require.Equal(t, http.StatusBadRequest, recNoPwd.Code)

	// 错误密码返回 401
	reqBadPwd := httptest.NewRequest(http.MethodPost, "/api/v1/user/personal-keys", bytes.NewBufferString(`{"name":"portal-a","scopes":["profile:read"],"password":"wrong"}`))
	reqBadPwd.Header.Set("Content-Type", "application/json")
	recBadPwd := httptest.NewRecorder()
	rJWT.ServeHTTP(recBadPwd, reqBadPwd)
	require.Equal(t, http.StatusUnauthorized, recBadPwd.Code)

	createBody := `{"name":"portal-a","description":"ext portal","scopes":["profile:read","usage:read"],"allowed_ips":["198.51.100.0/24"],"password":"SecretPass#55"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/user/personal-keys", bytes.NewBufferString(createBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	rJWT.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var createResp struct {
		Data struct {
			Key          service.UserPersonalAPIKey `json:"key"`
			PlaintextKey string                     `json:"plaintext_key"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &createResp))
	require.NotEmpty(t, createResp.Data.PlaintextKey)
	keyID := createResp.Data.Key.ID
	require.NotEmpty(t, keyID)

	// List
	reqList := httptest.NewRequest(http.MethodGet, "/api/v1/user/personal-keys", nil)
	recList := httptest.NewRecorder()
	rJWT.ServeHTTP(recList, reqList)
	require.Equal(t, http.StatusOK, recList.Code)
	require.Contains(t, recList.Body.String(), keyID)

	// Update
	reqPatch := httptest.NewRequest(http.MethodPatch, "/api/v1/user/personal-keys/"+keyID, bytes.NewBufferString(`{"name":"portal-b","enabled":false}`))
	reqPatch.Header.Set("Content-Type", "application/json")
	recPatch := httptest.NewRecorder()
	rJWT.ServeHTTP(recPatch, reqPatch)
	require.Equal(t, http.StatusOK, recPatch.Code)
	require.Contains(t, recPatch.Body.String(), "portal-b")

	// Revoke
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/v1/user/personal-keys/"+keyID, nil)
	recDel := httptest.NewRecorder()
	rJWT.ServeHTTP(recDel, reqDel)
	require.Equal(t, http.StatusOK, recDel.Code)

	// 再次删除同一 key 返回 404
	reqDel2 := httptest.NewRequest(http.MethodDelete, "/api/v1/user/personal-keys/"+keyID, nil)
	recDel2 := httptest.NewRecorder()
	rJWT.ServeHTTP(recDel2, reqDel2)
	require.Equal(t, http.StatusNotFound, recDel2.Code)
}

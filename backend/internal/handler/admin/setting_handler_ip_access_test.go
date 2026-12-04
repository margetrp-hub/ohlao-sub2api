//go:build unit

package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type inboundIPHandlerRepoStub struct {
	mu     sync.Mutex
	values map[string]string
}

func (r *inboundIPHandlerRepoStub) Get(_ context.Context, key string) (*service.Setting, error) {
	v, err := r.GetValue(context.Background(), key)
	if err != nil {
		return nil, err
	}
	return &service.Setting{Key: key, Value: v}, nil
}

func (r *inboundIPHandlerRepoStub) GetValue(_ context.Context, key string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	v, ok := r.values[key]
	if !ok {
		return "", service.ErrSettingNotFound
	}
	return v, nil
}

func (r *inboundIPHandlerRepoStub) Set(_ context.Context, key, value string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.values == nil {
		r.values = make(map[string]string)
	}
	r.values[key] = value
	return nil
}

func (r *inboundIPHandlerRepoStub) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := r.values[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

func (r *inboundIPHandlerRepoStub) SetMultiple(_ context.Context, settings map[string]string) error {
	for k, v := range settings {
		_ = r.Set(context.Background(), k, v)
	}
	return nil
}

func (r *inboundIPHandlerRepoStub) GetAll(_ context.Context) (map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make(map[string]string, len(r.values))
	for k, v := range r.values {
		out[k] = v
	}
	return out, nil
}

func (r *inboundIPHandlerRepoStub) Delete(_ context.Context, key string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.values, key)
	return nil
}

func TestSettingHandler_InboundIPAccessSelfLockAndReview(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &inboundIPHandlerRepoStub{values: map[string]string{}}
	cfg := &config.Config{
		Totp: config.TotpConfig{
			EncryptionKey:           "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			EncryptionKeyConfigured: true,
		},
		APIKeyAuth: config.APIKeyAuthCacheConfig{
			InvalidAbuse: config.InvalidAuthAbuseConfig{
				Enabled: true, Threshold: 120, WindowSeconds: 60, BlockSeconds: 60, Capacity: 1024,
			},
		},
	}
	settingSvc := service.NewSettingService(repo, cfg)
	apiKeySvc := service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg)
	settingSvc.SetOnInboundIPAccessUpdate(func(next service.InboundIPAccessSettings) {
		apiKeySvc.ApplyInvalidAuthAbuseConfig(next.InvalidAuthAbuse)
	})

	h := NewSettingHandler(settingSvc, nil, nil, nil, nil, nil, nil)
	h.SetAPIKeyService(apiKeySvc)

	// 1. PUT 自锁拦截
	selfLockBody, _ := json.Marshal(map[string]any{
		"enabled":     true,
		"trusted_ips": []string{},
		"blocked_ips": []map[string]string{{"value": "203.0.113.42", "note": "me"}},
	})
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPut, "/api/v1/admin/settings/inbound-ip-access", bytes.NewReader(selfLockBody))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Request.RemoteAddr = "203.0.113.42:9999"
	h.UpdateInboundIPAccessSettings(c)
	require.Equal(t, http.StatusBadRequest, rec.Code)

	// 2. PUT 合法配置 + 调整 invalid_auth_abuse 并从 GET 确认热统计与 Token 不泄露
	validBody, _ := json.Marshal(map[string]any{
		"enabled":     true,
		"trusted_ips": []string{"203.0.113.42"},
		"blocked_ips": []map[string]string{{"value": "173.249.209.85", "note": "loop"}},
		"invalid_auth_abuse": map[string]any{
			"enabled":        true,
			"threshold":      20,
			"window_seconds": 300,
			"block_seconds":  3600,
			"capacity":       4096,
		},
		"self_service": map[string]any{
			"enabled":                      true,
			"recharge_per_slot":            100,
			"max_slots_per_user":           5,
			"allow_manual_review":          true,
			"sync_whitelist_to_cloudflare": false,
		},
		"cloudflare": map[string]any{
			"enabled":   false,
			"zone_id":   "1856ba965c4984425814850fcf62d267",
			"api_token": "super-secret-token",
		},
	})
	recPut := httptest.NewRecorder()
	cPut, _ := gin.CreateTestContext(recPut)
	cPut.Request = httptest.NewRequest(http.MethodPut, "/api/v1/admin/settings/inbound-ip-access", bytes.NewReader(validBody))
	cPut.Request.Header.Set("Content-Type", "application/json")
	cPut.Request.RemoteAddr = "203.0.113.42:9999"
	h.UpdateInboundIPAccessSettings(cPut)
	require.Equal(t, http.StatusOK, recPut.Code)
	require.NotContains(t, recPut.Body.String(), "super-secret-token")

	// 3. GET 校验返回结构体（含 api_token_configured=true，不回显明文）
	recGet := httptest.NewRecorder()
	cGet, _ := gin.CreateTestContext(recGet)
	cGet.Request = httptest.NewRequest(http.MethodGet, "/api/v1/admin/settings/inbound-ip-access", nil)
	cGet.Request.RemoteAddr = "203.0.113.42:9999"
	h.GetInboundIPAccessSettings(cGet)
	require.Equal(t, http.StatusOK, recGet.Code)
	var getEnv struct {
		Code int `json:"code"`
		Data struct {
			Enabled          bool `json:"enabled"`
			InvalidAuthAbuse struct {
				Threshold int `json:"threshold"`
			} `json:"invalid_auth_abuse"`
			Cloudflare struct {
				APITokenConfigured bool `json:"api_token_configured"`
			} `json:"cloudflare"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(recGet.Body.Bytes(), &getEnv))
	require.Equal(t, 20, getEnv.Data.InvalidAuthAbuse.Threshold)
	require.True(t, getEnv.Data.Cloudflare.APITokenConfigured)

	// 4. 提交一个待人工审批的用户白名单并由管理员审批通过
	_, err := settingSvc.SubmitUserIPWhitelist(cGet.Request.Context(), &service.User{ID: 9, Email: "u@example.com", TotalRecharged: 0}, "198.51.100.77", "home")
	require.NoError(t, err)
	entries, err := settingSvc.ListUserIPWhitelistEntries(cGet.Request.Context())
	require.NoError(t, err)
	require.Len(t, entries, 1)

	reviewBody, _ := json.Marshal(map[string]string{"action": "approve"})
	recRev := httptest.NewRecorder()
	cRev, _ := gin.CreateTestContext(recRev)
	cRev.Params = gin.Params{{Key: "id", Value: entries[0].ID}}
	cRev.Request = httptest.NewRequest(http.MethodPost, "/api/v1/admin/settings/inbound-ip-access/requests/"+entries[0].ID+"/review", bytes.NewReader(reviewBody))
	cRev.Request.Header.Set("Content-Type", "application/json")
	h.ReviewUserIPWhitelistEntry(cRev)
	require.Equal(t, http.StatusOK, recRev.Code)
	require.True(t, settingSvc.IsTrustedInboundIP(cRev.Request.Context(), "198.51.100.77"))
}

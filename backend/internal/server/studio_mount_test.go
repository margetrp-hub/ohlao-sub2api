package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type studioMountSettingRepoStub struct {
	values map[string]string
}

func (s *studioMountSettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	if v, ok := s.values[key]; ok {
		return v, nil
	}
	return "", service.ErrSettingNotFound
}
func (s *studioMountSettingRepoStub) Set(context.Context, string, string) error   { return nil }
func (s *studioMountSettingRepoStub) SetMultiple(context.Context, map[string]string) error { return nil }
func (s *studioMountSettingRepoStub) Get(context.Context, string) (*service.Setting, error) {
	return nil, service.ErrSettingNotFound
}
func (s *studioMountSettingRepoStub) GetAll(context.Context) (map[string]string, error) {
	return map[string]string{}, nil
}
func (s *studioMountSettingRepoStub) GetMultiple(context.Context, []string) (map[string]string, error) {
	return map[string]string{}, nil
}
func (s *studioMountSettingRepoStub) Delete(context.Context, string) error { return nil }

func TestMountEmbeddedStudio_TenantAndSwitchGates(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv("STUDIO_DATA_DIR", t.TempDir())

	repo := &studioMountSettingRepoStub{values: map[string]string{
		service.SettingKeyStudioEnabled:                "true",
		service.SettingKeyStudioAllowPersonalProviders: "false",
	}}
	settingSvc := service.NewSettingService(repo, &config.Config{})

	r := gin.New()
	r.GET("/api/v1/auth/me", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"code": 0, "data": gin.H{"id": 99, "username": "studio-user"}})
	})
	shutdown := mountEmbeddedStudio(r, settingSvc, &config.Config{})
	require.NotNil(t, shutdown)
	defer shutdown()

	// 1. Main site with studio enabled -> /studio-api/gateway/config returns siteUrl and allowPersonalProviders=false.
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "https://main.example.com/studio-api/gateway/config", nil)
	r.ServeHTTP(w, req)
	require.Equal(t, http.StatusOK, w.Code)
	var cfgResp map[string]any
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &cfgResp))
	require.Equal(t, false, cfgResp["allowPersonalProviders"])
	require.Equal(t, "https://main.example.com", cfgResp["siteUrl"])

	// 2. Unauthorized subsite tenant -> 403 STUDIO_DISABLED.
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodGet, "https://sub.example.com/studio-api/gateway/config", nil)
	req2 = req2.WithContext(service.WithSubsiteTenant(req2.Context(), &service.SubsiteTenant{
		ID:            7,
		Status:        service.SubsiteStatusActive,
		AllowStudio:   false,
		StudioEnabled: false,
	}))
	r.ServeHTTP(w2, req2)
	require.Equal(t, http.StatusForbidden, w2.Code)
	require.Contains(t, w2.Body.String(), "STUDIO_DISABLED")

	// 3. Global studio disabled -> 403 STUDIO_DISABLED on main site too.
	repo.values[service.SettingKeyStudioEnabled] = "false"
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, httptest.NewRequest(http.MethodGet, "https://main.example.com/studio-api/gateway/config", nil))
	require.Equal(t, http.StatusForbidden, w3.Code)

	// 4. ginInProcessTransport rejects recursive /studio-api or admin paths.
	tr := &ginInProcessTransport{engine: r}
	_, err := tr.RoundTrip(httptest.NewRequest(http.MethodGet, "http://sub2api.internal/studio-api/health", nil))
	require.Error(t, err)
	_, err = tr.RoundTrip(httptest.NewRequest(http.MethodGet, "http://sub2api.internal/api/v1/admin/settings", nil))
	require.Error(t, err)
}

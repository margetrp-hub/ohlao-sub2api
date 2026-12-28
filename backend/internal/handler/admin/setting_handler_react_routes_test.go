//go:build unit

package admin

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestUpdateSettingsFrontendReactRoutesValidationRollbackAndAudit(t *testing.T) {
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{})
	h.settingService = service.NewSettingService(repo, &config.Config{
		Server: config.ServerConfig{
			FrontendReactRoutes: []string{"/docs"},
		},
	})

	// 1. Before any DB write, GET falls back to env/config FRONTEND_REACT_ROUTES.
	getRec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(getRec)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/admin/settings", nil)
	h.GetSettings(c)
	require.Equal(t, http.StatusOK, getRec.Code)
	var getResp struct {
		Data struct {
			FrontendReactRoutes []string `json:"frontend_react_routes"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(getRec.Body.Bytes(), &getResp))
	require.Equal(t, []string{"/docs"}, getResp.Data.FrontendReactRoutes)

	// 2. Reject protected Admin route.
	badRec := doUpdateSettings(t, h, map[string]any{
		"frontend_react_routes": []string{"/admin/settings"},
	}, nil)
	require.Equal(t, http.StatusBadRequest, badRec.Code)

	// 3. Save normalized Batch 1 routes and verify audit log records frontend_react_routes.
	var auditBuf bytes.Buffer
	origLogger := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&auditBuf, nil)))
	defer slog.SetDefault(origLogger)

	goodRec := doUpdateSettings(t, h, map[string]any{
		"frontend_react_routes": []string{" /model-plaza/ ", "/catalog", "/model-plaza", "/docs"},
	}, nil)
	require.Equal(t, http.StatusOK, goodRec.Code)
	require.JSONEq(t, `["/model-plaza","/catalog","/docs"]`, repo.values[service.SettingKeyFrontendReactRoutes])
	require.Contains(t, auditBuf.String(), `"frontend_react_routes"`)

	// 4. Omitting frontend_react_routes preserves existing DB value.
	omitRec := doUpdateSettings(t, h, map[string]any{
		"site_name": "OHLao",
	}, nil)
	require.Equal(t, http.StatusOK, omitRec.Code)
	require.JSONEq(t, `["/model-plaza","/catalog","/docs"]`, repo.values[service.SettingKeyFrontendReactRoutes])

	// 5. One-click rollback to [] persists "[]" in DB and overrides env fallback.
	rollbackRec := doUpdateSettings(t, h, map[string]any{
		"frontend_react_routes": []string{},
	}, nil)
	require.Equal(t, http.StatusOK, rollbackRec.Code)
	require.JSONEq(t, `[]`, repo.values[service.SettingKeyFrontendReactRoutes])
	require.Empty(t, h.settingService.GetFrontendReactRoutes(c.Request.Context()))
}

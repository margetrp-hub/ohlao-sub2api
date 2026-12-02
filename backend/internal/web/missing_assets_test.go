//go:build embed

package web

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEmbeddedFrontendMissingAssets(t *testing.T) {
	distFS, err := fs.Sub(frontendFS, "dist")
	require.NoError(t, err)
	entries, err := fs.ReadDir(distFS, "assets")
	require.NoError(t, err)
	assetPath := ""
	for _, entry := range entries {
		candidate := "assets/" + entry.Name()
		if !entry.IsDir() && strings.HasSuffix(candidate, ".js") && isFingerprintedEmbeddedAssetPath(candidate) {
			assetPath = candidate
			break
		}
	}
	require.NotEmpty(t, assetPath)
	assetBody, err := fs.ReadFile(distFS, assetPath)
	require.NoError(t, err)

	for _, mode := range []string{"settings_injection", "legacy"} {
		t.Run(mode, func(t *testing.T) {
			provider := &mockSettingsProvider{settings: map[string]string{"site_name": "OH LAO"}}
			server, err := NewFrontendServer(provider)
			require.NoError(t, err)
			handler := server.Middleware()
			if mode == "legacy" {
				handler = ServeEmbeddedFrontend()
			}
			router := gin.New()
			router.Use(handler)

			t.Run("existing_hashed_asset", func(t *testing.T) {
				w := httptest.NewRecorder()
				router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+assetPath, nil))
				assert.Equal(t, http.StatusOK, w.Code)
				assert.Equal(t, staticAssetsCacheControl, w.Header().Get("Cache-Control"))
				assert.NotContains(t, w.Header().Get("Content-Type"), "text/html")
				assert.Equal(t, assetBody, w.Body.Bytes())
			})

			for _, path := range []string{"/assets/missing-old-AbCd1234.js", "/assets/missing-old-AbCd1234.css?v=1", "/assets/vendor/missing-AbCd1234.js"} {
				for _, method := range []string{http.MethodGet, http.MethodHead} {
					t.Run(method+path, func(t *testing.T) {
						w := httptest.NewRecorder()
						req := httptest.NewRequest(method, path, nil)
						req.Header.Set("If-None-Match", "*")
						router.ServeHTTP(w, req)
						assert.Equal(t, http.StatusNotFound, w.Code)
						assert.Equal(t, "no-store", w.Header().Get("Cache-Control"))
						assert.Equal(t, "nosniff", w.Header().Get("X-Content-Type-Options"))
						assert.Empty(t, w.Header().Get("ETag"))
						assert.NotContains(t, w.Header().Get("Content-Type"), "text/html")
						assert.NotContains(t, w.Body.String(), "<!doctype html>")
						assert.NotContains(t, w.Body.String(), "window.__APP_CONFIG__")
					})
				}
			}
			assert.Zero(t, provider.called, "missing assets must not render or cache the SPA document")

			for _, path := range []string{"/", "/login", "/admin/users", "/assets-settings"} {
				t.Run("spa"+path, func(t *testing.T) {
					w := httptest.NewRecorder()
					router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
					assert.Equal(t, http.StatusOK, w.Code)
					assert.Contains(t, w.Header().Get("Content-Type"), "text/html")
					assert.Contains(t, w.Body.String(), "<!doctype html>")
				})
			}
		})
	}
}

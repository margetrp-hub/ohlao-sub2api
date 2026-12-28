//go:build embed

package web

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type stubPublicSettingsProvider struct {
	payload any
}

func (p *stubPublicSettingsProvider) GetPublicSettingsForInjection(ctx context.Context) (any, error) {
	return p.payload, nil
}

func TestFrontendServer_DualPlaneReactRouteDispatch(t *testing.T) {
	mockFS := fstest.MapFS{
		"index.html": {
			Data: []byte(`<!doctype html><html><head><title>Sub2API</title></head><body><div id="app">VUE</div></body></html>`),
		},
		"react/index.html": {
			Data: []byte(`<!doctype html><html><head><title>Sub2API</title></head><body><div id="root">REACT19</div></body></html>`),
		},
		"react/assets/index-Ab12Cd34.js": {
			Data: []byte(`console.log("react-bundle")`),
		},
	}

	provider := &stubPublicSettingsProvider{
		payload: map[string]any{
			"site_name":             "OHLao",
			"frontend_react_routes": []string{"/model-plaza", "/docs"},
		},
	}

	srv, err := newFrontendServerFromFS(mockFS, provider)
	require.NoError(t, err)
	srv.overrideDir = ""

	activeRoutes := []string{}
	srv.SetReactRoutesProvider(func(ctx context.Context) []string {
		return activeRoutes
	})

	router := gin.New()
	router.Use(srv.Middleware())

	// 1. Default empty routes -> 100% Vue.
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="app">VUE</div>`)
	require.Contains(t, w.Body.String(), `window.__APP_CONFIG__=`)

	// 2. Enable /model-plaza & /docs + InvalidateCache() -> hot switch with zero restart.
	activeRoutes = []string{"/model-plaza", "/docs"}
	srv.InvalidateCache()

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="root">REACT19</div>`)
	require.Contains(t, w.Body.String(), `window.__APP_CONFIG__=`)

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/docs/quick-start", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="root">REACT19</div>`)

	// 3. Unmigrated C-side & Admin routes stay on Vue even when React routes are active.
	for _, vuePath := range []string{"/dashboard", "/admin/settings", "/subsite-admin", "/setup"} {
		w = httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, vuePath, nil))
		require.Equal(t, http.StatusOK, w.Code, vuePath)
		require.Contains(t, w.Body.String(), `<div id="app">VUE</div>`, vuePath)
	}

	// 4. React fingerprinted asset gets immutable cache; missing React asset returns 404 + no-store.
	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/react/assets/index-Ab12Cd34.js", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, staticAssetsCacheControl, w.Header().Get("Cache-Control"))
	require.Contains(t, w.Body.String(), "react-bundle")

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/react/assets/missing-12345678.js", nil))
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Equal(t, missingAssetCacheControl, w.Header().Get("Cache-Control"))

	// 5. One-click rollback to empty [] + InvalidateCache() immediately returns to Vue.
	activeRoutes = []string{}
	srv.InvalidateCache()

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="app">VUE</div>`)
}

func TestFrontendServer_GracefulVueFallbackWithoutReactBundle(t *testing.T) {
	mockFS := fstest.MapFS{
		"index.html": {
			Data: []byte(`<!doctype html><html><head><title>Sub2API</title></head><body><div id="app">VUE_ONLY</div></body></html>`),
		},
	}
	provider := &stubPublicSettingsProvider{payload: map[string]any{"site_name": "OHLao"}}
	srv, err := newFrontendServerFromFS(mockFS, provider)
	require.NoError(t, err)
	srv.overrideDir = ""
	srv.SetReactRoutesProvider(func(ctx context.Context) []string {
		return []string{"/model-plaza"}
	})

	router := gin.New()
	router.Use(srv.Middleware())

	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="app">VUE_ONLY</div>`)
}

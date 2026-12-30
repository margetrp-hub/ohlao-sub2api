//go:build embed

package web

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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

func TestFrontendServer_SinglePlaneReactCSideAndVueAdmin(t *testing.T) {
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
			"frontend_react_routes": []string{},
		},
	}

	srv, err := newFrontendServerFromFS(mockFS, provider)
	require.NoError(t, err)
	srv.overrideDir = ""
	srv.SetReactRoutesProvider(func(ctx context.Context) []string {
		return []string{}
	})

	router := gin.New()
	router.Use(srv.Middleware())

	// 1. ALL C-side routes permanently serve React 19 by default without any gray switch config.
	for _, reactPath := range []string{
		"/",
		"/home",
		"/dashboard",
		"/keys",
		"/usage",
		"/model-plaza",
		"/docs/quick-start",
		"/subsite-admin/overview",
		"/subsite-apply",
		"/team",
		"/login",
		"/purchase",
		"/keys?__plane=vue",
	} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, reactPath, nil))
		require.Equal(t, http.StatusOK, w.Code, reactPath)
		require.Contains(t, w.Body.String(), `<div id="root">REACT19</div>`, reactPath)
		require.Contains(t, w.Body.String(), `window.__APP_CONFIG__=`, reactPath)
	}

	// 2. Admin & Setup ALWAYS stay on Vue 3 (even if ?__plane=react is passed).
	for _, vuePath := range []string{
		"/admin",
		"/admin/dashboard",
		"/admin/settings",
		"/admin/settings?__plane=react",
		"/setup",
		"/setup?__plane=react",
	} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, vuePath, nil))
		require.Equal(t, http.StatusOK, w.Code, vuePath)
		require.Contains(t, w.Body.String(), `<div id="app">VUE</div>`, vuePath)
	}

	// 3. React fingerprinted asset gets immutable cache; missing React asset returns 404 + no-store.
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/react/assets/index-Ab12Cd34.js", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, staticAssetsCacheControl, w.Header().Get("Cache-Control"))
	require.Contains(t, w.Body.String(), "react-bundle")

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/react/assets/missing-12345678.js", nil))
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Equal(t, missingAssetCacheControl, w.Header().Get("Cache-Control"))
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

	router := gin.New()
	router.Use(srv.Middleware())

	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="app">VUE_ONLY</div>`)
}

func TestFrontendServer_ReactIndexHTMLCommentsDoNotSwallowBody(t *testing.T) {
	adversarialReactHTML := []byte(`<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <!-- Injection notes: <title> and </head> mentioned inside comment must never corrupt markup -->
    <title>Sub2API - AI API Gateway</title>
    <script type="module" crossorigin src="/react/assets/index-test.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`)

	realIndexHTML, err := os.ReadFile(filepath.Join("..", "..", "..", "frontend-react", "index.html"))
	require.NoError(t, err)

	for _, tc := range []struct {
		name string
		html []byte
	}{
		{name: "adversarial-comment-with-title-tag", html: adversarialReactHTML},
		{name: "real-frontend-react-index-html", html: realIndexHTML},
	} {
		t.Run(tc.name, func(t *testing.T) {
			mockFS := fstest.MapFS{
				"index.html":       {Data: []byte(`<!doctype html><html><head><title>Vue</title></head><body><div id="app"></div></body></html>`)},
				"react/index.html": {Data: tc.html},
			}
			provider := &stubPublicSettingsProvider{
				payload: map[string]any{
					"site_name": "OHLAO AI",
					"site_logo": "https://ohlaoai.com/ohlaoo-assets/site-logo.png",
				},
			}
			srv, srvErr := newFrontendServerFromFS(mockFS, provider)
			require.NoError(t, srvErr)
			srv.overrideDir = ""

			router := gin.New()
			router.Use(srv.Middleware())

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/docs", nil)
			req.Host = "ohlaoai.com"
			router.ServeHTTP(w, req)

			require.Equal(t, http.StatusOK, w.Code)
			body := w.Body.Bytes()
			require.Equal(t, bytes.Count(body, []byte("<!--")), bytes.Count(body, []byte("-->")), "HTML comments must stay balanced")
			require.Contains(t, string(body), `<div id="root"></div>`)
			require.Contains(t, string(body), `<title>开发文档与接入指南 - OHLAO AI</title>`)
			require.Contains(t, string(body), `window.__APP_CONFIG__=`)
			require.Contains(t, string(body), `<noscript>`)
			require.NotEqual(t, -1, findHTMLTagOutsideComments(body, []byte(`<div id="root"></div>`)), "#root must never be swallowed inside an HTML comment")
			require.NotEqual(t, -1, findHTMLTagOutsideComments(body, []byte(`<title>开发文档与接入指南 - OHLAO AI</title>`)))
		})
	}
}

func TestFrontendServer_NativeReactStudioRefreshAndAssetPreservation(t *testing.T) {
	mockFS := fstest.MapFS{
		"index.html":                     {Data: []byte(`<!doctype html><html><head><title>Vue</title></head><body><div id="app">VUE</div></body></html>`)},
		"react/index.html":               {Data: []byte(`<!doctype html><html><head><title>React</title></head><body><div id="root">REACT19</div></body></html>`)},
		"studio/studio.html":             {Data: []byte(`<html><script>window.studio=true</script></html>`)},
		"studio/studio-assets/model.svg": {Data: []byte(`<svg></svg>`)},
	}
	provider := &stubPublicSettingsProvider{payload: map[string]any{"site_name": "OHLao"}}
	srv, err := newFrontendServerFromFS(mockFS, provider)
	require.NoError(t, err)
	srv.overrideDir = ""
	studioOpen := true
	srv.SetEmbeddedAppGates(func(context.Context) bool { return studioOpen }, nil)

	router := gin.New()
	router.Use(srv.Middleware())

	// Direct browser refresh on /studio serves React 19 native host by default (no 307 redirect to /studio/).
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/studio", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<div id="root">REACT19</div>`)

	// Embedded /studio/* assets and studio.html stay served from dist/studio for native asset base.
	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/studio/studio-assets/model.svg", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), `<svg></svg>`)

	// When studioEnabledGate is false, /studio still returns 404 studio_disabled.
	studioOpen = false
	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/studio", nil))
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Contains(t, w.Body.String(), "studio_disabled")
}

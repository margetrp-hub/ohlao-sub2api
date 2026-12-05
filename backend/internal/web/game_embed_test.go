//go:build embed

package web

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGameEmbeddedDocumentAndMissingAsset(t *testing.T) {
	files := fstest.MapFS{"game/index.html": {Data: []byte(`<html><script>window.game=true</script></html>`)}, "game/assets/app-AbCd1234.js": {Data: []byte("window.game=true")}}
	r := gin.New()
	r.Use(middleware.SecurityHeaders(config.CSPConfig{Enabled: true}, nil))
	r.Use(func(c *gin.Context) { c.Set(middleware.CSPNonceKey, "testnonce"); serveEmbeddedGame(c, files) })
	for _, path := range []string{"/game/", "/game/index.html"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		require.Equal(t, 200, w.Code)
		require.Contains(t, w.Body.String(), `nonce="testnonce"`)
		require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
		require.Equal(t, "SAMEORIGIN", w.Header().Get("X-Frame-Options"))
		require.Contains(t, w.Header().Get("Content-Security-Policy"), "frame-ancestors 'self'")
		require.NotContains(t, w.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'")
		require.Contains(t, w.Header().Get("Content-Security-Policy"), "default-src 'self'")
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/admin/users", nil))
	require.Equal(t, "DENY", w.Header().Get("X-Frame-Options"))
	require.Contains(t, w.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/game/assets/missing.js", nil))
	require.Equal(t, 404, w.Code)
	require.NotContains(t, w.Body.String(), "<html>")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/game/assets/app-AbCd1234.js", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Header().Get("Cache-Control"), "immutable")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/game", nil))
	require.Equal(t, 307, w.Code)
	require.Equal(t, "/game/", w.Header().Get("Location"))
}

func TestStudioEmbeddedIsolation(t *testing.T) {
	files := fstest.MapFS{"studio/studio.html": {Data: []byte(`<html><script type="module" src="/studio/studio-assets/app.js"></script></html>`)}, "studio/studio-assets/app.js": {Data: []byte("window.studio=true")}}
	r := gin.New()
	r.Use(middleware.SecurityHeaders(config.CSPConfig{Enabled: true}, nil))
	r.Use(func(c *gin.Context) { c.Set(middleware.CSPNonceKey, "studio-nonce"); serveEmbeddedGame(c, files) })
	for _, path := range []string{"/studio/", "/studio/studio.html"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		require.Equal(t, http.StatusOK, w.Code)
		require.Contains(t, w.Body.String(), `nonce="studio-nonce"`)
		require.Equal(t, "SAMEORIGIN", w.Header().Get("X-Frame-Options"))
		require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
	}
	for _, path := range []string{"/studio/admin.html", "/studio/admin", "/studio/missing.js"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		require.Equal(t, http.StatusNotFound, w.Code)
		require.NotContains(t, w.Body.String(), "<html>")
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/studio/studio.html", nil))
	require.Equal(t, http.StatusMethodNotAllowed, w.Code)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/studio-api/history", nil))
	require.Equal(t, "DENY", w.Header().Get("X-Frame-Options"))
}

func TestEmbeddedAppGatesAndStudioAPIBypass(t *testing.T) {
	files := fstest.MapFS{
		"studio/studio.html": {Data: []byte(`<html>studio</html>`)},
		"game/index.html":    {Data: []byte(`<html>game</html>`)},
	}
	r := gin.New()
	r.Use(func(c *gin.Context) {
		serveEmbeddedGameWithGates(
			c,
			files,
			func(context.Context) bool { return false },
			func(context.Context) bool { return false },
		)
	})
	for _, path := range []string{"/studio", "/studio/", "/studio/studio.html", "/game", "/game/", "/game/index.html"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
	}
	require.True(t, shouldBypassEmbeddedFrontend("/studio-api"))
	require.True(t, shouldBypassEmbeddedFrontend("/studio-api/gateway/config"))
}

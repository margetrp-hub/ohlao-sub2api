//go:build embed

package web

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestFrontendServer_SEOEndpointsAndRouteInjection(t *testing.T) {
	provider := &mockSettingsProvider{
		settings: map[string]any{
			"site_name": "OHLAO AI",
			"site_logo": "https://ohlaoai.com/ohlaoo-assets/site-logo-20261203.png",
		},
	}
	server, err := NewFrontendServer(provider)
	require.NoError(t, err)

	router := gin.New()
	router.Use(middleware.SecurityHeaders(config.CSPConfig{Enabled: true}, nil))
	router.Use(server.Middleware())

	t.Run("serves_robots_txt", func(t *testing.T) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/robots.txt", nil)
		router.ServeHTTP(w, req)

		require.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Header().Get("Content-Type"), "text/plain")
		assert.Contains(t, w.Body.String(), "Sitemap: https://ohlaoai.com/sitemap.xml")
		assert.Contains(t, w.Body.String(), "Disallow: /admin")
	})

	t.Run("serves_sitemap_xml", func(t *testing.T) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/sitemap.xml", nil)
		router.ServeHTTP(w, req)

		require.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Header().Get("Content-Type"), "application/xml")
		assert.Contains(t, w.Body.String(), "<loc>https://ohlaoai.com/docs/claude-code</loc>")
		assert.Contains(t, w.Body.String(), "<loc>https://ohlaoai.com/catalog</loc>")
	})

	t.Run("redirects_legacy_docs_query_to_clean_path", func(t *testing.T) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs?page=codex", nil)
		router.ServeHTTP(w, req)

		require.Equal(t, http.StatusMovedPermanently, w.Code)
		assert.Equal(t, "/docs/codex", w.Header().Get("Location"))
	})

	t.Run("injects_per_route_seo_and_replaces_jsonld_nonce", func(t *testing.T) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs/codex", nil)
		router.ServeHTTP(w, req)

		require.Equal(t, http.StatusOK, w.Code)
		body := w.Body.String()
		assert.Contains(t, body, "Codex 接入教程")
		assert.Contains(t, body, `<link rel="canonical" href="https://ohlaoai.com/docs/codex" />`)
		assert.Contains(t, body, `<script type="application/ld+json" nonce="`)
		assert.NotContains(t, body, NonceHTMLPlaceholder)
	})

	t.Run("mirror_host_sets_x_robots_tag_and_normalizes_seo_endpoints", func(t *testing.T) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "https://api.ohlaoai.com/", nil)
		router.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
		assert.Equal(t, "noindex, nofollow", w.Header().Get("X-Robots-Tag"))
		assert.Contains(t, w.Body.String(), `<meta name="robots" content="noindex, nofollow" />`)
		assert.NotContains(t, w.Body.String(), `<link rel="canonical"`)

		wRobots := httptest.NewRecorder()
		reqRobots := httptest.NewRequest(http.MethodGet, "https://fast.ohlaoai.com/robots.txt", nil)
		router.ServeHTTP(wRobots, reqRobots)
		require.Equal(t, http.StatusOK, wRobots.Code)
		assert.Contains(t, wRobots.Body.String(), "Sitemap: https://ohlaoai.com/sitemap.xml")
		assert.Contains(t, wRobots.Body.String(), "Disallow: /v1\n")
		assert.Contains(t, wRobots.Body.String(), "Disallow: /logout\n")

		wMap := httptest.NewRecorder()
		reqMap := httptest.NewRequest(http.MethodGet, "https://cn.ohlaoai.com/sitemap.xml", nil)
		router.ServeHTTP(wMap, reqMap)
		require.Equal(t, http.StatusOK, wMap.Code)
		assert.Contains(t, wMap.Body.String(), "<loc>https://ohlaoai.com/</loc>")
		assert.NotContains(t, wMap.Body.String(), "cn.ohlaoai.com")
	})
}

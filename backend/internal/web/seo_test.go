package web

import (
	"encoding/xml"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildRobotsTxt(t *testing.T) {
	body := string(buildRobotsTxt("https://ohlaoai.com"))
	assert.Contains(t, body, "User-agent: GPTBot\nDisallow: /")
	assert.Contains(t, body, "User-agent: ClaudeBot\nDisallow: /")
	assert.Contains(t, body, "User-agent: Googlebot\nAllow: /")
	assert.Contains(t, body, "User-agent: *\nAllow: /")
	assert.Contains(t, body, "Disallow: /admin\n")
	assert.Contains(t, body, "Disallow: /api/\n")
	assert.Contains(t, body, "Disallow: /v1\n")
	assert.Contains(t, body, "Disallow: /v1/\n")
	assert.Contains(t, body, "Disallow: /logout\n")
	assert.Contains(t, body, "Disallow: /dashboard\n")
	assert.Contains(t, body, "Sitemap: https://ohlaoai.com/sitemap.xml\n")
}

func TestBuildSitemapXML(t *testing.T) {
	type urlEntry struct {
		Loc        string `xml:"loc"`
		LastMod    string `xml:"lastmod"`
		ChangeFreq string `xml:"changefreq"`
		Priority   string `xml:"priority"`
	}
	type urlSet struct {
		XMLName xml.Name   `xml:"urlset"`
		URLs    []urlEntry `xml:"url"`
	}

	t.Run("main_site_includes_all_public_and_doc_routes", func(t *testing.T) {
		raw := buildSitemapXML("https://ohlaoai.com", false)
		var parsed urlSet
		require.NoError(t, xml.Unmarshal(raw, &parsed))

		locs := make(map[string]bool, len(parsed.URLs))
		for _, u := range parsed.URLs {
			assert.False(t, locs[u.Loc], "duplicate sitemap loc: %s", u.Loc)
			assert.NotContains(t, u.Loc, "?page=")
			assert.NotEmpty(t, u.LastMod)
			locs[u.Loc] = true
		}
		assert.True(t, locs["https://ohlaoai.com/"])
		assert.True(t, locs["https://ohlaoai.com/catalog"])
		assert.True(t, locs["https://ohlaoai.com/docs"])
		assert.True(t, locs["https://ohlaoai.com/image"])
		assert.True(t, locs["https://ohlaoai.com/video"])
		assert.True(t, locs["https://ohlaoai.com/monitor"])
		assert.True(t, locs["https://ohlaoai.com/docs/ohlao-assistant"])
		assert.True(t, locs["https://ohlaoai.com/docs/agent-setup"])
		assert.True(t, locs["https://ohlaoai.com/docs/claude-code"])
		assert.True(t, locs["https://ohlaoai.com/docs/codex"])
		assert.False(t, locs["https://ohlaoai.com/login"])
		assert.False(t, locs["https://ohlaoai.com/admin"])
		assert.Equal(t, 6+len(seoDocEntries), len(parsed.URLs))
	})

	t.Run("subsite_uses_tenant_origin_and_omits_main_only_routes", func(t *testing.T) {
		raw := buildSitemapXML("https://tenant.example.com", true)
		var parsed urlSet
		require.NoError(t, xml.Unmarshal(raw, &parsed))

		text := string(raw)
		assert.NotContains(t, text, "ohlaoai.com")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/docs/ohlao-assistant</loc>")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/docs/membership</loc>")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/docs/points-guide</loc>")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/docs/affiliate-guide</loc>")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/image</loc>")
		assert.NotContains(t, text, "<loc>https://tenant.example.com/video</loc>")
		assert.Contains(t, text, "<loc>https://tenant.example.com/docs/claude-code</loc>")
		assert.Contains(t, text, "<loc>https://tenant.example.com/catalog</loc>")
	})
}

func TestResolveLegacyDocsRedirect(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs?page=claude-code", nil)
	target, ok := resolveLegacyDocsRedirect(req, false)
	require.True(t, ok)
	assert.Equal(t, "/docs/claude-code", target)

	reqExtra := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs?page=agent-setup&utm_source=test", nil)
	target, ok = resolveLegacyDocsRedirect(reqExtra, false)
	require.True(t, ok)
	assert.Equal(t, "/docs/agent-setup?utm_source=test", target)

	// Subsite must not redirect main-site-only doc slug.
	reqAssistant := httptest.NewRequest(http.MethodGet, "https://tenant.example.com/docs?page=ohlao-assistant", nil)
	_, ok = resolveLegacyDocsRedirect(reqAssistant, true)
	assert.False(t, ok)

	// Unknown slug must not redirect.
	reqUnknown := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs?page=does-not-exist", nil)
	_, ok = resolveLegacyDocsRedirect(reqUnknown, false)
	assert.False(t, ok)
}

func TestInjectRouteSEO(t *testing.T) {
	baseHTML := []byte(`<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8" /><title>OHLAO AI - AI API Gateway</title></head><body><div id="app"></div></body></html>`)
	settings := []byte(`{"site_name":"OHLAO AI","site_logo":"https://ohlaoai.com/ohlaoo-assets/site-logo-20261203.png"}`)

	t.Run("home_page_injects_tdk_canonical_og_jsonld_and_noscript", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/", nil)
		out, routeKey := injectRouteSEO(baseHTML, req, settings, false)
		html := string(out)

		assert.Equal(t, "/", routeKey)
		assert.Contains(t, html, `<title>OHLAO AI - 一站式多模型 AI API 网关`)
		assert.Contains(t, html, `<meta name="description" content=`)
		assert.Contains(t, html, `<meta name="robots" content="index, follow" />`)
		assert.Contains(t, html, `<link rel="canonical" href="https://ohlaoai.com/" />`)
		assert.Contains(t, html, `<meta property="og:url" content="https://ohlaoai.com/" />`)
		assert.Contains(t, html, `<meta property="og:image" content="https://ohlaoai.com/ohlaoo-assets/site-logo-20261203.png" />`)
		assert.Contains(t, html, `<script type="application/ld+json" nonce="__CSP_NONCE_VALUE__">`)
		assert.Contains(t, html, `"@type":"FAQPage"`)
		assert.Contains(t, html, `<noscript><main><h1>OHLAO AI 多模型 AI API 网关</h1>`)
	})

	t.Run("doc_page_injects_article_seo_and_breadcrumb_jsonld", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/docs/claude-code/", nil)
		out, routeKey := injectRouteSEO(baseHTML, req, settings, false)
		html := string(out)

		assert.Equal(t, "/docs/claude-code", routeKey)
		assert.Contains(t, html, `Claude Code 接入教程`)
		assert.Contains(t, html, `<link rel="canonical" href="https://ohlaoai.com/docs/claude-code" />`)
		assert.Contains(t, html, `<meta property="og:type" content="article" />`)
		assert.Contains(t, html, `"@type":"TechArticle"`)
		assert.Contains(t, html, `"@type":"BreadcrumbList"`)
	})

	t.Run("private_and_admin_pages_emit_noindex_without_canonical_or_jsonld", func(t *testing.T) {
		for _, path := range []string{"/login", "/register", "/admin/tickets", "/dashboard", "/docs/batch-image", "/docs/nonexistent-slug"} {
			req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com"+path, nil)
			out, _ := injectRouteSEO(baseHTML, req, settings, false)
			html := string(out)
			assert.Contains(t, html, `<meta name="robots" content="noindex, nofollow" />`, "path=%s", path)
			assert.NotContains(t, html, `<link rel="canonical"`, "path=%s", path)
			assert.NotContains(t, html, `application/ld+json`, "path=%s", path)
			assert.NotContains(t, html, `<noscript>`, "path=%s", path)
		}
	})

	t.Run("legacy_main_host_normalizes_canonical_to_ohlaoai_com", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "https://www.ohlaoai.com/catalog", nil)
		out, _ := injectRouteSEO(baseHTML, req, settings, false)
		assert.Contains(t, string(out), `<link rel="canonical" href="https://ohlaoai.com/catalog" />`)
		assert.False(t, strings.Contains(string(out), `www.ohlaoai.com`))
	})

	t.Run("api_and_mirror_subdomains_emit_noindex_and_normalize_origin", func(t *testing.T) {
		for _, host := range []string{
			"api.ohlaoai.com",
			"fast.ohlaoai.com",
			"cn.ohlaoai.com",
			"cf.ohlaoai.com",
			"api.ohlao.cfd",
			"fast.ohlao.cfd",
			"cn.ohlao.cfd",
			"cf.ohlao.cfd",
		} {
			for _, path := range []string{"/", "/docs", "/docs/codex", "/monitor", "/catalog"} {
				req := httptest.NewRequest(http.MethodGet, "https://"+host+path, nil)
				out, routeKey := injectRouteSEO(baseHTML, req, settings, false)
				html := string(out)
				assert.Equal(t, "https://ohlaoai.com", resolveSEOOrigin(req, false), "host=%s", host)
				assert.True(t, strings.HasPrefix(routeKey, "mirror-noindex:"), "host=%s path=%s", host, path)
				assert.Contains(t, html, `<meta name="robots" content="noindex, nofollow" />`, "host=%s path=%s", host, path)
				assert.NotContains(t, html, `<link rel="canonical"`, "host=%s path=%s", host, path)
				assert.NotContains(t, html, `application/ld+json`, "host=%s path=%s", host, path)
				assert.NotContains(t, html, `<noscript>`, "host=%s path=%s", host, path)
			}
		}
	})
}

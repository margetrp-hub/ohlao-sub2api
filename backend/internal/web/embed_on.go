//go:build embed

package web

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	htmlpkg "html"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

const (
	// NonceHTMLPlaceholder is the placeholder for nonce in HTML script tags
	NonceHTMLPlaceholder = "__CSP_NONCE_VALUE__"
)

//go:embed all:dist
var frontendFS embed.FS

// PublicSettingsProvider is an interface to fetch public settings
type PublicSettingsProvider interface {
	GetPublicSettingsForInjection(ctx context.Context) (any, error)
}

// FrontendServer serves the embedded frontend with settings injection
type FrontendServer struct {
	distFS              fs.FS
	fileServer          http.Handler
	baseHTML            []byte
	cache               *HTMLCache
	reactBaseHTML       []byte
	reactCache          *HTMLCache
	reactRoutesProvider func(context.Context) []string
	reactRoutesMu       sync.RWMutex
	reactRoutesCached   bool
	reactRoutes         []string
	reactRoutesExp      time.Time
	settings            PublicSettingsProvider
	overrideDir         string // local file override directory
	studioEnabledGate   func(context.Context) bool
	gameEnabledGate     func(context.Context) bool
}

// NewFrontendServer creates a new frontend server with settings injection
func NewFrontendServer(settingsProvider PublicSettingsProvider) (*FrontendServer, error) {
	distFS, err := fs.Sub(frontendFS, "dist")
	if err != nil {
		return nil, err
	}
	return newFrontendServerFromFS(distFS, settingsProvider)
}

func newFrontendServerFromFS(distFS fs.FS, settingsProvider PublicSettingsProvider) (*FrontendServer, error) {
	// Read Vue base HTML once
	file, err := distFS.Open("index.html")
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()

	baseHTML, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}

	cache := NewHTMLCache()
	cache.SetBaseHTML(baseHTML)

	// Optionally load React 19 C-side entry (dist/react/index.html) when present.
	var reactBaseHTML []byte
	var reactCache *HTMLCache
	if reactFile, rErr := distFS.Open("react/index.html"); rErr == nil {
		if data, readErr := io.ReadAll(reactFile); readErr == nil && len(data) > 0 {
			reactBaseHTML = data
			reactCache = NewHTMLCache()
			reactCache.SetBaseHTML(reactBaseHTML)
		}
		_ = reactFile.Close()
	}

	return &FrontendServer{
		distFS:        distFS,
		fileServer:    http.FileServer(http.FS(distFS)),
		baseHTML:      baseHTML,
		cache:         cache,
		reactBaseHTML: reactBaseHTML,
		reactCache:    reactCache,
		settings:      settingsProvider,
		overrideDir:   filepath.Join("data", "public"),
	}, nil
}

// InvalidateCache invalidates both Vue & React HTML caches and the cached React route list.
func (s *FrontendServer) InvalidateCache() {
	if s == nil {
		return
	}
	if s.cache != nil {
		s.cache.Invalidate()
	}
	if s.reactCache != nil {
		s.reactCache.Invalidate()
	}
	s.reactRoutesMu.Lock()
	s.reactRoutesCached = false
	s.reactRoutes = nil
	s.reactRoutesExp = time.Time{}
	s.reactRoutesMu.Unlock()
}

// SetReactRoutesProvider registers the hot-reloaded provider returning active
// C-side React 19 route prefixes (DB priority, env fallback, default empty).
func (s *FrontendServer) SetReactRoutesProvider(provider func(context.Context) []string) {
	if s == nil {
		return
	}
	s.reactRoutesMu.Lock()
	s.reactRoutesProvider = provider
	s.reactRoutesCached = false
	s.reactRoutes = nil
	s.reactRoutesExp = time.Time{}
	s.reactRoutesMu.Unlock()
}

func (s *FrontendServer) getActiveReactRoutes(ctx context.Context) []string {
	if s == nil {
		return nil
	}
	now := time.Now()
	s.reactRoutesMu.RLock()
	provider := s.reactRoutesProvider
	if s.reactRoutesCached && now.Before(s.reactRoutesExp) {
		routes := s.reactRoutes
		s.reactRoutesMu.RUnlock()
		return routes
	}
	s.reactRoutesMu.RUnlock()

	if provider == nil {
		return nil
	}
	lookupCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	routes := provider(lookupCtx)

	s.reactRoutesMu.Lock()
	s.reactRoutes = append([]string(nil), routes...)
	s.reactRoutesCached = true
	s.reactRoutesExp = time.Now().Add(30 * time.Second)
	s.reactRoutesMu.Unlock()
	return routes
}

func (s *FrontendServer) shouldServeReact(ctx context.Context, reqPath string, planeOverride string) bool {
	if s == nil || len(s.reactBaseHTML) == 0 || s.reactCache == nil {
		return false
	}
	if config.IsBlockedFrontendReactRoute(reqPath) {
		return false
	}
	switch strings.ToLower(strings.TrimSpace(planeOverride)) {
	case "vue":
		return false
	case "react":
		return true
	}
	routes := s.getActiveReactRoutes(ctx)
	return config.MatchesFrontendReactRoute(reqPath, routes)
}

// SetEmbeddedAppGates registers optional dynamic enablement gates for /studio/* and /game/*.
func (s *FrontendServer) SetEmbeddedAppGates(studioEnabled, gameEnabled func(context.Context) bool) {
	if s == nil {
		return
	}
	s.studioEnabledGate = studioEnabled
	s.gameEnabledGate = gameEnabled
}

// Middleware returns the Gin middleware handler
func (s *FrontendServer) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		// Exact /studio serves the zero-iframe React 19 native Studio mount when
		// /studio is enabled on the React plane (preserving studioEnabledGate and
		// keeping /studio/* embedded static assets & studio.html untouched).
		if path == "/studio" {
			planeOverride := strings.ToLower(strings.TrimSpace(c.Query("__plane")))
			if s.shouldServeReact(c.Request.Context(), "/studio", planeOverride) {
				if s.studioEnabledGate != nil && !s.studioEnabledGate(c.Request.Context()) {
					c.Header("Cache-Control", "no-store")
					c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"code": "studio_disabled", "message": "Studio is currently unavailable"})
					return
				}
				s.serveIndexHTML(c)
				return
			}
		}
		if serveEmbeddedGameWithGates(c, s.distFS, s.studioEnabledGate, s.gameEnabledGate) {
			return
		}

		// Skip API routes
		if shouldBypassEmbeddedFrontend(path) {
			c.Next()
			return
		}

		// Serve dynamic host-aware robots.txt and sitemap.xml for SEO.
		if s.tryServeSEOEndpoint(c, path) {
			return
		}

		// Permanently redirect legacy /docs?page=<slug> links to clean /docs/<slug> URLs.
		_, isSubsite := service.SubsiteTenantFromContext(c.Request.Context())
		if redirectTarget, ok := resolveLegacyDocsRedirect(c.Request, isSubsite); ok {
			ensureVaryHost(c.Writer.Header())
			c.Redirect(http.StatusMovedPermanently, redirectTarget)
			c.Abort()
			return
		}

		cleanPath := strings.TrimPrefix(path, "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}

		// For index.html (or direct /react/index.html), always serve with injected settings
		if cleanPath == "index.html" || cleanPath == "react" || cleanPath == "react/index.html" {
			s.serveIndexHTML(c)
			return
		}

		// Try local override first
		if s.tryServeOverride(c, cleanPath) {
			return
		}

		// Missing embedded files: return 404 + no-store for /assets/* so version
		// transitions never serve or cache index.html as a JS/CSS bundle.
		if !s.fileExists(cleanPath) {
			if isEmbeddedAssetPath(cleanPath) {
				serveMissingEmbeddedAsset(c)
				return
			}
			s.serveIndexHTML(c)
			return
		}

		// Serve static files normally (hashed assets get long-lived cache headers)
		applyStaticAssetCacheHeaders(c.Writer.Header(), cleanPath)
		if c.GetHeader("Range") == "" && strings.Contains(strings.ToLower(c.GetHeader("Accept-Encoding")), "gzip") {
			if s.tryServePrecompressedGzip(c, cleanPath) {
				return
			}
		}
		s.fileServer.ServeHTTP(c.Writer, c.Request)
		c.Abort()
	}
}

func (s *FrontendServer) tryServePrecompressedGzip(c *gin.Context, cleanPath string) bool {
	if cleanPath == "" || strings.HasSuffix(cleanPath, ".gz") || strings.Contains(cleanPath, "..") {
		return false
	}
	f, err := s.distFS.Open(cleanPath + ".gz")
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	gzBytes, err := io.ReadAll(f)
	if err != nil || len(gzBytes) == 0 {
		return false
	}
	contentType := mime.TypeByExtension(filepath.Ext(cleanPath))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	c.Header("Vary", "Accept-Encoding")
	c.Header("Content-Encoding", "gzip")
	c.Data(http.StatusOK, contentType, gzBytes)
	c.Abort()
	return true
}

func (s *FrontendServer) fileExists(path string) bool {
	file, err := s.distFS.Open(path)
	if err != nil {
		return false
	}
	_ = file.Close()
	return true
}

// tryServeOverride checks if a local override file exists and serves it.
// Files in overrideDir take precedence over embedded files.
func (s *FrontendServer) tryServeOverride(c *gin.Context, cleanPath string) bool {
	if s.overrideDir == "" {
		return false
	}
	filePath := filepath.Join(s.overrideDir, filepath.Clean("/"+cleanPath))
	info, err := os.Stat(filePath)
	if err != nil || info.IsDir() {
		return false
	}
	c.File(filePath)
	c.Abort()
	return true
}

func (s *FrontendServer) tryServeSEOEndpoint(c *gin.Context, path string) bool {
	if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
		return false
	}
	_, isSubsite := service.SubsiteTenantFromContext(c.Request.Context())
	switch path {
	case "/robots.txt":
		ensureVaryHost(c.Writer.Header())
		c.Header("Cache-Control", "public, max-age=3600")
		origin := resolveSEOOrigin(c.Request, isSubsite)
		c.Data(http.StatusOK, "text/plain; charset=utf-8", buildRobotsTxt(origin))
		c.Abort()
		return true
	case "/sitemap.xml":
		ensureVaryHost(c.Writer.Header())
		c.Header("Cache-Control", "public, max-age=3600")
		origin := resolveSEOOrigin(c.Request, isSubsite)
		c.Data(http.StatusOK, "application/xml; charset=utf-8", buildSitemapXML(origin, isSubsite))
		c.Abort()
		return true
	default:
		return false
	}
}

func (s *FrontendServer) serveIndexHTML(c *gin.Context) {
	planeOverride := strings.ToLower(strings.TrimSpace(c.Query("__plane")))
	hasPlaneOverride := planeOverride == "react" || planeOverride == "vue"
	useReact := s.shouldServeReact(c.Request.Context(), c.Request.URL.Path, planeOverride)
	baseHTML := s.baseHTML
	htmlCache := s.cache
	if useReact && len(s.reactBaseHTML) > 0 && s.reactCache != nil {
		baseHTML = s.reactBaseHTML
		htmlCache = s.reactCache
	}

	ensureVaryHost(c.Writer.Header())
	// Get nonce from context (generated by SecurityHeaders middleware)
	nonce := middleware.GetNonceFromContext(c)
	c.Header("Cache-Control", "no-cache")
	if nonce != "" || hasPlaneOverride {
		// A 304 would pair cached HTML with this request's new CSP nonce or
		// pollute caches with an explicit ?__plane=react|vue preview override.
		c.Header("Cache-Control", "no-store")
	}

	// Subsite requests carry tenant-specific branding and must NEVER read or populate the shared main-site HTML cache.
	if _, isSubsite := service.SubsiteTenantFromContext(c.Request.Context()); isSubsite {
		c.Header("Cache-Control", "no-store")
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		settings, err := s.settings.GetPublicSettingsForInjection(ctx)
		if err != nil {
			applyHTMLNoCacheHeaders(c.Writer.Header())
			ensureVaryHost(c.Writer.Header())
			c.Data(http.StatusOK, "text/html; charset=utf-8", baseHTML)
			c.Abort()
			return
		}
		settingsJSON, err := json.Marshal(settings)
		if err != nil {
			applyHTMLNoCacheHeaders(c.Writer.Header())
			ensureVaryHost(c.Writer.Header())
			c.Data(http.StatusOK, "text/html; charset=utf-8", baseHTML)
			c.Abort()
			return
		}
		rendered, _ := injectRouteSEO(injectSettingsIntoHTML(baseHTML, settingsJSON), c.Request, settingsJSON, true)
		content := replaceNoncePlaceholder(rendered, nonce)
		applyHTMLNoCacheHeaders(c.Writer.Header())
		c.Header("Cache-Control", "no-store")
		ensureVaryHost(c.Writer.Header())
		c.Data(http.StatusOK, "text/html; charset=utf-8", content)
		c.Abort()
		return
	}

	origin := resolveSEOOrigin(c.Request, false)
	if isNonIndexableMirrorHost(requestSEOHost(c.Request)) {
		c.Header("X-Robots-Tag", "noindex, nofollow")
	}

	// Check cache first
	cached := htmlCache.Get()
	if cached != nil {
		rendered, routeKey := injectRouteSEO(cached.Content, c.Request, cached.SettingsJSON, false)
		etag := routeScopedETag(cached.ETag, routeKey, origin)
		// A matching ETag is only enough for 304 when the response has no
		// per-request nonce and no explicit preview plane override.
		if nonce == "" && !hasPlaneOverride {
			if match := c.GetHeader("If-None-Match"); match == etag {
				applyHTMLNoCacheHeaders(c.Writer.Header())
				c.Status(http.StatusNotModified)
				c.Abort()
				return
			}
		}

		// Replace nonce placeholder with actual nonce before serving
		content := replaceNoncePlaceholder(rendered, nonce)

		if nonce == "" && !hasPlaneOverride {
			c.Header("ETag", etag)
		}
		applyHTMLNoCacheHeaders(c.Writer.Header())
		if hasPlaneOverride {
			c.Header("Cache-Control", "no-store")
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", content)
		c.Abort()
		return
	}

	// Cache miss - fetch settings and render
	ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
	defer cancel()

	settings, err := s.settings.GetPublicSettingsForInjection(ctx)
	if err != nil {
		// Fallback: serve without injection
		applyHTMLNoCacheHeaders(c.Writer.Header())
		c.Data(http.StatusOK, "text/html; charset=utf-8", baseHTML)
		c.Abort()
		return
	}

	settingsJSON, err := json.Marshal(settings)
	if err != nil {
		// Fallback: serve without injection
		applyHTMLNoCacheHeaders(c.Writer.Header())
		c.Data(http.StatusOK, "text/html; charset=utf-8", baseHTML)
		c.Abort()
		return
	}

	baseRendered := injectSettingsIntoHTML(baseHTML, settingsJSON)
	htmlCache.Set(baseRendered, settingsJSON)

	rendered, routeKey := injectRouteSEO(baseRendered, c.Request, settingsJSON, false)
	// Replace nonce placeholder with actual nonce before serving
	content := replaceNoncePlaceholder(rendered, nonce)

	cached = htmlCache.Get()
	if cached != nil && nonce == "" && !hasPlaneOverride {
		c.Header("ETag", routeScopedETag(cached.ETag, routeKey, origin))
	}
	applyHTMLNoCacheHeaders(c.Writer.Header())
	if hasPlaneOverride {
		c.Header("Cache-Control", "no-store")
	}
	c.Data(http.StatusOK, "text/html; charset=utf-8", content)
	c.Abort()
}

func (s *FrontendServer) injectSettings(settingsJSON []byte) []byte {
	return injectSettingsIntoHTML(s.baseHTML, settingsJSON)
}

func injectSettingsIntoHTML(baseHTML, settingsJSON []byte) []byte {
	// Create the script tag to inject with nonce placeholder
	// The placeholder will be replaced with actual nonce at request time
	script := []byte(`<script nonce="` + NonceHTMLPlaceholder + `">window.__APP_CONFIG__=` + string(settingsJSON) + `;</script>`)

	// Inject before </head> (ignoring any tag literals inside HTML comments)
	headClose := []byte("</head>")
	result := baseHTML
	if idx := findHTMLTagOutsideComments(baseHTML, headClose); idx != -1 {
		var buf bytes.Buffer
		buf.Grow(len(baseHTML) + len(script))
		_, _ = buf.Write(baseHTML[:idx])
		_, _ = buf.Write(script)
		_, _ = buf.Write(baseHTML[idx:])
		result = buf.Bytes()
	}

	// Apply custom branding before the browser paints the static defaults.
	result = injectSiteTitle(result, settingsJSON)
	result = injectSiteFavicon(result, settingsJSON)

	return result
}

// injectSiteFavicon replaces the static favicon with a configured, browser-safe image URL.
func injectSiteFavicon(html, settingsJSON []byte) []byte {
	var cfg struct {
		SiteLogo string `json:"site_logo"`
	}
	if err := json.Unmarshal(settingsJSON, &cfg); err != nil {
		return html
	}

	logoURL := safeImageURL(cfg.SiteLogo)
	if logoURL == "" {
		return html
	}

	linkStart := findHTMLTagOutsideComments(html, []byte(`<link rel="icon"`))
	if linkStart == -1 {
		return html
	}
	linkEndOffset := bytes.IndexByte(html[linkStart:], '>')
	if linkEndOffset == -1 {
		return html
	}
	linkEnd := linkStart + linkEndOffset + 1
	replacement := []byte(`<link rel="icon" href="` + htmlpkg.EscapeString(logoURL) + `" />`)

	var buf bytes.Buffer
	buf.Write(html[:linkStart])
	buf.Write(replacement)
	buf.Write(html[linkEnd:])
	return buf.Bytes()
}

func safeImageURL(value string) string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return ""
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		return trimmed
	}
	if strings.HasPrefix(strings.ToLower(trimmed), "data:image/") {
		return trimmed
	}

	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return ""
	}
	return trimmed
}

// injectSiteTitle replaces the static <title> in HTML with the configured site name.
// This ensures the browser tab shows the correct title before JS executes.
func injectSiteTitle(html, settingsJSON []byte) []byte {
	var cfg struct {
		SiteName string `json:"site_name"`
	}
	if err := json.Unmarshal(settingsJSON, &cfg); err != nil || cfg.SiteName == "" {
		return html
	}

	// Find and replace the existing <title>...</title> outside HTML comments
	titleStart := findHTMLTagOutsideComments(html, []byte("<title>"))
	if titleStart == -1 {
		return html
	}
	titleEndOffset := bytes.Index(html[titleStart:], []byte("</title>"))
	if titleEndOffset <= 0 {
		return html
	}
	titleEnd := titleStart + titleEndOffset

	newTitle := []byte("<title>" + htmlpkg.EscapeString(cfg.SiteName) + " - AI API Gateway</title>")
	var buf bytes.Buffer
	buf.Write(html[:titleStart])
	buf.Write(newTitle)
	buf.Write(html[titleEnd+len("</title>"):])
	return buf.Bytes()
}

// replaceNoncePlaceholder replaces the nonce placeholder with actual nonce value
func replaceNoncePlaceholder(html []byte, nonce string) []byte {
	return bytes.ReplaceAll(html, []byte(NonceHTMLPlaceholder), []byte(nonce))
}

// ServeEmbeddedFrontend returns a middleware for serving embedded frontend
// This is the legacy function for backward compatibility when no settings provider is available
func ServeEmbeddedFrontend() gin.HandlerFunc {
	distFS, err := fs.Sub(frontendFS, "dist")
	if err != nil {
		panic("failed to get dist subdirectory: " + err.Error())
	}
	fileServer := http.FileServer(http.FS(distFS))
	overrideDir := filepath.Join("data", "public")

	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if serveEmbeddedGame(c, distFS) {
			return
		}

		if shouldBypassEmbeddedFrontend(path) {
			c.Next()
			return
		}

		cleanPath := strings.TrimPrefix(path, "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}

		if cleanPath != "index.html" {
			if tryServeOverrideFile(c, overrideDir, cleanPath) {
				return
			}
		}

		if file, err := distFS.Open(cleanPath); err == nil {
			_ = file.Close()
			applyStaticAssetCacheHeaders(c.Writer.Header(), cleanPath)
			fileServer.ServeHTTP(c.Writer, c.Request)
			c.Abort()
			return
		}

		if cleanPath != "index.html" && isEmbeddedAssetPath(cleanPath) {
			serveMissingEmbeddedAsset(c)
			return
		}
		serveIndexHTML(c, distFS)
	}
}

// Missing assets are not SPA routes, including hashes from an earlier release.
func serveMissingEmbeddedAsset(c *gin.Context) {
	c.Header("Cache-Control", missingAssetCacheControl)
	c.Header("X-Content-Type-Options", "nosniff")
	c.String(http.StatusNotFound, "Static asset not found")
	c.Abort()
}

// tryServeOverrideFile is a standalone version of tryServeOverride for legacy usage.
func tryServeOverrideFile(c *gin.Context, overrideDir, cleanPath string) bool {
	if overrideDir == "" {
		return false
	}
	filePath := filepath.Join(overrideDir, filepath.Clean("/"+cleanPath))
	info, err := os.Stat(filePath)
	if err != nil || info.IsDir() {
		return false
	}
	c.File(filePath)
	c.Abort()
	return true
}

func shouldBypassEmbeddedFrontend(path string) bool {
	trimmed := strings.TrimSpace(path)
	return strings.HasPrefix(trimmed, "/api/") ||
		strings.HasPrefix(trimmed, "/internal/") ||
		trimmed == "/studio-api" ||
		strings.HasPrefix(trimmed, "/studio-api/") ||
		trimmed == "/.well-known/oauth-protected-resource" ||
		trimmed == "/.well-known/oauth-protected-resource/api/v1/mcp" ||
		trimmed == "/.well-known/oauth-authorization-server" ||
		strings.HasPrefix(trimmed, "/v1/") ||
		strings.HasPrefix(trimmed, "/v1beta/") ||
		strings.HasPrefix(trimmed, "/backend-api/") ||
		strings.HasPrefix(trimmed, "/antigravity/") ||
		strings.HasPrefix(trimmed, "/setup/") ||
		strings.HasPrefix(trimmed, "/agent-setup/") ||
		trimmed == "/health" ||
		trimmed == "/models" ||
		strings.HasPrefix(trimmed, "/models/") ||
		trimmed == "/responses" ||
		strings.HasPrefix(trimmed, "/responses/") ||
		trimmed == "/chat/completions" ||
		trimmed == "/embeddings" ||
		trimmed == "/messages/count_tokens" ||
		trimmed == "/alpha/search" ||
		trimmed == "/web_search" ||
		trimmed == "/x_search" ||
		trimmed == "/tts" ||
		trimmed == "/stt" ||
		trimmed == "/realtime" ||
		trimmed == "/custom-voices" ||
		strings.HasPrefix(trimmed, "/custom-voices/") ||
		trimmed == "/contents/generations/tasks" ||
		strings.HasPrefix(trimmed, "/contents/generations/tasks/") ||
		trimmed == "/v3/contents/generations/tasks" ||
		strings.HasPrefix(trimmed, "/v3/contents/generations/tasks/") ||
		strings.HasPrefix(trimmed, "/images/") ||
		trimmed == "/videos" ||
		strings.HasPrefix(trimmed, "/videos/")
}

func serveIndexHTML(c *gin.Context, fsys fs.FS) {
	file, err := fsys.Open("index.html")
	if err != nil {
		c.String(http.StatusNotFound, "Frontend not found")
		c.Abort()
		return
	}
	defer func() { _ = file.Close() }()

	content, err := io.ReadAll(file)
	if err != nil {
		c.String(http.StatusInternalServerError, "Failed to read index.html")
		c.Abort()
		return
	}

	c.Data(http.StatusOK, "text/html; charset=utf-8", content)
	c.Abort()
}

func ensureVaryHost(headers http.Header) {
	if headers == nil {
		return
	}
	for _, existing := range headers.Values("Vary") {
		for _, part := range strings.Split(existing, ",") {
			if strings.EqualFold(strings.TrimSpace(part), "Host") {
				return
			}
		}
	}
	headers.Add("Vary", "Host")
}

func HasEmbeddedFrontend() bool {
	_, err := frontendFS.ReadFile("dist/index.html")
	return err == nil
}

// EmbeddedStudioFS returns the embedded static filesystem rooted at dist/studio when present.
func EmbeddedStudioFS() fs.FS {
	if _, err := frontendFS.ReadFile("dist/studio/studio.html"); err != nil {
		return nil
	}
	sub, err := fs.Sub(frontendFS, "dist/studio")
	if err != nil {
		return nil
	}
	return sub
}

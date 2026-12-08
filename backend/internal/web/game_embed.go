//go:build embed

package web

import (
	"bytes"
	"context"
	"io/fs"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// Application documents are embedded static entry points, not Vue SPA routes. Never
// fall back to the application index or old data/public overrides for this path.
func serveEmbeddedGame(c *gin.Context, files fs.FS) bool {
	return serveEmbeddedGameWithGates(c, files, nil, nil)
}

func serveEmbeddedGameWithGates(c *gin.Context, files fs.FS, studioEnabled, gameEnabled func(context.Context) bool) bool {
	p := c.Request.URL.Path
	prefix, entry := "game", "index.html"
	isStudio := p == "/studio" || strings.HasPrefix(p, "/studio/")
	if isStudio {
		prefix, entry = "studio", "studio.html"
	}
	if p == "/"+prefix {
		if isStudio && studioEnabled != nil && !studioEnabled(c.Request.Context()) {
			c.Header("Cache-Control", "no-store")
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"code": "studio_disabled", "message": "Studio is currently unavailable"})
			return true
		}
		if !isStudio && gameEnabled != nil && !gameEnabled(c.Request.Context()) {
			c.Header("Cache-Control", "no-store")
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"code": "game_disabled", "message": "Game center is currently unavailable"})
			return true
		}
		c.Redirect(http.StatusTemporaryRedirect, "/"+prefix+"/")
		c.Abort()
		return true
	}
	if !strings.HasPrefix(p, "/"+prefix+"/") {
		return false
	}
	if isStudio && studioEnabled != nil && !studioEnabled(c.Request.Context()) {
		c.Header("Cache-Control", "no-store")
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"code": "studio_disabled", "message": "Studio is currently unavailable"})
		return true
	}
	if !isStudio && gameEnabled != nil && !gameEnabled(c.Request.Context()) {
		c.Header("Cache-Control", "no-store")
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"code": "game_disabled", "message": "Game center is currently unavailable"})
		return true
	}
	if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
		c.AbortWithStatus(405)
		return true
	}
	name := strings.TrimPrefix(p, "/")
	if name == prefix+"/" {
		name += entry
	}
	info, err := fs.Stat(files, name)
	if err != nil || info.IsDir() {
		serveMissingEmbeddedAsset(c)
		return true
	}
	if strings.HasSuffix(name, ".html") {
		data, err := fs.ReadFile(files, name)
		if err != nil {
			serveMissingEmbeddedAsset(c)
			return true
		}
		data = bytes.ReplaceAll(data, []byte("<script"), []byte(`<script nonce="`+middleware.GetNonceFromContext(c)+`"`))
		// Only the embedded application documents may be framed by this application.
		// Preserve every other CSP directive and the default DENY on other paths.
		policy := make([]string, 0)
		for _, directive := range strings.Split(c.Writer.Header().Get("Content-Security-Policy"), ";") {
			fields := strings.Fields(directive)
			if len(fields) > 0 && !strings.EqualFold(fields[0], "frame-ancestors") {
				policy = append(policy, strings.TrimSpace(directive))
			}
		}
		policy = append(policy, "frame-ancestors 'self'")
		c.Header("Content-Security-Policy", strings.Join(policy, "; "))
		c.Header("X-Frame-Options", "SAMEORIGIN")
		c.Header("Cache-Control", "no-store")
		if c.Request.Method == http.MethodHead {
			c.Header("Content-Type", "text/html; charset=utf-8")
			c.Status(200)
		} else {
			c.Data(200, "text/html; charset=utf-8", data)
		}
	} else {
		c.Header("Cache-Control", "no-cache")
		applyStaticAssetCacheHeaders(c.Writer.Header(), strings.TrimPrefix(name, prefix+"/"))
		if c.Writer.Header().Get("Cache-Control") == "no-cache" && isCacheableEmbeddedMediaAsset(name) {
			c.Header("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400")
		}
		http.FileServer(http.FS(files)).ServeHTTP(c.Writer, c.Request)
	}
	c.Abort()
	return true
}

func isCacheableEmbeddedMediaAsset(name string) bool {
	lower := strings.ToLower(name)
	for _, ext := range []string{".webp", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".woff2", ".woff", ".mp3", ".ogg"} {
		if strings.HasSuffix(lower, ext) {
			return true
		}
	}
	return false
}

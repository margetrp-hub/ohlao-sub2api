package middleware

import (
	"crypto/subtle"
	"html"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

const (
	HeaderSubsiteEdgeSecret = "X-Subsite-Edge-Secret"
	HeaderSubsiteHost       = "X-Subsite-Host"

	ContextKeySubsiteTenant ContextKey = "subsite_tenant"
)

// SubsiteTenantMiddleware resolves multi-tenant subsite requests arriving from a
// trusted edge proxy carrying X-Subsite-Edge-Secret + X-Subsite-Host.
//
// Security contract (fail-closed):
//   - Requests without a valid edge secret never trust X-Subsite-Host or X-Forwarded-Host
//     and continue directly as main-site traffic.
//   - Requests with a valid edge secret must resolve to an active subsite domain;
//     unknown, disabled, suspended, or closed domains fail closed with a neutral response
//     and NEVER fall back to the main site.
func SubsiteTenantMiddleware(subsiteSvc *service.SubsiteService, cfg *config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		ensureVaryHostHeader(c.Writer.Header())

		if c.Request != nil && c.Request.URL != nil && strings.HasPrefix(c.Request.URL.Path, "/internal/") {
			c.Next()
			return
		}

		if subsiteSvc == nil || cfg == nil {
			c.Next()
			return
		}

		edgeSecret := strings.TrimSpace(cfg.Subsite.EdgeSecret)
		reqSecret := strings.TrimSpace(c.GetHeader(HeaderSubsiteEdgeSecret))
		if edgeSecret == "" || reqSecret == "" || subtle.ConstantTimeCompare([]byte(reqSecret), []byte(edgeSecret)) != 1 {
			c.Next()
			return
		}

		rawHost := strings.TrimSpace(c.GetHeader(HeaderSubsiteHost))
		if rawHost == "" {
			rawHost = strings.TrimSpace(c.Request.Host)
		}

		tenant, found, err := subsiteSvc.ResolveTenantForMiddleware(c.Request.Context(), rawHost)
		if err != nil {
			abortSubsiteNeutral(c, http.StatusServiceUnavailable, "SUBSITE_UNAVAILABLE", "Service temporarily unavailable")
			return
		}
		if !found || tenant == nil {
			abortSubsiteNeutral(c, http.StatusNotFound, "SUBSITE_NOT_FOUND", "Site not found")
			return
		}
		if tenant.Status == service.SubsiteStatusSuspended {
			abortSubsiteNeutral(c, http.StatusServiceUnavailable, "SUBSITE_SUSPENDED", "This site is temporarily suspended")
			return
		}
		if tenant.Status == service.SubsiteStatusClosed || !tenant.IsActive() {
			abortSubsiteNeutral(c, http.StatusNotFound, "SUBSITE_INACTIVE", "This site is currently unavailable")
			return
		}

		c.Request = c.Request.WithContext(service.WithSubsiteTenant(c.Request.Context(), tenant))
		c.Set(string(ContextKeySubsiteTenant), tenant)
		c.Next()
	}
}

// GetSubsiteTenantFromContext retrieves the resolved active subsite tenant from gin.Context.
func GetSubsiteTenantFromContext(c *gin.Context) (*service.SubsiteTenant, bool) {
	if c == nil {
		return nil, false
	}
	if val, exists := c.Get(string(ContextKeySubsiteTenant)); exists {
		if tenant, ok := val.(*service.SubsiteTenant); ok && tenant != nil {
			return tenant, true
		}
	}
	if c.Request != nil {
		return service.SubsiteTenantFromContext(c.Request.Context())
	}
	return nil, false
}

func ensureVaryHostHeader(headers http.Header) {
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

func abortSubsiteNeutral(c *gin.Context, status int, code, message string) {
	ensureVaryHostHeader(c.Writer.Header())
	c.Header("Cache-Control", "no-store")
	if wantsJSONSubsiteResponse(c) {
		AbortWithError(c, status, code, message)
		return
	}
	safeTitle := html.EscapeString(http.StatusText(status))
	safeMsg := html.EscapeString(message)
	body := "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" +
		safeTitle + "</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}main{max-width:420px;padding:32px;border-radius:16px;background:rgba(30,41,59,.85);border:1px solid rgba(148,163,184,.2);text-align:center}h1{margin:0 0 8px;font-size:20px}p{margin:0;font-size:14px;color:#94a3b8}</style></head><body><main><h1>" +
		safeTitle + "</h1><p>" + safeMsg + "</p></main></body></html>"
	c.Data(status, "text/html; charset=utf-8", []byte(body))
	c.Abort()
}

func wantsJSONSubsiteResponse(c *gin.Context) bool {
	if c == nil || c.Request == nil {
		return true
	}
	p := c.Request.URL.Path
	if strings.HasPrefix(p, "/api/") || strings.HasPrefix(p, "/v1/") || strings.HasPrefix(p, "/v1beta/") || strings.HasPrefix(p, "/internal/") {
		return true
	}
	accept := strings.ToLower(c.GetHeader("Accept"))
	return strings.Contains(accept, "application/json")
}

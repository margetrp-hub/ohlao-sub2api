package production

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/margetrp-hub/image-agent-studio/apps/server-go/internal/netguard"
)

type embeddedTenantKey struct{}

// EmbeddedTenantMeta records original site origin and subsite forwarding headers
// so async studio jobs running inside Sub2API preserve tenant routing and billing.
type EmbeddedTenantMeta struct {
	Host           string `json:"host,omitempty"`
	SubsiteHost    string `json:"subsiteHost,omitempty"`
	EdgeSecret     string `json:"edgeSecret,omitempty"`
	ForwardedProto string `json:"forwardedProto,omitempty"`
	ExternalOrigin string `json:"externalOrigin,omitempty"`
}

func withEmbeddedTenant(ctx context.Context, meta EmbeddedTenantMeta) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, embeddedTenantKey{}, meta)
}

func embeddedTenantFromContext(ctx context.Context) (EmbeddedTenantMeta, bool) {
	if ctx == nil {
		return EmbeddedTenantMeta{}, false
	}
	meta, ok := ctx.Value(embeddedTenantKey{}).(EmbeddedTenantMeta)
	return meta, ok
}

func (s *Server) requestExternalOrigin(r *http.Request) string {
	if r == nil {
		return ""
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	} else if strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") {
		if remoteIP := s.requestRemoteIP(r); (remoteIP != nil && s.isTrustedProxy(remoteIP)) || s.cfg.AllowSameOriginEmbed {
			scheme = "https"
		}
	}
	host := strings.TrimSpace(r.Host)
	if host == "" {
		return ""
	}
	return scheme + "://" + host
}

func (s *Server) extractEmbeddedTenantMeta(r *http.Request) EmbeddedTenantMeta {
	if r == nil {
		return EmbeddedTenantMeta{}
	}
	return EmbeddedTenantMeta{
		Host:           strings.TrimSpace(r.Host),
		SubsiteHost:    strings.TrimSpace(r.Header.Get("X-Subsite-Host")),
		EdgeSecret:     strings.TrimSpace(r.Header.Get("X-Subsite-Edge-Secret")),
		ForwardedProto: strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")),
		ExternalOrigin: s.requestExternalOrigin(r),
	}
}

func (s *Server) effectiveSiteBase(r *http.Request) string {
	if (s.cfg.AllowSameOriginEmbed || s.cfg.InProcessTransport != nil) && r != nil {
		if origin := s.requestExternalOrigin(r); origin != "" {
			return strings.TrimRight(origin, "/")
		}
	}
	base := strings.TrimSuffix(strings.TrimSuffix(s.cfg.AIGatewayBaseURL, "/v1"), "/api/v1")
	return strings.TrimRight(base, "/")
}

func (s *Server) personalProvidersAllowed(ctx context.Context) bool {
	if s.cfg.AllowPersonalProvidersFunc != nil {
		return s.cfg.AllowPersonalProvidersFunc(ctx)
	}
	return true
}

func isInProcessTarget(ctx context.Context, cfg Config, rawURL string) bool {
	if cfg.InProcessTransport == nil {
		return false
	}
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	if cfg.InProcessGatewayHost != "" && strings.EqualFold(u.Hostname(), cfg.InProcessGatewayHost) {
		return true
	}
	if meta, ok := embeddedTenantFromContext(ctx); ok && meta.ExternalOrigin != "" && sameHTTPOrigin(rawURL, meta.ExternalOrigin) {
		return true
	}
	return false
}

func isPersonalProviderBase(ctx context.Context, cfg Config, requestedBase string) bool {
	trimmed := strings.TrimSpace(requestedBase)
	if trimmed == "" {
		return false
	}
	if isInProcessTarget(ctx, cfg, trimmed) {
		return false
	}
	if cfg.AIGatewayBaseURL != "" && sameHTTPOrigin(trimmed, cfg.AIGatewayBaseURL) {
		return false
	}
	return true
}

func validateOutboundWithInProcess(ctx context.Context, cfg Config, rawURL string, allowQuery bool) error {
	if isInProcessTarget(ctx, cfg, rawURL) {
		return nil
	}
	return netguard.ValidateOutboundURL(rawURL, cfg.AllowPrivateProviderURLs, allowQuery)
}

func isAllowedInProcessPath(path string) bool {
	return path == "/api/v1/auth/me" ||
		path == "/api/v1/user/profile" ||
		path == "/api/v1/keys" ||
		strings.HasPrefix(path, "/api/v1/keys/") ||
		strings.HasPrefix(path, "/v1/") ||
		strings.HasPrefix(path, "/v1beta/")
}

type inProcessRoutingTransport struct {
	cfg      Config
	fallback http.RoundTripper
}

func (t *inProcessRoutingTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if req != nil && req.URL != nil && t.cfg.InProcessTransport != nil && isInProcessTarget(req.Context(), t.cfg, req.URL.String()) {
		if !isAllowedInProcessPath(req.URL.Path) {
			return nil, fmt.Errorf("in-process gateway path not permitted: %s", req.URL.Path)
		}
		cloned := req.Clone(req.Context())
		cloned.RequestURI = ""
		cloned.URL.Scheme = "http"
		if t.cfg.InProcessGatewayHost != "" {
			cloned.URL.Host = t.cfg.InProcessGatewayHost
		}
		if meta, ok := embeddedTenantFromContext(req.Context()); ok {
			if meta.Host != "" {
				cloned.Host = meta.Host
				cloned.Header.Set("Host", meta.Host)
			}
			if meta.SubsiteHost != "" {
				cloned.Header.Set("X-Subsite-Host", meta.SubsiteHost)
			}
			if meta.EdgeSecret != "" {
				cloned.Header.Set("X-Subsite-Edge-Secret", meta.EdgeSecret)
			}
			if meta.ForwardedProto != "" {
				cloned.Header.Set("X-Forwarded-Proto", meta.ForwardedProto)
			}
		}
		return t.cfg.InProcessTransport.RoundTrip(cloned)
	}
	return t.fallback.RoundTrip(req)
}

func newInProcessAwareClient(cfg Config, timeout time.Duration) *http.Client {
	client := netguard.NewSafeHTTPClient(cfg.AllowPrivateProviderURLs, timeout)
	if cfg.InProcessTransport == nil {
		return client
	}
	baseRT := client.Transport
	if baseRT == nil {
		baseRT = http.DefaultTransport
	}
	client.Transport = &inProcessRoutingTransport{
		cfg:      cfg,
		fallback: baseRT,
	}
	return client
}

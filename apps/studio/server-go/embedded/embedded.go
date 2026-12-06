package embedded

import (
	"context"
	"io/fs"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/margetrp-hub/image-agent-studio/apps/server-go/internal/production"
)

// Options configures the embedded Sub2API-integrated Studio server.
type Options struct {
	DataDir                    string
	GatewayBaseURL             string
	InProcessGatewayHost       string
	InProcessTransport         http.RoundTripper
	AllowSameOriginEmbed       bool
	AllowPersonalProvidersFunc func(ctx context.Context) bool
	StaticFS                   fs.FS
	Version                    string
}

// StudioServer wraps the pure Go Studio runtime for in-process mounting inside Sub2API.
type StudioServer struct {
	inner *production.Server
}

// New initializes an embedded StudioServer backed by Sub2API gateway authentication.
func New(opts Options) (*StudioServer, error) {
	cfg := production.LoadConfig()
	cfg.AuthMode = "gateway"
	cfg.GatewayType = "sub2api"
	cfg.GatewayAuth = "account"
	cfg.AllowSameOriginEmbed = opts.AllowSameOriginEmbed
	cfg.InProcessTransport = opts.InProcessTransport
	cfg.AllowPersonalProvidersFunc = opts.AllowPersonalProvidersFunc
	if opts.StaticFS != nil {
		cfg.StaticFS = opts.StaticFS
	}

	host := strings.TrimSpace(opts.InProcessGatewayHost)
	if host == "" {
		host = "sub2api.internal"
	}
	cfg.InProcessGatewayHost = host

	if dir := strings.TrimSpace(opts.DataDir); dir != "" {
		if abs, err := filepath.Abs(dir); err == nil {
			cfg.DataDir = abs
		} else {
			cfg.DataDir = dir
		}
	}

	gwBase := strings.TrimRight(strings.TrimSpace(opts.GatewayBaseURL), "/")
	if gwBase == "" {
		gwBase = "http://" + host
	}
	cfg.AIGatewayBaseURL = gwBase

	if v := strings.TrimSpace(opts.Version); v != "" {
		cfg.Version = v
	}

	srv := production.NewServer(cfg)
	if err := srv.StartupError(); err != nil {
		_ = srv.Close()
		return nil, err
	}
	return &StudioServer{inner: srv}, nil
}

func (s *StudioServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if s == nil || s.inner == nil {
		http.Error(w, "studio server unavailable", http.StatusServiceUnavailable)
		return
	}
	s.inner.ServeHTTP(w, r)
}

func (s *StudioServer) BeginShutdown() {
	if s != nil && s.inner != nil {
		s.inner.BeginShutdown()
	}
}

func (s *StudioServer) Close() error {
	if s != nil && s.inner != nil {
		return s.inner.Close()
	}
	return nil
}

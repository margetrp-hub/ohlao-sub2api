package repository

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/claude"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type anthropicPublicAPIAccountRepo struct {
	service.AccountRepository
	account *service.Account
}

func (r *anthropicPublicAPIAccountRepo) GetByID(context.Context, int64) (*service.Account, error) {
	return r.account, nil
}

// Observe requests after the production HTTP transport, not only the builders:
// generated public API probes must not acquire OAuth/SDK/browser identities.
func TestHTTPUpstreamAnthropicPublicAPIProbeHeaders(t *testing.T) {
	for _, tc := range []struct {
		name      string
		models    bool
		platform  string
		protocol  string
		path      string
		bearer    bool
		overrides bool
	}{
		{name: "models_custom_base", models: true, platform: service.PlatformAnthropic, path: "/tenant/v1/models"},
		{name: "models_bearer_and_overrides", models: true, platform: service.PlatformAnthropic, path: "/tenant/v1/models", bearer: true, overrides: true},
		{name: "models_antigravity_compatible", models: true, platform: service.PlatformAntigravity, path: "/antigravity/v1/models"},
		{name: "connection_custom_base", platform: service.PlatformAnthropic, path: "/tenant/v1/messages?beta=true"},
		{name: "connection_bearer_and_overrides", platform: service.PlatformAnthropic, path: "/tenant/v1/messages?beta=true", bearer: true, overrides: true},
		{name: "cn_native_connection", platform: service.PlatformZhipu, protocol: service.APIProtocolAnthropic, path: "/tenant/v1/messages"},
		{name: "cn_adaptive_connection", platform: service.PlatformZhipu, protocol: service.APIProtocolAdaptive, path: "/tenant/v1/messages"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			type observedRequest struct {
				method string
				path   string
				header http.Header
			}
			observed := make(chan observedRequest, 4)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				observed <- observedRequest{r.Method, r.URL.RequestURI(), r.Header.Clone()}
				switch {
				case strings.HasSuffix(r.URL.Path, "/models"):
					w.Header().Set("Content-Type", "application/json")
					_, _ = io.WriteString(w, `{"data":[{"id":"claude-test"}]}`)
				case strings.HasSuffix(r.URL.Path, "/chat/completions"):
					w.Header().Set("Content-Type", "text/event-stream")
					_, _ = io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
				case strings.HasSuffix(r.URL.Path, "/messages"):
					w.Header().Set("Content-Type", "text/event-stream")
					_, _ = io.WriteString(w, "data: {\"type\":\"content_block_delta\",\"delta\":{\"text\":\"ok\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n")
				default:
					http.NotFound(w, r)
				}
			}))
			t.Cleanup(server.Close)

			baseURL := server.URL + "/tenant"
			if tc.platform == service.PlatformAntigravity {
				baseURL = server.URL + "/antigravity"
			}
			account := &service.Account{
				ID: 1, Name: "public-api-headers", Type: service.AccountTypeAPIKey,
				Platform: tc.platform, Status: service.StatusActive, Concurrency: 1,
				Credentials: map[string]any{"api_key": "test-public-key", "base_url": baseURL},
			}
			if tc.protocol != "" {
				account.Credentials["api_protocol"] = tc.protocol
				account.Credentials["api_base_urls"] = map[string]any{
					service.APIProtocolAnthropic:       baseURL,
					service.APIProtocolChatCompletions: server.URL + "/chat/v1",
				}
			}
			if tc.bearer {
				account.Extra = map[string]any{"anthropic_apikey_auth_scheme": service.AnthropicAPIKeyAuthSchemeAuthorizationBearer}
			}
			if tc.overrides {
				account.Credentials["header_override_enabled"] = true
				account.Credentials["header_overrides"] = map[string]any{
					"User-Agent": "owned-gateway/1.0", "Anthropic-Beta": "configured-beta", "X-Workspace": "test-workspace",
				}
			}
			cfg := &config.Config{Security: config.SecurityConfig{URLAllowlist: config.URLAllowlistConfig{
				Enabled: false, AllowInsecureHTTP: true, AllowPrivateHosts: true,
			}}}
			svc := service.NewAccountTestService(&anthropicPublicAPIAccountRepo{account: account}, nil, nil, nil, nil, NewHTTPUpstream(cfg), cfg, nil)
			if tc.models {
				models, err := svc.FetchUpstreamSupportedModels(t.Context(), account)
				require.NoError(t, err)
				require.Equal(t, []string{"claude-test"}, models)
			} else {
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest(http.MethodPost, "/account-test", nil)
				require.NoError(t, svc.TestAccountConnection(c, account.ID, "claude-test", "hello", service.AccountTestModeDefault))
			}

			close(observed)
			var actual *observedRequest
			count := 0
			for request := range observed {
				count++
				if request.path == tc.path {
					actual = &request
				}
			}
			if tc.protocol == service.APIProtocolAdaptive {
				require.Equal(t, 2, count)
			} else {
				require.Equal(t, 1, count)
			}
			require.NotNil(t, actual, "must use the configured compatible base URL")
			header := actual.header
			// Per upstream 328009bd1c, official api.anthropic.com uses standard probes while
			// custom third-party Anthropic connection probes send Claude Code DefaultHeaders.
			usesClaudeCodeProbe := tc.platform == service.PlatformAnthropic && !tc.models
			if usesClaudeCodeProbe {
				defaults := claude.DefaultHeaders()
				require.Equal(t, defaults["X-Stainless-Runtime"], header.Get("X-Stainless-Runtime"))
				require.Equal(t, defaults["X-App"], header.Get("X-App"))
				require.Equal(t, defaults["Anthropic-Dangerous-Direct-Browser-Access"], header.Get("Anthropic-Dangerous-Direct-Browser-Access"))
			} else {
				for name := range header {
					require.False(t, strings.HasPrefix(strings.ToLower(name), "x-stainless-"), "unexpected SDK identity header %s", name)
				}
				require.Empty(t, header.Get("X-App"))
				require.Empty(t, header.Get("Anthropic-Dangerous-Direct-Browser-Access"))
			}
			require.Equal(t, "2023-06-01", header.Get("Anthropic-Version"))
			expectedBeta := claude.APIKeyBetaHeader
			if tc.protocol == service.APIProtocolAnthropic {
				expectedBeta = ""
			}
			if tc.overrides {
				require.Equal(t, "owned-gateway/1.0", header.Get("User-Agent"))
				require.Equal(t, "test-workspace", header.Get("X-Workspace"))
				expectedBeta = "configured-beta"
			} else if usesClaudeCodeProbe {
				require.Equal(t, claude.DefaultUserAgent(), header.Get("User-Agent"))
			} else {
				require.Equal(t, "Go-http-client/1.1", header.Get("User-Agent"))
			}
			require.Equal(t, expectedBeta, header.Get("Anthropic-Beta"))
			if tc.bearer {
				require.Equal(t, "Bearer test-public-key", header.Get("Authorization"))
				require.Empty(t, header.Get("X-Api-Key"))
			} else {
				require.Equal(t, "test-public-key", header.Get("X-Api-Key"))
				require.Empty(t, header.Get("Authorization"))
			}
			if tc.models {
				require.Equal(t, http.MethodGet, actual.method)
				require.Equal(t, "application/json", header.Get("Accept"))
			} else {
				require.Equal(t, http.MethodPost, actual.method)
				require.Equal(t, "application/json", header.Get("Content-Type"))
				if tc.protocol != "" {
					require.Equal(t, "text/event-stream", header.Get("Accept"))
				}
			}
		})
	}
}

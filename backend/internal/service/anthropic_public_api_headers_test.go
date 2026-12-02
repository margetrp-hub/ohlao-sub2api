package service

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/claude"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestAnthropicPublicAPIInferenceDoesNotInventClientIdentity(t *testing.T) {
	body := []byte(`{"model":"claude-sonnet-4-5","max_tokens":16,"messages":[{"role":"user","content":"hi"}]}`)
	for _, path := range []string{"gateway", "passthrough", "cn_native"} {
		for _, clientUA := range []string{"", "actual-client/1.0"} {
			t.Run(path+"/"+clientUA, func(t *testing.T) {
				account := &Account{
					ID: 1, Type: AccountTypeAPIKey, Platform: PlatformAnthropic,
					Credentials: map[string]any{"api_key": "test-key", "base_url": "https://compatible.example/tenant"},
				}
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil)
				if clientUA != "" {
					c.Request.Header.Set("User-Agent", clientUA)
				}
				gateway := &GatewayService{cfg: upstreamModelSyncTestConfig()}
				var req *http.Request
				var err error
				switch path {
				case "gateway":
					req, _, err = gateway.buildUpstreamRequest(t.Context(), c, account, body, "test-key", "apikey", "claude-sonnet-4-5", false, false)
				case "passthrough":
					req, _, err = gateway.buildUpstreamRequestAnthropicAPIKeyPassthrough(t.Context(), c, account, body, "test-key")
				case "cn_native":
					account.Platform = PlatformZhipu
					native := &OpenAIGatewayService{cfg: upstreamModelSyncTestConfig()}
					req, _, err = native.buildNativeAnthropicUpstreamRequest(t.Context(), c, account, body, "test-key", "https://compatible.example/tenant/v1/messages")
				}
				require.NoError(t, err)
				require.Equal(t, "compatible.example", req.URL.Host)
				require.Equal(t, "/tenant/v1/messages", req.URL.Path)
				require.Equal(t, clientUA, getHeaderRaw(req.Header, "User-Agent"), "preserve genuine caller identity without generating CLI metadata")
				require.Equal(t, "test-key", getHeaderRaw(req.Header, "X-Api-Key"))
				require.Empty(t, getHeaderRaw(req.Header, "Authorization"))
				require.Equal(t, "application/json", getHeaderRaw(req.Header, "Content-Type"))
				require.Equal(t, "2023-06-01", getHeaderRaw(req.Header, "Anthropic-Version"))
				for name := range req.Header {
					require.False(t, strings.HasPrefix(strings.ToLower(name), "x-stainless-"), "unexpected generated SDK identity %s", name)
				}
				require.Empty(t, getHeaderRaw(req.Header, "X-App"))
				require.Empty(t, getHeaderRaw(req.Header, "Anthropic-Dangerous-Direct-Browser-Access"))
			})
		}
	}
}

func TestAnthropicOAuthProbesRetainCompatibilityHeaders(t *testing.T) {
	account := &Account{
		ID: 1, Type: AccountTypeOAuth, Platform: PlatformAnthropic,
		Credentials: map[string]any{"access_token": "test-oauth-token"},
	}
	upstream := &anthropicHTTPUpstreamRecorder{resp: &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader("data: {\"type\":\"content_block_delta\",\"delta\":{\"text\":\"ok\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n")),
	}}
	svc := &AccountTestService{cfg: upstreamModelSyncTestConfig(), httpUpstream: upstream}
	modelsReq, err := svc.buildAnthropicUpstreamModelsRequest(t.Context(), account)
	require.NoError(t, err)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/account-test", nil)
	require.NoError(t, svc.testClaudeAccountConnection(c, account, "claude-sonnet-4-5"))
	for _, req := range []*http.Request{modelsReq, upstream.lastReq} {
		require.NotNil(t, req)
		require.Equal(t, "api.anthropic.com", req.URL.Host)
		require.Equal(t, "Bearer test-oauth-token", req.Header.Get("Authorization"))
		require.Equal(t, claude.DefaultBetaHeader, req.Header.Get("Anthropic-Beta"))
		for name, value := range claude.DefaultHeaders() {
			require.Equal(t, value, req.Header.Get(name), "OAuth compatibility header %s must be unchanged", name)
		}
	}
}

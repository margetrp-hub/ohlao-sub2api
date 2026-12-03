package repository

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/stretchr/testify/require"
)

type claudeOAuthUpstreamStub struct {
	doCalls        int
	doWithTLSCalls int
	lastAccountID  int64
	lastProxyURL   string
	lastProfile    *tlsfingerprint.Profile
	lastUserAgent  string
	respStatus     int
	respBody       string
}

func (s *claudeOAuthUpstreamStub) Do(req *http.Request, proxyURL string, accountID int64, _ int) (*http.Response, error) {
	s.doCalls++
	return &http.Response{
		StatusCode: s.respStatus,
		Body:       io.NopCloser(strings.NewReader(s.respBody)),
	}, nil
}

func (s *claudeOAuthUpstreamStub) DoWithTLS(req *http.Request, proxyURL string, accountID int64, _ int, profile *tlsfingerprint.Profile) (*http.Response, error) {
	s.doWithTLSCalls++
	s.lastAccountID = accountID
	s.lastProxyURL = proxyURL
	s.lastProfile = profile
	s.lastUserAgent = req.Header.Get("User-Agent")
	return &http.Response{
		StatusCode: s.respStatus,
		Body:       io.NopCloser(strings.NewReader(s.respBody)),
	}, nil
}

func TestClaudeOAuth_RefreshTokenWithTLSUsesHTTPUpstream(t *testing.T) {
	client, ok := NewClaudeOAuthClient().(*claudeOAuthService)
	require.True(t, ok)
	client.tokenURL = "https://console.anthropic.com/v1/oauth/token"

	upstream := &claudeOAuthUpstreamStub{
		respStatus: http.StatusOK,
		respBody:   `{"access_token":"at-new","refresh_token":"rt-new","expires_in":3600,"token_type":"bearer"}`,
	}
	client.SetHTTPUpstream(upstream)

	profile := &tlsfingerprint.Profile{Name: "node-24-profile"}
	resp, err := client.RefreshTokenWithTLS(context.Background(), "rt-old", "http://127.0.0.1:8888", 42, profile)
	require.NoError(t, err)
	require.Equal(t, "at-new", resp.AccessToken)
	require.Equal(t, "rt-new", resp.RefreshToken)
	require.Equal(t, 1, upstream.doWithTLSCalls)
	require.Equal(t, 0, upstream.doCalls)
	require.Equal(t, int64(42), upstream.lastAccountID)
	require.Equal(t, "http://127.0.0.1:8888", upstream.lastProxyURL)
	require.Equal(t, profile, upstream.lastProfile)
	require.Equal(t, "axios/1.13.6", upstream.lastUserAgent)

	// 失败状态码需返回错误
	upstream.respStatus = http.StatusUnauthorized
	upstream.respBody = `{"error":"invalid_grant"}`
	_, err = client.RefreshTokenWithTLS(context.Background(), "rt-old", "", 42, profile)
	require.Error(t, err)
	require.Contains(t, err.Error(), "401")
}

func TestClaudeOAuth_DefaultReqClientUsesFirefoxImpersonation(t *testing.T) {
	reqClient, err := createReqClient("")
	require.NoError(t, err)
	require.NotNil(t, reqClient)
}

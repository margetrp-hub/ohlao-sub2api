package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/claude"
	"github.com/Wei-Shaw/sub2api/internal/pkg/oauth"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/stretchr/testify/require"
)

type antiBanOAuthTLSClientStub struct {
	tlsCalls    int
	plainCalls  int
	lastProfile *tlsfingerprint.Profile
	lastAcctID  int64
}

func (s *antiBanOAuthTLSClientStub) GetOrganizationUUID(context.Context, string, string) (string, error) {
	return "", nil
}
func (s *antiBanOAuthTLSClientStub) GetAuthorizationCode(context.Context, string, string, string, string, string, string) (string, error) {
	return "", nil
}
func (s *antiBanOAuthTLSClientStub) ExchangeCodeForToken(context.Context, string, string, string, string, bool) (*oauth.TokenResponse, error) {
	return nil, nil
}
func (s *antiBanOAuthTLSClientStub) RefreshToken(context.Context, string, string) (*oauth.TokenResponse, error) {
	s.plainCalls++
	return &oauth.TokenResponse{AccessToken: "plain"}, nil
}
func (s *antiBanOAuthTLSClientStub) RefreshTokenWithTLS(_ context.Context, _, _ string, accountID int64, profile *tlsfingerprint.Profile) (*oauth.TokenResponse, error) {
	s.tlsCalls++
	s.lastAcctID = accountID
	s.lastProfile = profile
	return &oauth.TokenResponse{
		AccessToken:  "tls-access",
		RefreshToken: "tls-refresh",
		ExpiresIn:    3600,
	}, nil
}

type antiBanUsageFetcherStub struct {
	lastOpts *ClaudeUsageFetchOptions
}

func (s *antiBanUsageFetcherStub) FetchUsage(context.Context, string, string) (*ClaudeUsageResponse, error) {
	return &ClaudeUsageResponse{}, nil
}

func (s *antiBanUsageFetcherStub) FetchUsageWithOptions(_ context.Context, opts *ClaudeUsageFetchOptions) (*ClaudeUsageResponse, error) {
	s.lastOpts = opts
	return &ClaudeUsageResponse{}, nil
}

func TestAntiBanOutbound_ClaudeOAuthRefreshDefaultsTLSProfile(t *testing.T) {
	client := &antiBanOAuthTLSClientStub{}
	oauthSvc := NewOAuthService(nil, client)

	acc := &Account{
		ID:       77,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Credentials: map[string]any{
			"refresh_token": "rt-secret",
		},
	}

	info, err := oauthSvc.RefreshAccountToken(context.Background(), acc)
	require.NoError(t, err)
	require.Equal(t, "tls-access", info.AccessToken)
	require.Equal(t, 1, client.tlsCalls)
	require.Equal(t, 0, client.plainCalls)
	require.Equal(t, int64(77), client.lastAcctID)
	require.NotNil(t, client.lastProfile)
}

func TestAntiBanOutbound_ClaudeUsageFallsBackToLatestUAAndTLS(t *testing.T) {
	fetcher := &antiBanUsageFetcherStub{}
	svc := &AccountUsageService{
		usageFetcher: fetcher,
	}

	acc := &Account{
		ID:       88,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Credentials: map[string]any{
			"access_token": "at-secret",
		},
	}

	_, err := svc.fetchOAuthUsageRaw(context.Background(), acc)
	require.NoError(t, err)
	require.NotNil(t, fetcher.lastOpts)
	require.NotNil(t, fetcher.lastOpts.TLSProfile)
	require.NotNil(t, fetcher.lastOpts.Fingerprint)
	require.Equal(t, claude.DefaultUserAgent(), fetcher.lastOpts.Fingerprint.UserAgent)
	require.NotEqual(t, "claude-code/2.1.7", fetcher.lastOpts.Fingerprint.UserAgent)
}

func TestAntiBanOutbound_CodexQuotaHeadersAvoidHardcodedZHCN(t *testing.T) {
	headers := buildCodexCommonHeaders("at", "acct-1", false)
	require.Equal(t, "en-US", headers["oai-language"])
}

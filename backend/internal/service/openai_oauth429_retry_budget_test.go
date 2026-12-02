//go:build unit

package service

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type oauth429ExtendingRepo struct {
	oauth429RateLimitRepo
	extended bool
	until    time.Time
}

func (r *oauth429ExtendingRepo) SetRateLimitedIfLater(_ context.Context, _ int64, until time.Time) error {
	r.extended = true
	if until.After(r.until) {
		r.until = until
	}
	return nil
}

func TestOpenAIOAuth429RetryBudgetDoesNotShortenConcurrentCooldown(t *testing.T) {
	later := time.Now().Add(5 * time.Hour)
	repo := &oauth429ExtendingRepo{until: later}
	svc := &OpenAIGatewayService{accountRepo: repo}
	account := &Account{ID: 980, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	err := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, nil, nil, "limited", false, false)
	require.True(t, svc.PrepareOpenAIOAuth429Retry(context.Background(), account, err, time.Second, false))
	require.True(t, repo.extended)
	require.Equal(t, later, repo.until)
	require.Zero(t, repo.setRateLimitedCalls)
}

func TestOpenAIOAuth429RetryBudgetPreservesLongWait(t *testing.T) {
	repo := &oauth429RateLimitRepo{}
	svc := &OpenAIGatewayService{accountRepo: repo}
	account := &Account{ID: 981, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	err := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, http.Header{"Retry-After": []string{"90"}}, nil, "limited", false, false)

	require.True(t, err.RetryableOnSameAccount)
	require.True(t, err.ShouldRetryNextAccount())
	require.Equal(t, 90*time.Second, err.SameAccountRetryDelay)
	require.Equal(t, 3, err.SameAccountRetryMax)
	require.Equal(t, OpenAIOAuthTransient429Reason, err.Reason)
	require.Zero(t, repo.setRateLimitedCalls)
	require.False(t, svc.isOpenAIAccountRuntimeBlocked(account))
}

func TestOpenAIOAuth429RetryBudgetStopsUnserviceableWait(t *testing.T) {
	for _, tc := range []struct {
		name          string
		retryAfter    string
		requestBudget time.Duration
	}{
		{name: "service window", retryAfter: "180"},
		{name: "request deadline", retryAfter: "90", requestBudget: 20 * time.Second},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &oauth429RateLimitRepo{}
			svc := &OpenAIGatewayService{accountRepo: repo}
			account := &Account{ID: 982, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
			before := time.Now()
			err := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, http.Header{"Retry-After": []string{tc.retryAfter}}, nil, "limited", false, false)
			if tc.requestBudget > 0 {
				ctx, cancel := context.WithTimeout(context.Background(), tc.requestBudget)
				defer cancel()
				require.False(t, svc.PrepareOpenAIOAuth429Retry(ctx, account, err, err.SameAccountRetryDelay, true))
			}
			require.False(t, err.RetryableOnSameAccount)
			require.False(t, err.ShouldRetryNextAccount(), "the logical request must end instead of bypassing its wait budget with another account")
			require.Equal(t, http.StatusTooManyRequests, err.StatusCode)
			require.Equal(t, tc.retryAfter, err.ResponseHeaders.Get("Retry-After"))
			require.True(t, svc.isOpenAIAccountRuntimeBlocked(account))
			require.Equal(t, 1, repo.setRateLimitedCalls)
			require.False(t, repo.lastRateLimitedUntil.Before(before.Add(err.SameAccountRetryDelay)))
		})
	}
}

func TestOpenAIOAuth429RetryBudgetCountExhaustionKeepsCrossAccountBudget(t *testing.T) {
	repo := &oauth429RateLimitRepo{}
	svc := &OpenAIGatewayService{accountRepo: repo}
	account := &Account{ID: 983, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	err := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, nil, nil, "limited", false, false)

	require.True(t, svc.PrepareOpenAIOAuth429Retry(context.Background(), account, err, time.Second, false))
	require.True(t, err.ShouldRetryNextAccount(), "same-account exhaustion must not consume or replace the existing cross-account counter")
	require.True(t, svc.isOpenAIAccountRuntimeBlocked(account))
	require.Equal(t, 1, repo.setRateLimitedCalls)
	require.Greater(t, time.Until(repo.lastRateLimitedUntil), 4*time.Second)
}

func TestOpenAIOAuth429RetryBudgetExpiredWindowKeepsRetryAfterCooldown(t *testing.T) {
	svc := &OpenAIGatewayService{}
	account := &Account{ID: 984, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	svc.openaiOAuth429RetryStartedAt.Store(account.ID, time.Now().Add(-openAIOAuth429RetryWindow-time.Second))
	before := time.Now()
	svc.markOpenAIOAuth429RateLimited(context.Background(), account, http.Header{"Retry-After": []string{"90"}}, nil)
	value, ok := svc.openaiAccountRuntimeBlockUntil.Load(account.ID)
	require.True(t, ok)
	require.False(t, value.(time.Time).Before(before.Add(90*time.Second)))
}

func TestOpenAIOAuth429RetryBudgetDoesNotChangeOtherPolicies(t *testing.T) {
	for _, tc := range []struct {
		name    string
		account *Account
		headers http.Header
		body    []byte
	}{
		{name: "API key", account: &Account{ID: 985, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}},
		{name: "Grok OAuth", account: &Account{ID: 986, Platform: PlatformGrok, Type: AccountTypeOAuth}},
		{name: "disabled account", account: &Account{ID: 989, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, body: []byte(`{"error":{"code":"account_disabled"}}`)},
		{name: "quota exhaustion", account: &Account{ID: 987, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, headers: http.Header{"X-Codex-Primary-Used-Percent": []string{"100"}, "X-Codex-Primary-Reset-After-Seconds": []string{"18000"}, "X-Codex-Primary-Window-Minutes": []string{"300"}}},
		{name: "request capacity", account: &Account{ID: 988, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, body: []byte(`{"error":{"code":"server_is_overloaded","message":"Server is overloaded, please try again later"}}`)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &oauth429RateLimitRepo{}
			svc := &OpenAIGatewayService{accountRepo: repo}
			err := svc.newOpenAIAccountFailoverError(tc.account, http.StatusTooManyRequests, tc.headers, tc.body, "limited", false, false)
			require.NotEqual(t, OpenAIOAuthTransient429Reason, err.Reason)
			require.True(t, svc.PrepareOpenAIOAuth429Retry(context.Background(), tc.account, err, 10*time.Minute, false))
			require.Zero(t, repo.setRateLimitedCalls)
			require.False(t, svc.isOpenAIAccountRuntimeBlocked(tc.account))
		})
	}
}

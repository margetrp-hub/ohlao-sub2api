//go:build unit

package service

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestOpenAIOAuth429RetryStartRechecksDeadlineAfterSlotAcquisition(t *testing.T) {
	svc := &OpenAIGatewayService{}
	account := &Account{ID: 995, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	failoverErr := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, nil, nil, "limited", false, false)
	require.True(t, svc.PrepareOpenAIOAuth429Retry(context.Background(), account, failoverErr, time.Second, true))
	require.True(t, svc.CanStartOpenAIOAuth429Retry(context.Background(), account, failoverErr))
	require.False(t, svc.isOpenAIAccountRuntimeBlocked(account), "an allowed transient retry must not block itself")

	// Model the handoff after a slot acquisition that finished beyond the
	// previously approved deadline, without a timing-dependent sleep in the test.
	failoverErr.SameAccountRetryDeadline = time.Now().Add(-time.Millisecond)
	require.False(t, svc.CanStartOpenAIOAuth429Retry(context.Background(), account, failoverErr))
	require.False(t, failoverErr.RetryableOnSameAccount)
	require.False(t, failoverErr.ShouldRetryNextAccount(), "an expired logical request must not be replayed elsewhere")
	require.Equal(t, OpenAIOAuthTransient429Reason, failoverErr.Reason)
	require.Equal(t, http.StatusTooManyRequests, failoverErr.StatusCode)
}

func TestOpenAIOAuth429RetryStartHonorsConcurrentQuotaBlock(t *testing.T) {
	for _, runtimeBlock := range []bool{true, false} {
		name := "persisted_quota_snapshot"
		if runtimeBlock {
			name = "runtime_quota_block"
		}
		t.Run(name, func(t *testing.T) {
			svc := &OpenAIGatewayService{}
			account := &Account{ID: 996, Platform: PlatformOpenAI, Type: AccountTypeOAuth}
			failoverErr := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, nil, nil, "limited", false, false)
			require.True(t, svc.PrepareOpenAIOAuth429Retry(context.Background(), account, failoverErr, time.Second, true))
			require.True(t, svc.CanStartOpenAIOAuth429Retry(context.Background(), account, failoverErr))
			var quotaUntil time.Time
			if runtimeBlock {
				// A separate request reports real five-hour quota exhaustion while
				// this request is waiting with its older account snapshot.
				svc.markOpenAIOAuth429RateLimited(context.Background(), account, http.Header{
					"X-Codex-Primary-Used-Percent":        {"100"},
					"X-Codex-Primary-Reset-After-Seconds": {"18000"},
					"X-Codex-Primary-Window-Minutes":      {"300"},
				}, nil)
				value, ok := svc.openaiAccountRuntimeBlockUntil.Load(account.ID)
				require.True(t, ok)
				quotaUntil = value.(time.Time)
			} else {
				quotaUntil = time.Now().Add(5 * time.Hour)
				account.RateLimitResetAt = &quotaUntil
			}
			require.False(t, svc.CanStartOpenAIOAuth429Retry(context.Background(), account, failoverErr))
			require.False(t, failoverErr.RetryableOnSameAccount)
			require.True(t, failoverErr.ShouldRetryNextAccount(), "new account unavailability must retain the existing cross-account policy")
			require.Equal(t, OpenAIOAuthTransient429Reason, failoverErr.Reason)
			if runtimeBlock {
				value, _ := svc.openaiAccountRuntimeBlockUntil.Load(account.ID)
				require.Equal(t, quotaUntil, value, "retry validation must not shorten the real quota cooldown")
			}

			// Expired blocks must not permanently disable later requests.
			expired := time.Now().Add(-time.Second)
			account.RateLimitResetAt = &expired
			svc.openaiAccountRuntimeBlockUntil.Store(account.ID, expired)
			laterAttempt := svc.newOpenAIAccountFailoverError(account, http.StatusTooManyRequests, nil, nil, "limited", false, false)
			require.True(t, svc.CanStartOpenAIOAuth429Retry(context.Background(), account, laterAttempt))
		})
	}
}

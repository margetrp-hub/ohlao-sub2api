package handler

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestOpenAIOAuth429RetryBackoffNeverPrecedesRetryAfter(t *testing.T) {
	for _, tc := range []struct {
		retryCount int
		minimum    time.Duration
		backoff    time.Duration
	}{
		{retryCount: 1, backoff: 500 * time.Millisecond},
		{retryCount: 2, backoff: time.Second},
		{retryCount: 3, backoff: 2 * time.Second},
		{retryCount: 100, backoff: 8 * time.Second},
		{retryCount: 1, minimum: 90 * time.Second, backoff: 500 * time.Millisecond},
	} {
		err := &service.UpstreamFailoverError{Reason: service.OpenAIOAuthTransient429Reason, SameAccountRetryDelay: tc.minimum}
		minimum := max(tc.minimum, tc.backoff)
		for i := 0; i < 20; i++ {
			delay := sameAccountRetryDelayFor(err, tc.retryCount)
			require.GreaterOrEqual(t, delay, minimum)
			require.LessOrEqual(t, delay, minimum+tc.backoff/4)
		}
	}
}

func TestOpenAIOAuth429RetryRequestBudgetRejectsBeforeWaiting(t *testing.T) {
	h := &OpenAIGatewayHandler{gatewayService: &service.OpenAIGatewayService{}}
	account := &service.Account{ID: 991, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth}
	err := &service.UpstreamFailoverError{StatusCode: http.StatusTooManyRequests, Reason: service.OpenAIOAuthTransient429Reason, RetryableOnSameAccount: true, SameAccountRetryMax: 3, SameAccountRetryDelay: 90 * time.Second, SameAccountRetryDeadline: time.Now().Add(2 * time.Minute)}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	delay, allowed := h.prepareOpenAISameAccountRetry(ctx, account, err, 0, 3)
	require.False(t, allowed)
	require.GreaterOrEqual(t, delay, 90*time.Second)
	require.False(t, err.ShouldRetryNextAccount())
	require.NoError(t, ctx.Err(), "an unserviceable wait returns before the request deadline")
}

func TestOpenAIOAuth429RetryHonorsZeroAndKeepsCrossAccountAction(t *testing.T) {
	h := &OpenAIGatewayHandler{gatewayService: &service.OpenAIGatewayService{}}
	account := &service.Account{ID: 992, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth}
	err := &service.UpstreamFailoverError{StatusCode: http.StatusTooManyRequests, Reason: service.OpenAIOAuthTransient429Reason, RetryableOnSameAccount: true, SameAccountRetryMax: 3, SameAccountRetryDeadline: time.Now().Add(time.Minute)}
	_, allowed := h.prepareOpenAISameAccountRetry(context.Background(), account, err, 0, 0)
	require.False(t, allowed)
	require.True(t, err.ShouldRetryNextAccount())
}

func TestOpenAIOAuth429RetryLateWakeupStopsBeforeNextAttempt(t *testing.T) {
	h := &OpenAIGatewayHandler{gatewayService: &service.OpenAIGatewayService{}}
	account := &service.Account{ID: 993, Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth}
	err := &service.UpstreamFailoverError{StatusCode: http.StatusTooManyRequests, Reason: service.OpenAIOAuthTransient429Reason, RetryableOnSameAccount: true, SameAccountRetryDeadline: time.Now().Add(-time.Second)}
	require.False(t, h.waitOpenAISameAccountRetry(context.Background(), account, err, 0))
	require.False(t, err.ShouldRetryNextAccount())
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	require.False(t, h.waitOpenAISameAccountRetry(ctx, account, err, time.Second))
}

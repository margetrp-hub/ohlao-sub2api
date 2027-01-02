package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type ohlaoCircuitRepoStub struct {
	service.AccountRepository
	calls  int
	lastID int64
}

func (r *ohlaoCircuitRepoStub) SetTempUnschedulable(_ context.Context, id int64, _ time.Time, _ string) error {
	r.calls++
	r.lastID = id
	return nil
}

func TestSameAccountRetryBlockedOnUpstreamInsufficientBalance(t *testing.T) {
	balance403 := &service.UpstreamFailoverError{
		StatusCode:             http.StatusForbidden,
		ResponseBody:           []byte(`{"error":{"message":"Insufficient account balance"}}`),
		RetryableOnSameAccount: true,
	}
	require.False(t, sameAccountRetryAllowed(balance403, 0, 3))

	payment402 := &service.UpstreamFailoverError{
		StatusCode:             http.StatusPaymentRequired,
		RetryableOnSameAccount: true,
	}
	require.False(t, sameAccountRetryAllowed(payment402, 0, 3))

	transient502 := &service.UpstreamFailoverError{
		StatusCode:             http.StatusBadGateway,
		ResponseBody:           []byte(`{"error":{"message":"upstream failed"}}`),
		RetryableOnSameAccount: true,
	}
	require.True(t, sameAccountRetryAllowed(transient502, 0, 3))
}

func TestObserveOpenAIFailoverOnClientGoneStillTripsCircuitBreaker(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &ohlaoCircuitRepoStub{}
	rl := service.NewRateLimitService(repo, nil, &config.Config{}, nil, nil)
	gw := service.NewOpenAIGatewayService(
		repo, nil, nil, nil, nil, nil, nil, &config.Config{}, nil, nil, nil, rl,
		nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
	)
	rl.SetAccountRuntimeBlocker(gw)
	h := &OpenAIGatewayHandler{gatewayService: gw}

	acc := &service.Account{
		ID:          5806,
		Platform:    service.PlatformGrok,
		Type:        service.AccountTypeAPIKey,
		Credentials: map[string]any{"pool_mode": true},
	}
	fail502 := &service.UpstreamFailoverError{
		StatusCode:   http.StatusBadGateway,
		ResponseBody: []byte(`{"error":{"message":"upstream failed"}}`),
	}

	// Simulate client already canceled (499) right after upstream returned 502.
	for i := 0; i < 5; i++ {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(ctx)
		require.True(t, failoverClientGone(c))
		h.observeOpenAIFailoverOnClientGone(c, acc, "grok-4.7", false, fail502)
	}
	require.Equal(t, 1, repo.calls)
	require.Equal(t, int64(5806), repo.lastID)

	// Pure client cancel (not an *UpstreamFailoverError) must never be counted.
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(ctx)
	acc2 := &service.Account{ID: 5808, Platform: service.PlatformGrok, Type: service.AccountTypeAPIKey}
	for i := 0; i < 10; i++ {
		h.observeOpenAIFailoverOnClientGone(c, acc2, "grok-4.7", false, context.Canceled)
	}
	require.Equal(t, 1, repo.calls)
}

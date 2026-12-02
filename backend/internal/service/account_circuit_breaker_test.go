package service

import (
	"context"
	"net/http"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type circuitBreakerAccountRepoStub struct {
	AccountRepository
	mu     sync.Mutex
	calls  int
	lastID int64
	until  time.Time
	reason string
}

func (r *circuitBreakerAccountRepoStub) SetTempUnschedulable(_ context.Context, id int64, until time.Time, reason string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls++
	r.lastID = id
	r.until = until
	r.reason = reason
	return nil
}

type circuitBreakerCacheStub struct {
	TempUnschedCache
	setCalls atomic.Int64
}

func (c *circuitBreakerCacheStub) SetTempUnsched(context.Context, int64, *TempUnschedState) error {
	c.setCalls.Add(1)
	return nil
}

type circuitBreakerRuntimeBlocker struct {
	calls atomic.Int64
}

func (b *circuitBreakerRuntimeBlocker) BlockAccountScheduling(*Account, time.Time, string) {
	b.calls.Add(1)
}
func (*circuitBreakerRuntimeBlocker) ClearAccountSchedulingBlock(int64) {}

func TestClassifyAccountCircuitFailureExclusions(t *testing.T) {
	tests := []struct {
		name     string
		err      error
		eligible bool
	}{
		{name: "502 bad gateway", err: &UpstreamFailoverError{StatusCode: http.StatusBadGateway}, eligible: true},
		{name: "503 service unavailable", err: &UpstreamFailoverError{StatusCode: http.StatusServiceUnavailable}, eligible: true},
		{name: "transport eof status 0", err: &UpstreamFailoverError{StatusCode: 0}, eligible: true},
		{name: "openai images 500", err: &OpenAIImagesUpstreamError{StatusCode: http.StatusInternalServerError, Message: "err"}, eligible: true},
		{name: "429 rate limit ignored", err: &UpstreamFailoverError{StatusCode: http.StatusTooManyRequests}, eligible: false},
		{name: "529 overloaded ignored", err: &UpstreamFailoverError{StatusCode: 529}, eligible: false},
		{name: "401 credential failure ignored", err: &UpstreamFailoverError{StatusCode: http.StatusUnauthorized, Stage: GatewayFailureStageAccountAuth, Scope: GatewayFailureScopeAccount}, eligible: false},
		{name: "403 forbidden ignored", err: &UpstreamFailoverError{StatusCode: http.StatusForbidden}, eligible: false},
		{name: "400 bad request ignored", err: &UpstreamFailoverError{StatusCode: http.StatusBadRequest}, eligible: false},
		{name: "request scoped transient ignored", err: &UpstreamFailoverError{StatusCode: http.StatusInternalServerError, RequestScopedTransient: true}, eligible: false},
		{name: "provider scope ignored", err: &UpstreamFailoverError{StatusCode: http.StatusBadGateway, Scope: GatewayFailureScopeProvider}, eligible: false},
		{name: "context canceled ignored", err: context.Canceled, eligible: false},
		{name: "deadline exceeded ignored", err: context.DeadlineExceeded, eligible: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, _, eligible := classifyAccountCircuitFailure(tt.err)
			require.Equal(t, tt.eligible, eligible)
		})
	}
}

func TestAccountCircuitBreakerThresholdsDeduplicationAndRecovery(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	var nowMu sync.Mutex
	advance := func(d time.Duration) {
		nowMu.Lock()
		now = now.Add(d)
		nowMu.Unlock()
	}

	cfg := AccountCircuitBreakerConfig{
		Enabled:     true,
		Window:      5 * time.Minute,
		Buckets:     10,
		MinRequests: 10,
		ErrorRate:   0.50,
		Cooldown:    60 * time.Second,
	}
	breaker := NewAccountCircuitBreaker(cfg)
	breaker.nowFunc = func() time.Time {
		nowMu.Lock()
		defer nowMu.Unlock()
		return now
	}

	repo := &circuitBreakerAccountRepoStub{}
	cache := &circuitBreakerCacheStub{}
	blocker := &circuitBreakerRuntimeBlocker{}
	svc := NewRateLimitService(repo, nil, &config.Config{}, nil, cache)
	svc.accountCircuitBreaker = breaker
	svc.accountCircuitBreakerOnce.Do(func() {})
	svc.SetAccountRuntimeBlocker(blocker)

	acc := &Account{ID: 88, Platform: PlatformAnthropic, Type: AccountTypeOAuth}
	failErr := &UpstreamFailoverError{StatusCode: http.StatusBadGateway, ResponseBody: []byte(`{"error":"bad gateway"}`)}

	// 1. 样本不足 MinRequests(10)，即便全失败也不熔断
	for i := 0; i < 5; i++ {
		require.False(t, svc.ObserveAccountCircuitFailure(context.Background(), acc, failErr))
	}
	// 补 5 次成功：总样本 10，失败 5 (50.0% <= 0.50) 仍不熔断
	for i := 0; i < 5; i++ {
		svc.ObserveAccountCircuitSuccess(acc)
	}
	require.Equal(t, 0, repo.calls)

	// 2. 第 11 次失败 -> 6/11 ≈ 54.5% > 0.50 -> 触发熔断并写入一次 DB
	require.True(t, svc.ObserveAccountCircuitFailure(context.Background(), acc, failErr))
	require.Equal(t, 1, repo.calls)
	require.Equal(t, int64(88), repo.lastID)
	require.Contains(t, repo.reason, accountCircuitBreakerReason)
	require.Equal(t, int64(1), cache.setCalls.Load())
	require.Equal(t, int64(1), blocker.calls.Load())
	require.NotNil(t, acc.TempUnschedulableUntil)

	// 3. 同一冷却周期内并发继续失败 50 次，只允许写一次 DB
	var wg sync.WaitGroup
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			svc.ObserveAccountCircuitFailure(context.Background(), acc, failErr)
		}()
	}
	wg.Wait()
	require.Equal(t, 1, repo.calls)

	// 4. 冷却期过后若旧失败已滑出 5 分钟窗口、新成功占主导，则不会再次熔断（自愈）
	advance(6 * time.Minute)
	for i := 0; i < 10; i++ {
		svc.ObserveAccountCircuitSuccess(acc)
	}
	require.False(t, svc.ObserveAccountCircuitFailure(context.Background(), acc, failErr))
	require.Equal(t, 1, repo.calls)

	// 5. 若有更长冷却时间在身，熔断写入不能缩短内存状态
	longUntil := now.Add(30 * time.Minute)
	accLong := &Account{ID: 89, Platform: PlatformOpenAI, TempUnschedulableUntil: &longUntil, TempUnschedulableReason: "manual"}
	for i := 0; i < 10; i++ {
		svc.ObserveAccountCircuitFailure(context.Background(), accLong, failErr)
	}
	require.True(t, accLong.TempUnschedulableUntil.Equal(longUntil))
}

package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestTwoFactorAccountRateLimiterLimitResetAndIsolation(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	limiter := NewTwoFactorAccountRateLimiter(rdb)
	ctx := context.Background()

	// 同账号连续 5 次校验放行，第 6 次触发限速
	for i := 0; i < TwoFactorAccountMaxAttempts; i++ {
		allowed, retryAfter, err := limiter.Check(ctx, "login", 101)
		require.NoError(t, err)
		require.True(t, allowed, "attempt=%d", i+1)
		require.Zero(t, retryAfter)
	}

	allowed, retryAfter, err := limiter.Check(ctx, "login", 101)
	require.NoError(t, err)
	require.False(t, allowed)
	require.Greater(t, retryAfter, time.Duration(0))

	// 不同 userID 与不同 scope 独立计数，互不串桶
	allowedOtherUser, _, err := limiter.Check(ctx, "login", 202)
	require.NoError(t, err)
	require.True(t, allowedOtherUser)

	allowedOtherScope, _, err := limiter.Check(ctx, "step_up", 101)
	require.NoError(t, err)
	require.True(t, allowedOtherScope)

	// Reset 后 101 号用户可重新通过
	limiter.Reset(ctx, "login", 101)
	allowedAfterReset, _, err := limiter.Check(ctx, "login", 101)
	require.NoError(t, err)
	require.True(t, allowedAfterReset)
}

func TestTwoFactorAccountRateLimiterFailCloseOnRedisError(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	limiter := NewTwoFactorAccountRateLimiter(rdb)

	mr.Close()

	allowed, _, err := limiter.Check(context.Background(), "login", 101)
	require.Error(t, err)
	require.False(t, allowed)

	gin.SetMode(gin.TestMode)
	w503 := httptest.NewRecorder()
	c503, _ := gin.CreateTestContext(w503)
	WriteTwoFactorRateLimitResponse(c503, 0, err)
	require.Equal(t, http.StatusServiceUnavailable, w503.Code)

	w429 := httptest.NewRecorder()
	c429, _ := gin.CreateTestContext(w429)
	WriteTwoFactorRateLimitResponse(c429, 25*time.Second, nil)
	require.Equal(t, http.StatusTooManyRequests, w429.Code)
	retrySec, parseErr := strconv.Atoi(w429.Header().Get("Retry-After"))
	require.NoError(t, parseErr)
	require.GreaterOrEqual(t, retrySec, 25)
}

func TestTwoFactorAccountRateLimiterNilSafeAndConcurrent(t *testing.T) {
	var nilLimiter *TwoFactorAccountRateLimiter
	allowed, retryAfter, err := nilLimiter.Check(context.Background(), "login", 1)
	require.NoError(t, err)
	require.True(t, allowed)
	require.Zero(t, retryAfter)
	nilLimiter.Reset(context.Background(), "login", 1)

	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	limiter := NewTwoFactorAccountRateLimiter(rdb)

	var wg sync.WaitGroup
	var allowedCount atomic.Int64
	var blockedCount atomic.Int64
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok, _, checkErr := limiter.Check(context.Background(), "step_up", 777)
			if checkErr == nil {
				if ok {
					allowedCount.Add(1)
				} else {
					blockedCount.Add(1)
				}
			}
		}()
	}
	wg.Wait()

	require.Equal(t, int64(TwoFactorAccountMaxAttempts), allowedCount.Load())
	require.Equal(t, int64(20-TwoFactorAccountMaxAttempts), blockedCount.Load())
}

package middleware

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	intmw "github.com/Wei-Shaw/sub2api/internal/middleware"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	// TwoFactorAccountMaxAttempts 是单账号在固定时间窗口内允许的 2FA 校验尝试次数。
	TwoFactorAccountMaxAttempts = 5
	// TwoFactorAccountWindow 是账号维度 2FA 校验限速的时间窗口。
	TwoFactorAccountWindow = 60 * time.Second
)

type twoFactorAccountAllower interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (intmw.AllowResult, error)
	Delete(ctx context.Context, key string) error
}

// TwoFactorAccountRateLimiter 提供按 userID 维度的 2FA 防爆破限速，
// 避免攻击者通过轮换出口 IP 绕过网关或 auth 路由上的按 IP 限流。
// Redis 不可用时严格 fail-close 返回错误。
type TwoFactorAccountRateLimiter struct {
	limiter twoFactorAccountAllower
}

// NewTwoFactorAccountRateLimiter 创建基于 Redis 的账号级 2FA 限速器。
// 当 redisClient 为 nil 时返回可用实例，其 Check 自动放行，保持无 Redis 单测兼容。
func NewTwoFactorAccountRateLimiter(redisClient *redis.Client) *TwoFactorAccountRateLimiter {
	if redisClient == nil {
		return &TwoFactorAccountRateLimiter{}
	}
	return &TwoFactorAccountRateLimiter{
		limiter: intmw.NewRateLimiter(redisClient),
	}
}

func twoFactorAccountKey(scope string, userID int64) string {
	return fmt.Sprintf("2fa:account:%s:%d", scope, userID)
}

// Check 检查指定用户与场景在当前时间窗口内是否允许继续校验 2FA。
func (l *TwoFactorAccountRateLimiter) Check(ctx context.Context, scope string, userID int64) (bool, time.Duration, error) {
	if l == nil || l.limiter == nil || userID <= 0 {
		return true, 0, nil
	}
	res, err := l.limiter.Allow(ctx, twoFactorAccountKey(scope, userID), TwoFactorAccountMaxAttempts, TwoFactorAccountWindow)
	if err != nil {
		return false, 0, err
	}
	if !res.Allowed {
		retryAfter := res.RetryAfter
		if retryAfter <= 0 {
			retryAfter = TwoFactorAccountWindow
		}
		return false, retryAfter, nil
	}
	return true, 0, nil
}

// Reset 在 2FA 校验通过后清理失败计数，避免正常用户下次敏感操作受影响。
func (l *TwoFactorAccountRateLimiter) Reset(ctx context.Context, scope string, userID int64) {
	if l == nil || l.limiter == nil || userID <= 0 {
		return
	}
	_ = l.limiter.Delete(ctx, twoFactorAccountKey(scope, userID))
}

// WriteTwoFactorRateLimitResponse 向客户端写入 fail-close 503 或超限 429 响应。
func WriteTwoFactorRateLimitResponse(c *gin.Context, retryAfter time.Duration, redisErr error) {
	if c == nil {
		return
	}
	if redisErr != nil {
		response.ErrorWithDetails(
			c,
			http.StatusServiceUnavailable,
			"Two-factor verification rate limiter unavailable, please try again later",
			"RATE_LIMITER_UNAVAILABLE",
			nil,
		)
		return
	}

	seconds := int64(retryAfter / time.Second)
	if retryAfter%time.Second > 0 {
		seconds++
	}
	if seconds < 1 {
		seconds = 1
	}
	c.Header("Retry-After", strconv.FormatInt(seconds, 10))
	response.ErrorWithDetails(
		c,
		http.StatusTooManyRequests,
		"Too many two-factor verification attempts, please try again later",
		"TWO_FACTOR_RATE_LIMITED",
		map[string]string{
			"retry_after_seconds": strconv.FormatInt(seconds, 10),
		},
	)
}

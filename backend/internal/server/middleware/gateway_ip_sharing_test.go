package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestIPKeySharingDetectorDeduplicatesByUserAndRedactsEvidence(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	detector := NewIPKeySharingDetector(rdb, IPKeySharingConfig{
		Enabled:                true,
		Window:                 5 * time.Minute,
		DistinctUsersThreshold: 3,
		AlertCooldown:          30 * time.Minute,
	})
	detector.nowFunc = func() time.Time { return now }

	ctx := context.Background()
	publicIP := "198.51.100.42"

	// 1. 同一个用户（userID=10）换 5 把不同 Key 调用，去重后只算 1 个用户，绝不触发
	for i, key := range []string{"sk-user10-aaaa1111", "sk-user10-bbbb2222", "sk-user10-cccc3333", "sk-user10-dddd4444", "sk-user10-eeee5555"} {
		hit := detector.Observe(ctx, publicIP, 10, key)
		require.False(t, hit.Triggered, "same user key #%d must not trigger", i)
		require.Equal(t, int64(1), hit.DistinctUsers)
	}

	// 2. 第 2 个用户调用：去重用户数为 2 < 3，仍不触发
	hit2 := detector.Observe(ctx, publicIP, 20, "sk-user20-secretvalue")
	require.False(t, hit2.Triggered)
	require.Equal(t, int64(2), hit2.DistinctUsers)

	// 3. 第 3 个用户调用：达到阈值 3 -> 触发并记录脱敏证据（不含明文 Key）
	hit3 := detector.Observe(ctx, publicIP, 30, "sk-user30-supersecret9999")
	require.True(t, hit3.Triggered)
	require.True(t, hit3.AlertedNow)
	require.Equal(t, int64(3), hit3.DistinctUsers)
	require.Equal(t, "sk-user3...", hit3.Evidence["30"])
	require.NotContains(t, hit3.Evidence["30"], "supersecret9999")

	// 4. 冷却期内同 IP 第 4 个用户调用：仍标记 Triggered 但 AlertedNow=false（去重不刷屏）
	hit4 := detector.Observe(ctx, publicIP, 40, "sk-user40-zzzz")
	require.True(t, hit4.Triggered)
	require.False(t, hit4.AlertedNow)
	require.Equal(t, int64(4), hit4.DistinctUsers)
}

func TestIPKeySharingDetectorExemptsInternalAndCloudflareIPs(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	detector := NewIPKeySharingDetector(rdb, DefaultIPKeySharingConfig())
	ctx := context.Background()

	for _, exemptIP := range []string{"127.0.0.1", "10.1.2.3", "100.74.105.2", "104.16.1.1", "172.64.5.6", "2606:4700:4700::1111"} {
		for uid := int64(1); uid <= 5; uid++ {
			hit := detector.Observe(ctx, exemptIP, uid, "sk-exempt-1234567890")
			require.False(t, hit.Triggered, "exempt ip=%s must not trigger", exemptIP)
			require.Zero(t, hit.DistinctUsers)
		}
	}
	require.Empty(t, mr.Keys())
}

func TestGatewayIPSharingMiddlewareFailOpenAndObserveOnly(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	mr.Close() // 故意断开 Redis 验证 fail-open

	gin.SetMode(gin.TestMode)
	r := gin.New()
	detector := NewIPKeySharingDetector(rdb, DefaultIPKeySharingConfig())
	r.POST("/v1/messages",
		func(c *gin.Context) {
			c.Set(string(ContextKeyAPIKey), &service.APIKey{
				ID:     1,
				UserID: 99,
				Key:    "sk-test-abcdef123456",
			})
			c.Next()
		},
		GatewayIPSharing(detector),
		func(c *gin.Context) { c.String(http.StatusOK, "forwarded") },
	)

	req := httptest.NewRequest(http.MethodPost, "/v1/messages", nil)
	req.RemoteAddr = "198.51.100.88:5555"
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "forwarded", w.Body.String())
}

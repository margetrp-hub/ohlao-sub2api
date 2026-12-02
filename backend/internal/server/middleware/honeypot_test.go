package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func newHoneypotTestRouter(redisClient *redis.Client) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(Honeypot(redisClient))
	r.GET("/health", func(c *gin.Context) { c.String(http.StatusOK, "ok") })
	r.GET("/healthz", func(c *gin.Context) { c.String(http.StatusOK, "ok") })
	r.GET("/api/v1/settings/public", func(c *gin.Context) { c.String(http.StatusOK, "public") })
	r.POST("/api/v1/auth/login", func(c *gin.Context) { c.String(http.StatusOK, "login") })
	r.POST("/v1/messages", func(c *gin.Context) { c.String(http.StatusOK, "messages") })
	return r
}

func performHoneypotReq(r *gin.Engine, method, path, remoteAddr string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	req.RemoteAddr = remoteAddr
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestHoneypotBansPublicScannerAfterTrapHit(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	r := newHoneypotTestRouter(rdb)
	publicIP := "203.0.113.55:44321"

	for _, trap := range []string{"/.env", "/.git/config", "/wp-login.php", "/ACTUATOR/env"} {
		w := performHoneypotReq(r, http.MethodGet, trap, publicIP)
		require.Equal(t, http.StatusNotFound, w.Code, "trap=%s", trap)
	}

	require.True(t, mr.Exists(honeypotBanKeyPrefix+"203.0.113.55"))

	// 已被拉黑的公网 IP 后续访问正常业务接口应返回 403
	wBlocked := performHoneypotReq(r, http.MethodGet, "/api/v1/settings/public", publicIP)
	require.Equal(t, http.StatusForbidden, wBlocked.Code)

	// 健康检查仍须放行
	wHealth := performHoneypotReq(r, http.MethodGet, "/health", publicIP)
	require.Equal(t, http.StatusOK, wHealth.Code)

	// 其他未触发陷阱的正常公网 IP 不受影响
	otherIP := "203.0.113.99:12345"
	require.Equal(t, http.StatusOK, performHoneypotReq(r, http.MethodGet, "/api/v1/settings/public", otherIP).Code)
	require.Equal(t, http.StatusOK, performHoneypotReq(r, http.MethodPost, "/api/v1/auth/login", otherIP).Code)
	require.Equal(t, http.StatusOK, performHoneypotReq(r, http.MethodPost, "/v1/messages", otherIP).Code)
}

func TestHoneypotNeverBansLoopbackPrivateOrTailscale(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	r := newHoneypotTestRouter(rdb)
	for _, internalIP := range []string{"127.0.0.1:10001", "10.0.0.8:10002", "192.168.1.5:10003", "100.74.105.2:10004"} {
		wTrap := performHoneypotReq(r, http.MethodGet, "/.env", internalIP)
		require.Equal(t, http.StatusNotFound, wTrap.Code, "ip=%s", internalIP)

		wNext := performHoneypotReq(r, http.MethodGet, "/api/v1/settings/public", internalIP)
		require.Equal(t, http.StatusOK, wNext.Code, "ip=%s should not be banned", internalIP)
	}
	require.Empty(t, mr.Keys())
}

func TestHoneypotDegradesGracefullyWhenRedisNilOrDown(t *testing.T) {
	// 1. redisClient == nil
	rNil := newHoneypotTestRouter(nil)
	require.Equal(t, http.StatusNotFound, performHoneypotReq(rNil, http.MethodGet, "/.git/HEAD", "203.0.113.77:9000").Code)
	require.Equal(t, http.StatusOK, performHoneypotReq(rNil, http.MethodGet, "/api/v1/settings/public", "203.0.113.77:9000").Code)

	// 2. Redis 宕机时正常请求 fail-open
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	mr.Close()

	rDown := newHoneypotTestRouter(rdb)
	require.Equal(t, http.StatusNotFound, performHoneypotReq(rDown, http.MethodGet, "/wp-admin/install.php", "203.0.113.77:9000").Code)
	require.Equal(t, http.StatusOK, performHoneypotReq(rDown, http.MethodGet, "/api/v1/settings/public", "203.0.113.77:9000").Code)
}

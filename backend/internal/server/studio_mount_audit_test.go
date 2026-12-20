//go:build unit

package server

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGinInProcessTransport_PreservesOuterSessionBindingAndRealClientIP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	require.NoError(t, r.SetTrustedProxies(nil))

	cfg := &config.Config{}
	r.Use(middleware2.SessionBindingContext(cfg))

	var (
		innerBinding  *service.SessionBinding
		innerClientIP string
		innerUA       string
	)
	r.GET("/api/v1/auth/me", func(c *gin.Context) {
		innerBinding = service.SessionBindingFromContext(c.Request.Context())
		innerClientIP = ip.GetSecurityClientIP(c, false)
		innerUA = c.Request.UserAgent()
		c.Status(http.StatusOK)
	})

	transport := &ginInProcessTransport{engine: r}
	r.GET("/studio-api/ping", func(c *gin.Context) {
		subReq, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, "http://sub2api.internal/api/v1/auth/me", nil)
		require.NoError(t, err)
		subReq.Header.Set("User-Agent", "Go-http-client/1.1")
		resp, err := transport.RoundTrip(subReq)
		require.NoError(t, err)
		_ = resp.Body.Close()
		c.Status(resp.StatusCode)
	})

	req := httptest.NewRequest(http.MethodGet, "/studio-api/ping", nil)
	req.RemoteAddr = "203.0.113.42:55123"
	req.Header.Set("User-Agent", "RealBrowser/1.0")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.NotNil(t, innerBinding)
	require.Equal(t, "203.0.113.42", innerBinding.IP)
	require.Equal(t, "RealBrowser/1.0", innerBinding.UserAgent)
	require.Equal(t, "203.0.113.42", innerClientIP)
	require.Equal(t, "RealBrowser/1.0", innerUA)
}

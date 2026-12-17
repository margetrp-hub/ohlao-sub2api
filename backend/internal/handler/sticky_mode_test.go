package handler

import (
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestApplyGatewayStickyModeHeaderAndHash(t *testing.T) {
	gin.SetMode(gin.TestMode)

	// session (default) keeps hash untouched and omits extra header
	w1 := httptest.NewRecorder()
	c1, _ := gin.CreateTestContext(w1)
	got1 := applyGatewayStickyMode(c1, &service.APIKey{StickyMode: service.StickyModeSession}, "hash-xyz")
	require.Equal(t, "hash-xyz", got1)
	require.Empty(t, w1.Header().Get("X-OHLAO-Sticky-Mode"))

	// turn rotates hash with 60s bucket and sets header
	w2 := httptest.NewRecorder()
	c2, _ := gin.CreateTestContext(w2)
	got2 := applyGatewayStickyMode(c2, &service.APIKey{StickyMode: service.StickyModeTurn}, "hash-xyz")
	require.Contains(t, got2, "hash-xyz:t:")
	require.Equal(t, service.StickyModeTurn, w2.Header().Get("X-OHLAO-Sticky-Mode"))

	// off disables sticky hash completely and sets header
	w3 := httptest.NewRecorder()
	c3, _ := gin.CreateTestContext(w3)
	got3 := applyGatewayStickyMode(c3, &service.APIKey{StickyMode: service.StickyModeOff}, "hash-xyz")
	require.Empty(t, got3)
	require.Equal(t, service.StickyModeOff, w3.Header().Get("X-OHLAO-Sticky-Mode"))
}

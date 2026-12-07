package routes

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/shutdown"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestHealthEndpointReflectsDrainingAndInFlight(t *testing.T) {
	gin.SetMode(gin.TestMode)
	shutdown.ResetForTest()
	t.Cleanup(shutdown.ResetForTest)

	r := gin.New()
	RegisterCommonRoutes(r)

	// 1. Normal state: 200 ok
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	require.Equal(t, http.StatusOK, rec.Code)

	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "ok", body["status"])
	require.Equal(t, float64(0), body["in_flight"])

	// 2. Draining state: 503 draining
	shutdown.BeginDraining()
	rec2 := httptest.NewRecorder()
	r.ServeHTTP(rec2, httptest.NewRequest(http.MethodGet, "/health", nil))
	require.Equal(t, http.StatusServiceUnavailable, rec2.Code)

	var body2 map[string]any
	require.NoError(t, json.Unmarshal(rec2.Body.Bytes(), &body2))
	require.Equal(t, "draining", body2["status"])
}

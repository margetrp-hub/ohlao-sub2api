package handler

import (
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPointsBridgeCredentialAndStrictInput(t *testing.T) {
	gin.SetMode(gin.TestMode)
	secret := strings.Repeat("fixture-", 5)
	for _, tc := range []struct {
		name, expected, token, origin, body string
		status                              int
	}{
		{"unconfigured", "", secret, "", "{}", 401},
		{"missing", secret, "", "", "{}", 401},
		{"wrong", secret, strings.Repeat("x", len(secret)), "", "{}", 401},
		{"browser", secret, secret, "https://example.test", "{}", 401},
		{"unknown field", secret, secret, "", `{"action":"read","administrator":true}`, 400},
		{"trailing json", secret, secret, "", `{} {}`, 400},
		{"oversized", secret, secret, "", `{"code":"` + strings.Repeat("x", 9000) + `"}`, 400},
		{"bind cannot choose user", secret, secret, "", `{"action":"bind","user_id":7}`, 400},
		{"mixed user and identity", secret, secret, "", `{"action":"read","user_id":7,"identity":{"transport":"qq_official","instance":"test","subject":"someone"}}`, 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("OHLAO_POINTS_BRIDGE_TOKEN", tc.expected)
			h := &UsageHandler{}
			r := gin.New()
			r.POST("/points", PointsBridgeAuth(), h.PointsBridge)
			req := httptest.NewRequest("POST", "/points", strings.NewReader(tc.body))
			req.Header.Set("X-OHLAO-Points-Token", tc.token)
			req.Header.Set("Origin", tc.origin)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			require.Equal(t, tc.status, w.Code, w.Body.String())
			require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
		})
	}
}

func TestPointsUserEndpointsRequireOwnSession(t *testing.T) {
	h := &UsageHandler{}
	for _, f := range []gin.HandlerFunc{h.PointsAccount, h.PointsRedeemCatalog, h.PointsRedeem, h.PointsBindings, h.Membership} {
		r := gin.New()
		r.GET("/t", f)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/t?user_id=7", nil))
		require.Equal(t, 401, w.Code)
	}
}

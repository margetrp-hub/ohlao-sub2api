package middleware

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestExceedsJSONNestingDepth(t *testing.T) {
	t.Run("allows normal payloads and ignores brackets inside strings", func(t *testing.T) {
		bracesInString := `{"model":"gpt-5","messages":[{"role":"user","content":"` + strings.Repeat("[[[[{{{{", 40) + `\"` + strings.Repeat("[", 200) + `"}]}`
		require.False(t, ExceedsJSONNestingDepth([]byte(bracesInString), DefaultMaxGatewayJSONDepth))
	})

	t.Run("ignores non-json payloads", func(t *testing.T) {
		multipart := "--boundary\r\nContent-Disposition: form-data\r\n\r\n" + strings.Repeat("[", 300)
		require.False(t, ExceedsJSONNestingDepth([]byte(multipart), DefaultMaxGatewayJSONDepth))
	})

	t.Run("blocks deeply nested arrays and objects beyond max depth", func(t *testing.T) {
		atLimit := strings.Repeat("[", DefaultMaxGatewayJSONDepth) + strings.Repeat("]", DefaultMaxGatewayJSONDepth)
		require.False(t, ExceedsJSONNestingDepth([]byte(atLimit), DefaultMaxGatewayJSONDepth))

		overArrays := strings.Repeat("[", DefaultMaxGatewayJSONDepth+1) + strings.Repeat("]", DefaultMaxGatewayJSONDepth+1)
		require.True(t, ExceedsJSONNestingDepth([]byte(overArrays), DefaultMaxGatewayJSONDepth))

		overObjects := strings.Repeat(`{"a":`, DefaultMaxGatewayJSONDepth+1) + "1" + strings.Repeat("}", DefaultMaxGatewayJSONDepth+1)
		require.True(t, ExceedsJSONNestingDepth([]byte(overObjects), DefaultMaxGatewayJSONDepth))
	})
}

func TestRejectConflictingRequestFieldsBlocksExcessiveJSONDepth(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	reached := false
	r.POST("/v1/messages", RejectConflictingRequestFields(), func(c *gin.Context) {
		reached = true
		c.Status(http.StatusOK)
	})

	payload := []byte(strings.Repeat(`{"a":`, DefaultMaxGatewayJSONDepth+5) + "1" + strings.Repeat("}", DefaultMaxGatewayJSONDepth+5))
	req := httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	require.False(t, reached)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "maximum nesting depth")
}

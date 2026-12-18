package handler

import (
	"context"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenAIStandbyReplayBoundary(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	a := &groupFallbackAttempt{}
	ctx := service.WithGroupFallbackSafety(context.WithValue(c.Request.Context(), groupFallbackAttemptKey{}, a))
	c.Request = c.Request.WithContext(ctx)
	raw := []byte(`{"input":[{"role":"user","content":"hello"}]}`)
	require.True(t, openAIStandbyReplaySafe(c, raw))
	for _, body := range []string{`{"previous_response_id":"resp_1"}`, `{"conversation":{"id":"conv_2"}}`, `{"input":[{"type":"item_reference","id":"msg"}]}`, `{"input":[{"content":[{"file_id":"file_1"}]}]}`} {
		require.False(t, openAIStandbyReplaySafe(c, []byte(body)))
	}
	a.usage.Store(true)
	require.False(t, openAIStandbyReplaySafe(c, raw))
	a.usage.Store(false)
	a.unsafe = true
	require.False(t, openAIStandbyReplaySafe(c, raw))
	a.unsafe = false
	service.MarkGroupFallbackAcceptanceUnknown(ctx)
	require.False(t, openAIStandbyReplaySafe(c, raw))
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	_, _ = c.Writer.WriteString("data: started\n\n")
	require.False(t, openAIStandbyReplaySafe(c, raw))
}

package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenAIResponsesToolRouting_FallbackErrorIsSingleJSON(t *testing.T) {
	for _, stream := range []bool{false, true} {
		t.Run(fmt.Sprintf("stream=%t", stream), func(t *testing.T) {
			body := []byte(fmt.Sprintf(`{"model":"gpt-6.1-sol","input":"call exec","stream":%t,"tools":[{"type":"function","name":"exec","parameters":{"type":"object"}}]}`, stream))
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", bytes.NewReader(body))
			before := c.Writer.Size()
			svc := &service.OpenAIGatewayService{}
			account := &service.Account{ID: 6063, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
				Extra: map[string]any{"openai_responses_supported": false}}
			result, err := svc.Forward(context.Background(), c, account, body)
			require.ErrorContains(t, err, "requires Responses for tool calls")
			require.Nil(t, result)
			require.True(t, openAIForwardErrorAlreadyCommunicated(c, before, err))
			require.False(t, (&OpenAIGatewayHandler{}).ensureForwardErrorResponse(c, false))
			require.Equal(t, http.StatusBadRequest, recorder.Code)
			require.True(t, json.Valid(recorder.Body.Bytes()), recorder.Body.String())
			require.NotContains(t, recorder.Body.String(), "event:")
		})
	}
}

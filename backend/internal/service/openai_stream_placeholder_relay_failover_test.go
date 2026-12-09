package service

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenAIStreamPlaceholderFramesDoNotCommitClientOutputOrTTFT(t *testing.T) {
	placeholderFrames := []struct {
		eventType string
		data      string
	}{
		{
			eventType: "response.output_item.added",
			data:      `{"item":{"content":[],"id":"item_1","role":"assistant","status":"in_progress","type":"message"},"output_index":0,"sequence_number":2,"type":"response.output_item.added","sub2api_placeholder":true}`,
		},
		{
			eventType: "response.content_part.added",
			data:      `{"content_index":0,"item_id":"item_1","output_index":0,"part":{"annotations":[],"logprobs":[],"text":"","type":"output_text"},"sequence_number":3,"type":"response.content_part.added","sub2api_placeholder":true}`,
		},
		{
			eventType: "response.output_text.delta",
			data:      `{"content_index":0,"delta":" ","item_id":"item_1","output_index":0,"sequence_number":4,"type":"response.output_text.delta","sub2api_placeholder":true}`,
		},
		{
			eventType: "response.output_text.done",
			data:      `{"content_index":0,"item_id":"item_1","output_index":0,"sequence_number":5,"text":" ","type":"response.output_text.done","sub2api_placeholder":true}`,
		},
		{
			eventType: "response.content_part.done",
			data:      `{"content_index":0,"item_id":"item_1","output_index":0,"part":{"annotations":[],"logprobs":[],"text":" ","type":"output_text"},"sequence_number":6,"type":"response.content_part.done","sub2api_placeholder":true}`,
		},
		{
			eventType: "response.output_item.done",
			data:      `{"item":{"content":[{"annotations":[],"logprobs":[],"text":" ","type":"output_text"}],"id":"item_1","role":"assistant","status":"completed","type":"message"},"output_index":0,"sequence_number":7,"type":"response.output_item.done","sub2api_placeholder":true}`,
		},
	}

	for _, frame := range placeholderFrames {
		require.True(t, isOpenAIStreamPlaceholderFrame(frame.data), frame.eventType)
		require.False(t, openAIStreamDataStartsClientOutput(frame.data, frame.eventType), frame.eventType)
		require.False(t, openAIStreamDataStartsVisibleOutput(frame.data, frame.eventType), frame.eventType)
		require.False(t, openAIStreamDataStartsSemanticTTFT(frame.data, frame.eventType), frame.eventType)
	}

	// 真实空格或真实文本（不带 sub2api_placeholder）必须照常触发输出与 TTFT。
	realDelta := `{"content_index":0,"delta":" ","item_id":"msg_1","output_index":2,"sequence_number":14,"type":"response.output_text.delta"}`
	require.False(t, isOpenAIStreamPlaceholderFrame(realDelta))
	require.True(t, openAIStreamDataStartsClientOutput(realDelta, "response.output_text.delta"))
	require.True(t, openAIStreamDataStartsVisibleOutput(realDelta, "response.output_text.delta"))
	require.True(t, openAIStreamDataStartsSemanticTTFT(realDelta, "response.output_text.delta"))
}

func TestOpenAIStreamRelayForbiddenFailoverAndPoolModeSameAccountRetry(t *testing.T) {
	relayForbiddenPayload := []byte(`{"response":{"created_at":1796791882,"error":{"code":"upstream_error","message":"Upstream access forbidden, please contact administrator"},"id":"resp_ft_c3bc347ef2554ec08442b721400c9ced","model":"gpt-6-sol","object":"response","status":"failed"},"sequence_number":8,"type":"response.failed"}`)
	relayForbiddenMsg := "Upstream access forbidden, please contact administrator"

	require.True(t, isOpenAIUpstreamRelayForbiddenError(relayForbiddenPayload, relayForbiddenMsg))
	require.True(t, openAIStreamFailedEventShouldFailover(relayForbiddenPayload, relayForbiddenMsg))
	require.True(t, openAIStreamErrorEventShouldFailover(relayForbiddenPayload, relayForbiddenMsg))

	// 必须区别于本地凭证失效：不误封整号。
	require.False(t, openAIStream403AccountFailure(relayForbiddenPayload, relayForbiddenMsg))

	poolAcc := &Account{
		ID:       6112,
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"pool_mode":                    true,
			"pool_mode_retry_count":        1,
			"pool_mode_retry_status_codes": []any{429},
		},
	}
	nonPoolAcc := &Account{
		ID:       6113,
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
	}
	// 池模式账号优先原地重试保缓存；非池模式账号直接切号不原地重试。
	require.True(t, openAIStreamFailedEventRetryableOnSameAccount(poolAcc, relayForbiddenPayload, relayForbiddenMsg))
	require.False(t, openAIStreamFailedEventRetryableOnSameAccount(nonPoolAcc, relayForbiddenPayload, relayForbiddenMsg))

	// 非 upstream_error 的普通 403 / 策略拒绝（即使文案碰巧含 forbidden）不得被误判。
	policyForbiddenPayload := []byte(`{"response":{"error":{"code":"permission_denied","message":"Upstream access forbidden by policy"}},"type":"response.failed"}`)
	require.False(t, isOpenAIUpstreamRelayForbiddenError(policyForbiddenPayload, "Upstream access forbidden by policy"))
	require.False(t, openAIStreamFailedEventShouldFailover(policyForbiddenPayload, "Upstream access forbidden by policy"))
}

func TestOpenAIPassthroughStreamPlaceholderThenRelayForbiddenTriggersSameAccountRetryWithoutWritingToClient(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

	sseBody := strings.Join([]string{
		"event: response.created",
		`data: {"response":{"created_at":1796793554,"id":"resp_ft_abc","model":"gpt-6-sol","object":"response","output":[],"status":"in_progress"},"type":"response.created","sequence_number":0}`,
		"",
		"event: response.in_progress",
		`data: {"response":{"created_at":1796793554,"id":"resp_ft_abc","model":"gpt-6-sol","object":"response","output":[],"status":"in_progress"},"type":"response.in_progress","sequence_number":1}`,
		"",
		"event: response.output_item.added",
		`data: {"item":{"content":[],"id":"item_1","role":"assistant","status":"in_progress","type":"message"},"output_index":0,"sequence_number":2,"type":"response.output_item.added","sub2api_placeholder":true}`,
		"",
		"event: response.content_part.added",
		`data: {"content_index":0,"item_id":"item_1","output_index":0,"part":{"annotations":[],"logprobs":[],"text":"","type":"output_text"},"sequence_number":3,"type":"response.content_part.added","sub2api_placeholder":true}`,
		"",
		"event: response.output_text.delta",
		`data: {"content_index":0,"delta":" ","item_id":"item_1","output_index":0,"sequence_number":4,"type":"response.output_text.delta","sub2api_placeholder":true}`,
		"",
		"event: response.output_text.done",
		`data: {"content_index":0,"item_id":"item_1","output_index":0,"sequence_number":5,"text":" ","type":"response.output_text.done","sub2api_placeholder":true}`,
		"",
		"event: response.content_part.done",
		`data: {"content_index":0,"item_id":"item_1","output_index":0,"part":{"annotations":[],"logprobs":[],"text":" ","type":"output_text"},"sequence_number":6,"type":"response.content_part.done","sub2api_placeholder":true}`,
		"",
		"event: response.output_item.done",
		`data: {"item":{"content":[{"annotations":[],"logprobs":[],"text":" ","type":"output_text"}],"id":"item_1","role":"assistant","status":"completed","type":"message"},"output_index":0,"sequence_number":7,"type":"response.output_item.done","sub2api_placeholder":true}`,
		"",
		"event: response.failed",
		`data: {"response":{"created_at":1796793560,"error":{"code":"upstream_error","message":"Upstream access forbidden, please contact administrator"},"id":"resp_ft_abc","model":"gpt-6-sol","object":"response","status":"failed"},"sequence_number":8,"type":"response.failed"}`,
		"",
		"",
	}, "\n")

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sseBody)),
	}
	account := &Account{
		ID:       6112,
		Name:     "HJM-BJZ-01",
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"pool_mode":                    true,
			"pool_mode_retry_count":        1,
			"pool_mode_retry_status_codes": []any{429},
		},
	}

	svc := &OpenAIGatewayService{}
	res, err := svc.handleStreamingResponsePassthrough(context.Background(), resp, c, account, time.Now(), "gpt-6-sol", "gpt-6-sol")
	require.Error(t, err)
	require.NotNil(t, res)
	require.Nil(t, res.firstTokenMs, "placeholder frames must not set TTFT before real output")

	// 一字节假占位符都没有写给客户端，可安全原地重试或切号。
	require.Empty(t, rec.Body.String())

	var failoverErr *UpstreamFailoverError
	require.True(t, errors.As(err, &failoverErr), "expected UpstreamFailoverError, got %T: %v", err, err)
	require.Equal(t, http.StatusForbidden, failoverErr.StatusCode)
	require.True(t, failoverErr.RetryableOnSameAccount, "pool_mode account must retry on same account first to preserve cache")
	require.True(t, failoverErr.ShouldRetryNextAccount(), "must still allow failover to next account if same-account retry fails")
}

func TestOpenAIPassthroughStreamPlaceholderThenRealOutputFlushesContiguously(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

	sseBody := strings.Join([]string{
		"event: response.created",
		`data: {"response":{"created_at":1796793554,"id":"resp_ft_ok","model":"gpt-6-sol","object":"response","output":[],"status":"in_progress"},"type":"response.created","sequence_number":0}`,
		"",
		"event: response.output_text.delta",
		`data: {"content_index":0,"delta":" ","item_id":"item_1","output_index":0,"sequence_number":1,"type":"response.output_text.delta","sub2api_placeholder":true}`,
		"",
		"event: response.queued",
		`data: {"response":{"created_at":1796793554,"id":"resp_ft_ok","model":"gpt-6-sol","object":"response","status":"queued"},"sequence_number":2,"type":"response.queued"}`,
		"",
		"event: response.output_text.delta",
		`data: {"content_index":0,"delta":"Hi","item_id":"msg_1","output_index":1,"sequence_number":3,"type":"response.output_text.delta"}`,
		"",
		"event: response.completed",
		`data: {"response":{"id":"resp_ft_ok","model":"gpt-6-sol","status":"completed","usage":{"input_tokens":10,"output_tokens":2}},"sequence_number":4,"type":"response.completed"}`,
		"",
		"",
	}, "\n")

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sseBody)),
	}
	account := &Account{ID: 6112, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}

	svc := &OpenAIGatewayService{}
	res, err := svc.handleStreamingResponsePassthrough(context.Background(), resp, c, account, time.Now(), "gpt-6-sol", "gpt-6-sol")
	require.NoError(t, err)
	require.NotNil(t, res)
	require.NotNil(t, res.firstTokenMs)
	require.Equal(t, 10, res.usage.InputTokens)
	require.Equal(t, 2, res.usage.OutputTokens)
	out := rec.Body.String()
	require.Contains(t, out, `"sequence_number":0`)
	require.Contains(t, out, `"sequence_number":1`)
	require.Contains(t, out, `"delta":"Hi"`)
	require.Contains(t, out, `"type":"response.completed"`)
}

func TestOpenAIChatCompletionsStreamSkipsPlaceholderThenFailsOverOnRelayForbidden(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)

	sseBody := strings.Join([]string{
		"event: response.created",
		`data: {"response":{"created_at":1796793554,"id":"resp_ft_chat","model":"gpt-6.2-sol","object":"response","output":[],"status":"in_progress"},"type":"response.created","sequence_number":0}`,
		"",
		"event: response.output_text.delta",
		`data: {"content_index":0,"delta":" ","item_id":"item_1","output_index":0,"sequence_number":4,"type":"response.output_text.delta","sub2api_placeholder":true}`,
		"",
		"event: response.failed",
		`data: {"response":{"created_at":1796793560,"error":{"code":"upstream_error","message":"Upstream access forbidden, please contact administrator"},"id":"resp_ft_chat","model":"gpt-6.2-sol","object":"response","status":"failed"},"sequence_number":8,"type":"response.failed"}`,
		"",
		"",
	}, "\n")

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sseBody)),
	}
	account := &Account{
		ID:       6112,
		Name:     "HJM-BJZ-01",
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"pool_mode":                    true,
			"pool_mode_retry_count":        1,
			"pool_mode_retry_status_codes": []any{429},
		},
	}

	svc := &OpenAIGatewayService{}
	res, err := svc.handleChatStreamingResponse(resp, c, account, "gpt-6.2-sol", "gpt-6.2-sol", "gpt-6.2-sol", time.Now(), 128)
	require.Error(t, err)
	require.Nil(t, res)
	require.Empty(t, rec.Body.String(), "chat completions must not emit placeholder space before failover")

	var failoverErr *UpstreamFailoverError
	require.True(t, errors.As(err, &failoverErr), "expected UpstreamFailoverError, got %T: %v", err, err)
	require.Equal(t, http.StatusForbidden, failoverErr.StatusCode)
	require.True(t, failoverErr.RetryableOnSameAccount)
	require.True(t, failoverErr.ShouldRetryNextAccount())
}


package service

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type preFirstByteCancelUpstreamStub struct {
	doFunc func(req *http.Request) (*http.Response, error)
	calls  int
}

func (s *preFirstByteCancelUpstreamStub) Do(req *http.Request, proxyURL string, accountID int64, accountConcurrency int) (*http.Response, error) {
	s.calls++
	return s.doFunc(req)
}

func (s *preFirstByteCancelUpstreamStub) DoWithTLS(req *http.Request, proxyURL string, accountID int64, accountConcurrency int, profile *tlsfingerprint.Profile) (*http.Response, error) {
	return s.Do(req, proxyURL, accountID, accountConcurrency)
}

type failingWriteRecorder struct {
	*httptest.ResponseRecorder
}

func (f *failingWriteRecorder) Write(p []byte) (int, error) {
	return 0, errors.New("broken pipe")
}

func (f *failingWriteRecorder) WriteString(s string) (int, error) {
	return 0, errors.New("broken pipe")
}

func TestGeminiMessagesPreFirstByteClientCancel_DetachesAndDrainsUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)

	ctx, cancel := context.WithCancel(context.Background())
	sse := strings.Join([]string{
		`data: {"response":{"candidates":[{"content":{"parts":[{"text":"partial"}]}}]}}`,
		``,
		`data: {"response":{"candidates":[{"content":{"parts":[{"text":" done"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":120,"candidatesTokenCount":45}}}`,
		``,
		`data: [DONE]`,
		``,
	}, "\n")

	var reqCtxErrBeforeRead error
	stub := &preFirstByteCancelUpstreamStub{
		doFunc: func(req *http.Request) (*http.Response, error) {
			// 模拟客户端在等待首包期间主动断开 (HTTP 499)
			cancel()
			reqCtxErrBeforeRead = req.Context().Err()
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
				Body:       io.NopCloser(strings.NewReader(sse)),
			}, nil
		},
	}

	svc := &GeminiMessagesCompatService{
		httpUpstream: stub,
		cfg:          &config.Config{Gateway: config.GatewayConfig{MaxLineSize: defaultMaxLineSize}},
	}
	account := &Account{
		ID:          201,
		Platform:    PlatformGemini,
		Type:        AccountTypeAPIKey,
		Credentials: map[string]any{"api_key": "AIzaTestKey"},
		Concurrency: 1,
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	reqBody := []byte(`{"model":"gemini-2.5-flash","stream":true,"max_tokens":64,"messages":[{"role":"user","content":"hi"}]}`)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(reqBody)).WithContext(ctx)

	res, err := svc.Forward(ctx, c, account, reqBody)
	require.NoError(t, err)
	require.NoError(t, reqCtxErrBeforeRead, "upstream request context must stay detached after client cancel")
	require.NotNil(t, res)
	require.True(t, res.ClientDisconnect)
	require.Equal(t, 120, res.Usage.InputTokens)
	require.Equal(t, 45, res.Usage.OutputTokens)
	require.Empty(t, rec.Body.String(), "should not write SSE bytes after pre-first-byte client disconnect")
	require.Equal(t, 1, stub.calls)
}

func TestGeminiMessagesPreFirstByteClientCancel_UpstreamErrorDoesNotRetryOrFailover(t *testing.T) {
	gin.SetMode(gin.TestMode)

	ctx, cancel := context.WithCancel(context.Background())
	stub := &preFirstByteCancelUpstreamStub{
		doFunc: func(req *http.Request) (*http.Response, error) {
			cancel()
			return &http.Response{
				StatusCode: http.StatusServiceUnavailable,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(strings.NewReader(`{"error":{"message":"overloaded"}}`)),
			}, nil
		},
	}

	svc := &GeminiMessagesCompatService{
		httpUpstream: stub,
		cfg:          &config.Config{Gateway: config.GatewayConfig{MaxSameAccountRetriesGemini: 3}},
	}
	account := &Account{
		ID:          202,
		Platform:    PlatformGemini,
		Type:        AccountTypeAPIKey,
		Credentials: map[string]any{"api_key": "AIzaTestKey"},
		Concurrency: 1,
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	reqBody := []byte(`{"model":"gemini-2.5-flash","stream":true,"max_tokens":64,"messages":[{"role":"user","content":"hi"}]}`)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(reqBody)).WithContext(ctx)

	res, err := svc.Forward(ctx, c, account, reqBody)
	require.Nil(t, res)
	require.ErrorIs(t, err, context.Canceled)
	require.Equal(t, 1, stub.calls, "must not retry when client already canceled")
	require.Empty(t, rec.Body.String())
}

func TestGeminiChatCompletions_MidStreamWriteFailureDrainsFullUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)

	sse := strings.Join([]string{
		`data: {"candidates":[{"content":{"parts":[{"text":"chunk1"}]}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"chunk2"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":88,"candidatesTokenCount":33}}`,
		``,
		`data: [DONE]`,
		``,
	}, "\n")

	svc := &GeminiMessagesCompatService{
		cfg: &config.Config{Gateway: config.GatewayConfig{MaxLineSize: defaultMaxLineSize}},
	}
	rec := &failingWriteRecorder{ResponseRecorder: httptest.NewRecorder()}
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sse)),
	}

	res, err := svc.handleChatCompletionsStreamingResponseFromGemini(c, resp, time.Now(), "gemini-2.5-flash", false, true)
	require.NoError(t, err)
	require.NotNil(t, res)
	require.True(t, res.clientDisconnect)
	require.True(t, res.finished)
	require.NotNil(t, res.usage)
	require.Equal(t, 88, res.usage.InputTokens)
	require.Equal(t, 33, res.usage.OutputTokens)
}

func TestAntigravityForwardUpstreamPreFirstByteCancel_DetachesAndDrainsUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)

	ctx, cancel := context.WithCancel(context.Background())
	sse := strings.Join([]string{
		`event: message_start`,
		`data: {"type":"message_start","message":{"usage":{"input_tokens":55,"cache_read_input_tokens":10}}}`,
		``,
		`event: message_delta`,
		`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":21}}`,
		``,
		`event: message_stop`,
		`data: {"type":"message_stop"}`,
		``,
	}, "\n")

	var reqCtxErr error
	stub := &preFirstByteCancelUpstreamStub{
		doFunc: func(req *http.Request) (*http.Response, error) {
			cancel()
			reqCtxErr = req.Context().Err()
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
				Body:       io.NopCloser(strings.NewReader(sse)),
			}, nil
		},
	}

	svc := &AntigravityGatewayService{
		httpUpstream:   stub,
		settingService: &SettingService{cfg: &config.Config{Gateway: config.GatewayConfig{MaxLineSize: defaultMaxLineSize}}},
	}
	account := &Account{
		ID:       301,
		Platform: PlatformAntigravity,
		Type:     AccountTypeUpstream,
		Credentials: map[string]any{
			"base_url": "https://example.invalid",
			"api_key":  "sk-upstream-test",
		},
		Concurrency: 1,
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	reqBody := []byte(`{"model":"claude-sonnet-4-5","stream":true,"messages":[{"role":"user","content":"hi"}]}`)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(reqBody)).WithContext(ctx)

	res, err := svc.ForwardUpstream(ctx, c, account, reqBody)
	require.NoError(t, err)
	require.NoError(t, reqCtxErr)
	require.NotNil(t, res)
	require.True(t, res.ClientDisconnect)
	require.Equal(t, 55, res.Usage.InputTokens)
	require.Equal(t, 21, res.Usage.OutputTokens)
	require.Equal(t, 10, res.Usage.CacheReadInputTokens)
	require.Empty(t, rec.Body.String())
}

func TestOpenAIResponsesPreFirstByteCancel_DrainsSilentlyForBilling(t *testing.T) {
	gin.SetMode(gin.TestMode)

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	sse := strings.Join([]string{
		`event: response.completed`,
		`data: {"type":"response.completed","response":{"id":"resp_1","model":"gpt-5","status":"completed","usage":{"input_tokens":77,"output_tokens":19}}}`,
		``,
		`data: [DONE]`,
		``,
	}, "\n")

	svc := &OpenAIGatewayService{
		cfg: &config.Config{Gateway: config.GatewayConfig{MaxLineSize: defaultMaxLineSize}},
	}
	account := &Account{ID: 401, Platform: PlatformOpenAI, Type: AccountTypeOAuth}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(ctx)

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sse)),
	}

	res, err := svc.handleStreamingResponseWithReasoning(ctx, resp, c, account, time.Now(), "gpt-5", "gpt-5", "")
	require.NoError(t, err)
	require.NotNil(t, res)
	require.NotNil(t, res.usage)
	require.Equal(t, 77, res.usage.InputTokens)
	require.Equal(t, 19, res.usage.OutputTokens)
	require.Empty(t, rec.Body.String())
}

func TestAnthropicPassthroughPreFirstByteCancel_DrainsSilentlyForBilling(t *testing.T) {
	gin.SetMode(gin.TestMode)

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	sse := strings.Join([]string{
		`event: message_start`,
		`data: {"type":"message_start","message":{"usage":{"input_tokens":64}}}`,
		``,
		`event: message_delta`,
		`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":18}}`,
		``,
		`event: message_stop`,
		`data: {"type":"message_stop"}`,
		``,
	}, "\n")

	svc := &GatewayService{
		cfg: &config.Config{Gateway: config.GatewayConfig{MaxLineSize: defaultMaxLineSize}},
	}
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil).WithContext(ctx)

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sse)),
	}

	streamRes, err := svc.handleStreamingResponseAnthropicAPIKeyPassthrough(ctx, resp, c, &Account{ID: 501}, time.Now(), "claude-sonnet-4-6")
	require.NoError(t, err)
	require.NotNil(t, streamRes)
	require.True(t, streamRes.clientDisconnect)
	require.NotNil(t, streamRes.usage)
	require.Equal(t, 64, streamRes.usage.InputTokens)
	require.Equal(t, 18, streamRes.usage.OutputTokens)
	require.Empty(t, rec.Body.String())
}

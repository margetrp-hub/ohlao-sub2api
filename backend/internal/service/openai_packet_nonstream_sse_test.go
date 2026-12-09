package service

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestShouldDowngradePacketAIStreamWithTools(t *testing.T) {
	packetAcc := &Account{
		ID:       6305,
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"base_url": "https://api.packet.ai",
		},
	}
	otherAcc := &Account{
		ID:       4361,
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"base_url": "https://api.example.com",
		},
	}
	bodyWithTools := []byte(`{"model":"deepseek-ai-deepseek-v4-1-flash-1017","stream":true,"stream_options":{"include_usage":true},"tools":[{"type":"function","function":{"name":"read_file"}}]}`)
	bodyWithoutTools := []byte(`{"model":"deepseek-ai-deepseek-v4-1-flash-1017","stream":true}`)

	require.True(t, shouldDowngradePacketAIStreamWithTools(packetAcc, "deepseek-ai-deepseek-v4-1-flash-1017", true, bodyWithTools))
	require.False(t, shouldDowngradePacketAIStreamWithTools(packetAcc, "deepseek-ai-deepseek-v4-1-flash-1017", false, bodyWithTools))
	require.False(t, shouldDowngradePacketAIStreamWithTools(packetAcc, "deepseek-ai-deepseek-v4-1-flash-1017", true, bodyWithoutTools))
	require.False(t, shouldDowngradePacketAIStreamWithTools(packetAcc, "nvidia-deepseek-v4-1-flash-nvfp4", true, bodyWithTools))
	require.False(t, shouldDowngradePacketAIStreamWithTools(otherAcc, "deepseek-ai-deepseek-v4-1-flash-1017", true, bodyWithTools))

	rewritten, err := rewriteChatBodyForNonStreamingUpstream(bodyWithTools)
	require.NoError(t, err)
	require.False(t, gjson.GetBytes(rewritten, "stream").Bool())
	require.False(t, gjson.GetBytes(rewritten, "stream_options").Exists())
	require.Len(t, gjson.GetBytes(rewritten, "tools").Array(), 1)
}

func TestSynthesizeRawChatSSEFromNonStreaming_TextAndToolCalls(t *testing.T) {
	gin.SetMode(gin.TestMode)
	packetAcc := &Account{
		ID:       6305,
		Platform: PlatformOpenAI,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"base_url": "https://api.packet.ai",
		},
	}
	svc := &OpenAIGatewayService{}

	t.Run("text_with_reasoning_and_cached_usage", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/chat/completions", nil)

		jsonBody := `{"id":"chatcmpl-text","object":"chat.completion","created":1796798000,"model":"deepseek-ai-deepseek-v4-1-flash-1017","choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","reasoning_content":"think first","content":"我是编码助手，可以帮你写代码。"}}],"usage":{"prompt_tokens":295,"completion_tokens":218,"total_tokens":513,"prompt_tokens_details":{"cached_tokens":256}}}`
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(jsonBody)),
		}
		res, err := svc.synthesizeRawChatSSEFromNonStreaming(c, resp, packetAcc, "deepseek-v4-1-flash-1017", "deepseek-v4-1-flash-1017", "deepseek-ai-deepseek-v4-1-flash-1017", nil, nil, time.Now())
		require.NoError(t, err)
		require.NotNil(t, res)
		require.True(t, res.Stream)
		require.NotNil(t, res.FirstTokenMs)
		require.Equal(t, 295, res.Usage.InputTokens)
		require.Equal(t, 256, res.Usage.CacheReadInputTokens)
		require.Equal(t, 218, res.Usage.OutputTokens)

		out := rec.Body.String()
		require.Contains(t, out, `"model":"deepseek-v4-1-flash-1017"`)
		require.Contains(t, out, `"reasoning_content":"think first"`)
		require.Contains(t, out, `"content":"我是编码助手，可以帮你写代码。"`)
		require.Contains(t, out, `"finish_reason":"stop"`)
		require.Contains(t, out, `"cached_tokens":256`)
		require.True(t, strings.HasSuffix(out, "data: [DONE]\n\n"))
	})

	t.Run("tool_calls_with_reasoning", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/chat/completions", nil)

		jsonBody := `{"id":"chatcmpl-tool","object":"chat.completion","created":1796798145,"model":"deepseek-ai-deepseek-v4-1-flash-1017","choices":[{"index":0,"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"reasoning_content":"read README","tool_calls":[{"id":"call_1","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"README.md\"}"}}]}}],"usage":{"prompt_tokens":297,"completion_tokens":64,"total_tokens":361}}`
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(jsonBody)),
		}
		res, err := svc.synthesizeRawChatSSEFromNonStreaming(c, resp, packetAcc, "deepseek-v4-1-flash-1017", "deepseek-v4-1-flash-1017", "deepseek-ai-deepseek-v4-1-flash-1017", nil, nil, time.Now())
		require.NoError(t, err)
		require.NotNil(t, res)
		require.Equal(t, 297, res.Usage.InputTokens)
		require.Equal(t, 64, res.Usage.OutputTokens)

		out := rec.Body.String()
		require.Contains(t, out, `"name":"read_file"`)
		require.Contains(t, out, `"arguments":"{\"path\":\"README.md\"}"`)
		require.Contains(t, out, `"index":0`)
		require.Contains(t, out, `"finish_reason":"tool_calls"`)
		require.True(t, strings.HasSuffix(out, "data: [DONE]\n\n"))
	})
}

func TestSynthesizeResponsesSSEFromNonStreamingChat_TextAndToolCalls(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc := &OpenAIGatewayService{}

	t.Run("responses_text_and_reasoning", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

		jsonBody := `{"id":"chatcmpl-r1","object":"chat.completion","created":1796798200,"model":"deepseek-ai-deepseek-v4-1-flash-1017","choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","reasoning_content":"plan reply","content":"我可以帮你写代码和排错。"}}],"usage":{"prompt_tokens":100,"completion_tokens":40,"total_tokens":140,"prompt_tokens_details":{"cached_tokens":64}}}`
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(jsonBody)),
		}
		res, err := svc.synthesizeResponsesSSEFromNonStreamingChat(c, resp, nil, "deepseek-v4-1-flash-1017", nil, map[string]bool{"read_file": true}, false, nil, "deepseek-v4-1-flash-1017", "deepseek-ai-deepseek-v4-1-flash-1017", nil, nil, time.Now())
		require.NoError(t, err)
		require.NotNil(t, res)
		require.True(t, res.Stream)
		require.Equal(t, 100, res.Usage.InputTokens)
		require.Equal(t, 64, res.Usage.CacheReadInputTokens)
		require.Equal(t, 40, res.Usage.OutputTokens)

		out := rec.Body.String()
		require.Contains(t, out, "event: response.created")
		require.Contains(t, out, `"type":"response.reasoning_summary_text.delta"`)
		require.Contains(t, out, `"delta":"plan reply"`)
		require.Contains(t, out, `"type":"response.output_text.delta"`)
		require.Contains(t, out, `"delta":"我可以帮你写代码和排错。"`)
		require.Contains(t, out, "event: response.completed")
		require.True(t, strings.HasSuffix(out, "data: [DONE]\n\n"))
	})

	t.Run("responses_tool_calls", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

		jsonBody := `{"id":"chatcmpl-r2","object":"chat.completion","created":1796798210,"model":"deepseek-ai-deepseek-v4-1-flash-1017","choices":[{"index":0,"finish_reason":"tool_calls","message":{"role":"assistant","content":null,"reasoning_content":"need file","tool_calls":[{"id":"call_42","type":"function","function":{"name":"read_file","arguments":"{\"path\":\"README.md\"}"}}]}}],"usage":{"prompt_tokens":200,"completion_tokens":50,"total_tokens":250}}`
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(jsonBody)),
		}
		res, err := svc.synthesizeResponsesSSEFromNonStreamingChat(c, resp, nil, "deepseek-v4-1-flash-1017", nil, map[string]bool{"read_file": true}, false, nil, "deepseek-v4-1-flash-1017", "deepseek-ai-deepseek-v4-1-flash-1017", nil, nil, time.Now())
		require.NoError(t, err)
		require.NotNil(t, res)

		out := rec.Body.String()
		require.Contains(t, out, `"type":"function_call"`)
		require.Contains(t, out, `"name":"read_file"`)
		require.Contains(t, out, `"call_id":"call_42"`)
		require.Contains(t, out, `"arguments":"{\"path\":\"README.md\"}"`)
		require.Contains(t, out, "event: response.completed")
		require.True(t, strings.HasSuffix(out, "data: [DONE]\n\n"))
	})
}

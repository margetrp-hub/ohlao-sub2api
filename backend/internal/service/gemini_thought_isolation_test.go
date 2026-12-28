package service

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGeminiResponseToChatCompletionsUsesChatCmplID(t *testing.T) {
	geminiResp := map[string]any{
		"candidates": []any{map[string]any{
			"content": map[string]any{"parts": []any{
				map[string]any{"text": "internal thought", "thought": true},
				map[string]any{"text": "Final answer."},
			}},
			"finishReason": "STOP",
		}},
	}
	rawData, err := json.Marshal(geminiResp)
	require.NoError(t, err)

	got, _, err := geminiResponseToChatCompletions(geminiResp, "gemini-2.5-pro", rawData, nil)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(got.ID, "chatcmpl-"), "expected chatcmpl- ID, got %q", got.ID)
	require.Len(t, got.Choices, 1)
	var content string
	require.NoError(t, json.Unmarshal(got.Choices[0].Message.Content, &content))
	require.Equal(t, "Final answer.", content)
}

func TestGeminiChatCompletionsStreamingUsesChatCmplIDAndIsolatesThoughts(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)

	sseBody := strings.Join([]string{
		`data: {"candidates":[{"content":{"parts":[{"text":"step 1 ","thought":true}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"step 2","thought":true,"thoughtSignature":"sig_1"}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"","thought":true,"thoughtSignature":"sig_tail"}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"Hello "}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"world!"}],"role":"model"},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":4,"thoughtsTokenCount":6}}`,
		``,
	}, "\n")

	resp := &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(sseBody)),
	}

	svc := &GeminiMessagesCompatService{}
	res, err := svc.handleChatCompletionsStreamingResponseFromGemini(c, resp, time.Now(), "gemini-2.5-pro", false, true)
	require.NoError(t, err)
	require.NotNil(t, res)

	var reasoningBuf, contentBuf strings.Builder
	var chunkIDs []string
	for _, line := range strings.Split(w.Body.String(), "\n") {
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		payload := strings.TrimPrefix(line, "data: ")
		if payload == "[DONE]" {
			continue
		}
		var chunk struct {
			ID      string `json:"id"`
			Choices []struct {
				Delta struct {
					Content          *string `json:"content"`
					ReasoningContent *string `json:"reasoning_content"`
				} `json:"delta"`
			} `json:"choices"`
		}
		require.NoError(t, json.Unmarshal([]byte(payload), &chunk))
		if chunk.ID != "" {
			chunkIDs = append(chunkIDs, chunk.ID)
		}
		for _, ch := range chunk.Choices {
			if ch.Delta.ReasoningContent != nil {
				_, _ = reasoningBuf.WriteString(*ch.Delta.ReasoningContent)
			}
			if ch.Delta.Content != nil {
				_, _ = contentBuf.WriteString(*ch.Delta.Content)
			}
		}
	}

	require.NotEmpty(t, chunkIDs)
	for _, id := range chunkIDs {
		require.True(t, strings.HasPrefix(id, "chatcmpl-"), "expected chatcmpl- chunk ID, got %q", id)
	}
	require.Equal(t, "step 1 step 2", reasoningBuf.String())
	require.Equal(t, "Hello world!", contentBuf.String())
}

func TestGeminiMessagesStreamingEmitsSignatureAndEmptyThoughtDoesNotSplitToolUse(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("emits signature_delta on active thinking block", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil)

		sseBody := strings.Join([]string{
			`data: {"candidates":[{"content":{"parts":[{"text":"let me think","thought":true,"thoughtSignature":"sig_x"}],"role":"model"}}]}`,
			``,
			`data: {"candidates":[{"content":{"parts":[{"text":"Answer."}],"role":"model"},"finishReason":"STOP"}]}`,
			``,
		}, "\n")
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
			Body:       io.NopCloser(strings.NewReader(sseBody)),
		}
		svc := &GeminiMessagesCompatService{}
		_, err := svc.handleStreamingResponse(c, resp, time.Now(), "gemini-2.5-pro")
		require.NoError(t, err)
		out := w.Body.String()
		require.Contains(t, out, `"thinking":"let me think","type":"thinking_delta"`)
		require.Contains(t, out, `"signature":"sig_x","type":"signature_delta"`)
		require.Contains(t, out, `"text":"Answer.","type":"text_delta"`)
		require.NotContains(t, out, `"text":"let me think"`)
	})

	t.Run("empty thought chunk does not split active tool_use", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil)

		sseBody := strings.Join([]string{
			`data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"get_weather","args":{"city":"Paris"}}}],"role":"model"}}]}`,
			``,
			`data: {"candidates":[{"content":{"parts":[{"text":"","thought":true,"thoughtSignature":"sig_mid"}],"role":"model"}}]}`,
			``,
			`data: {"candidates":[{"content":{"parts":[{"text":"Done"}],"role":"model"},"finishReason":"STOP"}]}`,
			``,
		}, "\n")
		resp := &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
			Body:       io.NopCloser(strings.NewReader(sseBody)),
		}
		svc := &GeminiMessagesCompatService{}
		_, err := svc.handleStreamingResponse(c, resp, time.Now(), "gemini-2.5-pro")
		require.NoError(t, err)
		out := w.Body.String()
		require.Equal(t, 1, strings.Count(out, `"type":"tool_use"`))
		require.NotContains(t, out, `"type":"signature_delta"`)
	})
}

func TestCollectGeminiSSEKeepsThoughtsSeparateFromText(t *testing.T) {
	sseBody := strings.Join([]string{
		`data: {"candidates":[{"content":{"parts":[{"text":"think A ","thought":true}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"think B","thought":true,"thoughtSignature":"sig_stream_1"}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"Hello "}],"role":"model"}}]}`,
		``,
		`data: {"candidates":[{"content":{"parts":[{"text":"world"}],"role":"model"},"finishReason":"STOP"}]}`,
		``,
	}, "\n")

	collected, _, _, err := collectGeminiSSEObserved(nil, strings.NewReader(sseBody), false, nil)
	require.NoError(t, err)

	parts := extractGeminiParts(collected)
	require.Len(t, parts, 2)
	require.Equal(t, map[string]any{
		"text":             "think A think B",
		"thought":          true,
		"thoughtSignature": "sig_stream_1",
	}, parts[0])
	require.Equal(t, map[string]any{"text": "Hello world"}, parts[1])

	raw, err := json.Marshal(collected)
	require.NoError(t, err)
	claudeMsg, _ := convertGeminiToClaudeMessage(collected, "gemini-2.5-pro", raw, false)
	blocks, ok := claudeMsg["content"].([]any)
	require.True(t, ok)
	require.Len(t, blocks, 1)
	require.Equal(t, map[string]any{"type": "text", "text": "Hello world"}, blocks[0])
}

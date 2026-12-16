package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSanitizeAnthropicMessagesUsageJSON(t *testing.T) {
	t.Run("strips leaked relay fields while preserving standard Anthropic usage", func(t *testing.T) {
		in := []byte(`{"id":"msg_1","type":"message","usage":{"input_tokens":120,"output_tokens":45,"cache_read_input_tokens":80,"billing_usage":{"cost":0.12},"usage_semantic":"relay","usage_source":"upstream","claude_cache_creation_5_m_tokens":10,"claude_cache_creation_1_h_tokens":0}}`)
		out := string(sanitizeAnthropicMessagesUsageJSON(in))
		require.Contains(t, out, `"input_tokens":120`)
		require.Contains(t, out, `"output_tokens":45`)
		require.Contains(t, out, `"cache_read_input_tokens":80`)
		require.NotContains(t, out, "billing_usage")
		require.NotContains(t, out, "usage_semantic")
		require.NotContains(t, out, "usage_source")
		require.NotContains(t, out, "claude_cache_creation_")
	})

	t.Run("leaves clean payloads and error envelopes untouched", func(t *testing.T) {
		clean := []byte(`{"id":"msg_1","type":"message","usage":{"input_tokens":10,"output_tokens":5}}`)
		require.Equal(t, string(clean), string(sanitizeAnthropicMessagesUsageJSON(clean)))

		errEnv := []byte(`{"type":"error","error":{"type":"api_error"},"usage":{"billing_usage":1}}`)
		require.Equal(t, string(errEnv), string(sanitizeAnthropicMessagesUsageJSON(errEnv)))
	})
}

func TestSanitizeAnthropicMessagesUsageSSE(t *testing.T) {
	startLine := `data: {"type":"message_start","message":{"id":"msg_1","usage":{"input_tokens":12,"billing_usage":{"raw":1},"claude_cache_creation_5_m_tokens":4}}}`
	sanitizedStart := sanitizeAnthropicMessagesUsageSSELine(startLine)
	require.True(t, len(sanitizedStart) > 0)
	require.Contains(t, sanitizedStart, `"input_tokens":12`)
	require.NotContains(t, sanitizedStart, "billing_usage")
	require.NotContains(t, sanitizedStart, "claude_cache_creation_")

	deltaBlock := "event: message_delta\ndata: {\"type\":\"message_delta\",\"usage\":{\"output_tokens\":33,\"usage_source\":\"relay\",\"usage_semantic\":\"internal\"}}\n\n"
	sanitizedBlock := sanitizeAnthropicMessagesUsageSSEBlock(deltaBlock)
	require.Contains(t, sanitizedBlock, `"output_tokens":33`)
	require.NotContains(t, sanitizedBlock, "usage_source")
	require.NotContains(t, sanitizedBlock, "usage_semantic")
}

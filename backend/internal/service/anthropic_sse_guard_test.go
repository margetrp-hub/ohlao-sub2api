package service

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func renderSSEChunks(chunks []sseEmitChunk) string {
	var sb strings.Builder
	for _, ch := range chunks {
		for _, line := range ch.lines {
			_, _ = sb.WriteString(line)
			_ = sb.WriteByte('\n')
		}
	}
	return sb.String()
}

func TestAnthropicSSEFrameBufferNormalFlow(t *testing.T) {
	var buf anthropicSSEFrameBuffer
	inputs := []string{
		"event: message_start",
		`data: {"type":"message_start","message":{"id":"msg_1","usage":{"input_tokens":10,"output_tokens":1}}}`,
		"",
		"event: content_block_delta",
		`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hello"}}`,
		"",
		"event: message_stop",
		`data: {"type":"message_stop"}`,
		"",
	}

	var emitted []sseEmitChunk
	sawTerminal := false
	for _, line := range inputs {
		chunks, term := buf.FeedLine(line)
		emitted = append(emitted, chunks...)
		if term {
			sawTerminal = true
		}
	}
	eofChunks, eofTerm := buf.FlushEOF()
	emitted = append(emitted, eofChunks...)
	if eofTerm {
		sawTerminal = true
	}

	require.True(t, sawTerminal)
	rendered := renderSSEChunks(emitted)
	require.Contains(t, rendered, "event: message_start\ndata: ")
	require.Contains(t, rendered, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
}

func TestAnthropicSSEFrameBufferDropsTruncatedHalfFrameAndBareMessageStop(t *testing.T) {
	t.Run("截断半帧JSON直接丢弃且不触发终态", func(t *testing.T) {
		var buf anthropicSSEFrameBuffer
		c1, term1 := buf.FeedLine("event: content_block_delta")
		c2, term2 := buf.FeedLine(`data: {"type":"content_block_delta","delta":{"text":"hel`)
		require.Empty(t, c1)
		require.Empty(t, c2)
		require.False(t, term1 || term2)

		eofChunks, eofTerm := buf.FlushEOF()
		require.Empty(t, eofChunks)
		require.False(t, eofTerm)
	})

	t.Run("只有event: message_stop而无data时不得提前标记终态", func(t *testing.T) {
		var buf anthropicSSEFrameBuffer
		c1, term1 := buf.FeedLine("event: message_stop")
		require.Empty(t, c1)
		require.False(t, term1)

		c2, term2 := buf.FeedLine("")
		require.Empty(t, c2)
		require.False(t, term2)

		eofChunks, eofTerm := buf.FlushEOF()
		require.Empty(t, eofChunks)
		require.False(t, eofTerm)
	})
}

func TestAnthropicSSEFrameBufferHandlesGluedErrorAndEmptyErrorEvent(t *testing.T) {
	t.Run("粘连的event: error拆出为合法标准错误事件", func(t *testing.T) {
		var buf anthropicSSEFrameBuffer
		c1, _ := buf.FeedLine("event: content_block_delta")
		require.Empty(t, c1)
		chunks, term := buf.FeedLine(`data: {"type":"content_block_delta","delta":{"teevent: error`)
		require.False(t, term)
		require.Len(t, chunks, 1)
		require.Equal(t, []string{
			"event: error",
			"data: " + defaultAnthropicSSEInterruptedPayload,
			"",
		}, chunks[0].lines)
		require.True(t, chunks[0].flushNow)
		require.False(t, buf.hasPending())
	})

	t.Run("纯event: error无载荷时自动补齐标准JSON载荷", func(t *testing.T) {
		var buf anthropicSSEFrameBuffer
		_, _ = buf.FeedLine("event: error")
		_, _ = buf.FeedLine(": upstream proxy dropped")
		chunks, term := buf.FeedLine("")
		require.False(t, term)
		require.Len(t, chunks, 1)
		require.Equal(t, []string{
			"event: error",
			"data: " + defaultAnthropicSSEInterruptedPayload,
			"",
		}, chunks[0].lines)
	})
}

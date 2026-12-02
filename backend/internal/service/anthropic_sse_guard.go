package service

import (
	"encoding/json"
	"strings"
)

const defaultAnthropicSSEInterruptedPayload = `{"type":"error","error":{"type":"upstream_error","message":"Upstream stream interrupted"}}`

// sseEmitChunk 表示安全检验后待立即写出的一批 SSE 行（每行末尾由调用方补 "\n"；
// 若包含空字符串元素 ""，写入后即形成 SSE 事件分隔空行 "\n\n" 并触发 Flusher.Flush）。
type sseEmitChunk struct {
	lines    []string
	flushNow bool
}

// anthropicSSEFrameBuffer 对 Anthropic SSE 流执行增量行级安全校验：
//   - 仅暂存 event:/id:/retry: 等控制头部，收到合法完整 data: 时零延迟立即放出（不增加 TTFT）
//   - 拦阻截断半帧 JSON（!json.Valid）与粘连 event: error，绝不向客户端透出损坏字节
//   - 裸 event: error 自动补齐标准 Anthropic JSON 错误载荷
//   - 仅在真正写出完整合法终态 data（message_stop / [DONE]）且完成事件边界（或合法 EOF）后才返回 sawTerminal=true
type anthropicSSEFrameBuffer struct {
	pendingHeaders  []string
	pendingEvent    string
	wroteDataInEv   bool
	wroteComment    bool
	pendingTerminal bool
}

func (b *anthropicSSEFrameBuffer) hasPending() bool {
	return len(b.pendingHeaders) > 0 || b.wroteDataInEv || b.wroteComment
}

func (b *anthropicSSEFrameBuffer) resetEvent() {
	b.pendingHeaders = nil
	b.pendingEvent = ""
	b.wroteDataInEv = false
	b.wroteComment = false
	b.pendingTerminal = false
}

// FeedLine 喂入一行原始 SSE 文本（不含换行符）。
func (b *anthropicSSEFrameBuffer) FeedLine(line string) ([]sseEmitChunk, bool) {
	if line == "" {
		return b.finishEventBoundary(false)
	}

	if data, ok := extractAnthropicSSEDataLine(line); ok {
		if hasGlued, isError := detectGluedSSEEventInData(data); hasGlued {
			// 若粘连发生时当前事件尚未发出有效 data，丢弃暂存头并拆出标准错误帧；
			// 若前面已经写出过其他内容，先结束前一段再输出独立错误帧。
			var out []sseEmitChunk
			if b.wroteDataInEv || b.wroteComment {
				out = append(out, sseEmitChunk{lines: []string{""}, flushNow: true})
			}
			term := b.pendingTerminal && b.wroteDataInEv
			b.resetEvent()
			if isError {
				out = append(out, sseEmitChunk{
					lines:    []string{"event: error", "data: " + defaultAnthropicSSEInterruptedPayload, ""},
					flushNow: true,
				})
			}
			return out, term
		}

		trimmed := strings.TrimSpace(data)
		if strings.EqualFold(b.pendingEvent, "error") {
			if trimmed == "" || !json.Valid([]byte(trimmed)) {
				lines := append([]string(nil), b.pendingHeaders...)
				lines = append(lines, "data: "+defaultAnthropicSSEInterruptedPayload)
				b.pendingHeaders = nil
				b.wroteDataInEv = true
				return []sseEmitChunk{{lines: lines, flushNow: false}}, false
			}
			lines := append([]string(nil), b.pendingHeaders...)
			lines = append(lines, line)
			b.pendingHeaders = nil
			b.wroteDataInEv = true
			return []sseEmitChunk{{lines: lines, flushNow: false}}, false
		}

		// 非 [DONE] 且 JSON 不完整：典型截断半帧，直接丢弃，不向客户端写出任何字节
		if trimmed != "[DONE]" && !json.Valid([]byte(trimmed)) {
			b.resetEvent()
			return nil, false
		}

		if trimmed == "[DONE]" || anthropicStreamEventIsTerminal(b.pendingEvent, trimmed) {
			b.pendingTerminal = true
		}
		lines := append([]string(nil), b.pendingHeaders...)
		lines = append(lines, line)
		b.pendingHeaders = nil
		b.wroteDataInEv = true
		return []sseEmitChunk{{lines: lines, flushNow: false}}, false
	}

	trimmed := strings.TrimSpace(line)
	if strings.HasPrefix(trimmed, ":") {
		// 注释行仅在前面没有正在等待配对的半截头（如 event: message_stop）或处于普通注释流时透出
		if b.wroteDataInEv || len(b.pendingHeaders) == 0 {
			b.wroteComment = true
			return []sseEmitChunk{{lines: []string{line}, flushNow: false}}, false
		}
		return nil, false
	}

	if strings.HasPrefix(trimmed, "event:") {
		b.pendingEvent = strings.TrimSpace(strings.TrimPrefix(trimmed, "event:"))
	}
	b.pendingHeaders = append(b.pendingHeaders, line)
	return nil, false
}

// FlushEOF 在上游流结束或读取报错时冲刷合法收尾边界；不完整头部或半帧将被丢弃。
func (b *anthropicSSEFrameBuffer) FlushEOF() ([]sseEmitChunk, bool) {
	return b.finishEventBoundary(true)
}

func (b *anthropicSSEFrameBuffer) finishEventBoundary(isEOF bool) ([]sseEmitChunk, bool) {
	if !b.hasPending() {
		return nil, false
	}

	term := false
	var out []sseEmitChunk

	if b.wroteDataInEv {
		term = b.pendingTerminal
		out = append(out, sseEmitChunk{lines: []string{""}, flushNow: true})
		b.resetEvent()
		return out, term
	}

	if strings.EqualFold(b.pendingEvent, "error") {
		lines := append([]string(nil), b.pendingHeaders...)
		lines = append(lines, "data: "+defaultAnthropicSSEInterruptedPayload, "")
		out = append(out, sseEmitChunk{lines: lines, flushNow: true})
		b.resetEvent()
		return out, false
	}

	if b.wroteComment && !isEOF {
		out = append(out, sseEmitChunk{lines: []string{""}, flushNow: true})
		b.resetEvent()
		return out, false
	}

	// 只有裸 event: 行（如 event: message_stop）没有对应 data 时直接丢弃，绝不误判终态
	b.resetEvent()
	return nil, false
}

// detectGluedSSEEventInData 检测一条尚未闭合的 JSON data 载荷尾部是否粘连了另一条 SSE event 控制行
// （常见于代理断流时将 "event: error" 直接拼在截断 JSON 后而未换空行）。
func detectGluedSSEEventInData(rawData string) (hasGlued bool, isErrorEvent bool) {
	trimmed := strings.TrimSpace(rawData)
	if trimmed == "" || trimmed == "[DONE]" {
		return false, false
	}
	if json.Valid([]byte(trimmed)) {
		return false, false
	}
	lower := strings.ToLower(trimmed)
	if strings.Contains(lower, "event: error") || strings.Contains(lower, "event:error") {
		return true, true
	}
	return false, false
}

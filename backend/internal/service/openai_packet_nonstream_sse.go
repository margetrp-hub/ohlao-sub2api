package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
	"go.uber.org/zap"
)

const packetAIDeepSeek1017ModelID = "deepseek-ai-deepseek-v4-1-flash-1017"

// targetsPacketAIHost 判断该账号上游是否指向 packet.ai（如 https://api.packet.ai）。
func targetsPacketAIHost(account *Account) bool {
	if account == nil {
		return false
	}
	u, err := url.Parse(strings.TrimSpace(account.GetOpenAIBaseURL()))
	if err != nil {
		return false
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	return host == "packet.ai" || strings.HasSuffix(host, ".packet.ai")
}

// shouldDowngradePacketAIStreamWithTools 判定是否命中 api.packet.ai 上
// deepseek-ai-deepseek-v4-1-flash-1017 的流式解析器缺陷：
// 当 stream=true 且携带 tools/functions 时，上游流式推理/工具解析器会在吐完
// reasoning_content 后把纯文本正文吞成 0 字并直接 finish_reason=stop；
// 同请求改用上游 stream=false 可完整拿到正文、思考、tool_calls 与 cached_tokens，
// 再由网关转换为标准 SSE 流返回客户端。
func shouldDowngradePacketAIStreamWithTools(account *Account, upstreamModel string, clientStream bool, chatBody []byte) bool {
	if !clientStream || account == nil {
		return false
	}
	if !targetsPacketAIHost(account) {
		return false
	}
	if !strings.EqualFold(strings.TrimSpace(upstreamModel), packetAIDeepSeek1017ModelID) {
		return false
	}
	return len(gjson.GetBytes(chatBody, "tools").Array()) > 0 || len(gjson.GetBytes(chatBody, "functions").Array()) > 0
}

// rewriteChatBodyForNonStreamingUpstream 将发往上游的 Chat Completions 请求体
// 改写为 stream=false 并移除 stream_options（非流式带 stream_options 会被上游 400 拒绝）。
func rewriteChatBodyForNonStreamingUpstream(body []byte) ([]byte, error) {
	updated, err := sjson.SetBytes(body, "stream", false)
	if err != nil {
		return body, err
	}
	if stripped, delErr := sjson.DeleteBytes(updated, "stream_options"); delErr == nil {
		updated = stripped
	}
	return updated, nil
}

// extractChatMessageTextFromRaw 提取 ChatMessage.Content（字符串或 text 分片数组）的纯文本。
func extractChatMessageTextFromRaw(raw json.RawMessage) string {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return ""
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		return text
	}
	var parts []apicompat.ChatContentPart
	if err := json.Unmarshal(raw, &parts); err == nil {
		var sb strings.Builder
		for _, part := range parts {
			if part.Text != "" {
				_, _ = sb.WriteString(part.Text)
			}
		}
		return sb.String()
	}
	return ""
}

// chatCompletionsResponseToStreamChunks 将完整的非流式 ChatCompletionsResponse
// 拆解为标准 OpenAI Chat Completions 流式 chunk 序列（含 role / reasoning_content /
// content / refusal / tool_calls / finish_reason / usage），供 CC 直通与 Responses 桥接共用。
func chatCompletionsResponseToStreamChunks(ccResp *apicompat.ChatCompletionsResponse, responseModel string) []*apicompat.ChatCompletionsChunk {
	if ccResp == nil {
		return nil
	}
	id := strings.TrimSpace(ccResp.ID)
	if id == "" {
		id = fmt.Sprintf("chatcmpl-%d", time.Now().UnixNano())
	}
	created := ccResp.Created
	if created <= 0 {
		created = time.Now().Unix()
	}
	model := strings.TrimSpace(responseModel)
	if model == "" {
		model = ccResp.Model
	}

	makeChunk := func(choices []apicompat.ChatChunkChoice, usage *apicompat.ChatUsage) *apicompat.ChatCompletionsChunk {
		return &apicompat.ChatCompletionsChunk{
			ID:                id,
			Object:            "chat.completion.chunk",
			Created:           created,
			Model:             model,
			Choices:           choices,
			Usage:             usage,
			SystemFingerprint: ccResp.SystemFingerprint,
			ServiceTier:       ccResp.ServiceTier,
		}
	}

	var chunks []*apicompat.ChatCompletionsChunk
	for _, choice := range ccResp.Choices {
		msg := choice.Message
		role := strings.TrimSpace(msg.Role)
		if role == "" {
			role = "assistant"
		}
		chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
			Index: choice.Index,
			Delta: apicompat.ChatDelta{Role: role},
		}}, nil))

		reasoning := msg.ReasoningContent
		if reasoning == "" {
			reasoning = msg.Reasoning
		}
		if reasoning != "" {
			r := reasoning
			chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
				Index: choice.Index,
				Delta: apicompat.ChatDelta{ReasoningContent: &r},
			}}, nil))
		}

		if content := extractChatMessageTextFromRaw(msg.Content); content != "" {
			cStr := content
			chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
				Index: choice.Index,
				Delta: apicompat.ChatDelta{Content: &cStr},
			}}, nil))
		}

		if msg.Refusal != "" {
			ref := msg.Refusal
			chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
				Index: choice.Index,
				Delta: apicompat.ChatDelta{Refusal: &ref},
			}}, nil))
		}

		for i, tc := range msg.ToolCalls {
			idx := i
			if tc.Index != nil {
				idx = *tc.Index
			}
			tcType := tc.Type
			if tcType == "" {
				tcType = "function"
			}
			// 按 OpenAI 官方流式规范先发 id+name 帧，再发 arguments 帧，确保各 SDK 增量拼接无重复。
			chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
				Index: choice.Index,
				Delta: apicompat.ChatDelta{
					ToolCalls: []apicompat.ChatToolCall{{
						Index: &idx,
						ID:    tc.ID,
						Type:  tcType,
						Function: apicompat.ChatFunctionCall{
							Name:      tc.Function.Name,
							Arguments: "",
						},
					}},
				},
			}}, nil))
			if tc.Function.Arguments != "" {
				chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
					Index: choice.Index,
					Delta: apicompat.ChatDelta{
						ToolCalls: []apicompat.ChatToolCall{{
							Index: &idx,
							Function: apicompat.ChatFunctionCall{
								Arguments: tc.Function.Arguments,
							},
						}},
					},
				}}, nil))
			}
		}

		finishReason := choice.FinishReason
		if finishReason == "" {
			if len(msg.ToolCalls) > 0 {
				finishReason = "tool_calls"
			} else {
				finishReason = "stop"
			}
		}
		fr := finishReason
		chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{{
			Index:        choice.Index,
			Delta:        apicompat.ChatDelta{},
			FinishReason: &fr,
		}}, nil))
	}

	if ccResp.Usage != nil {
		chunks = append(chunks, makeChunk([]apicompat.ChatChunkChoice{}, ccResp.Usage))
	}
	return chunks
}

// synthesizeRawChatSSEFromNonStreaming 读取上游非流式 Chat Completions JSON 响应，
// 按标准 OpenAI Chat Completions SSE 协议发回客户端，并完整保留计费 usage。
func (s *OpenAIGatewayService) synthesizeRawChatSSEFromNonStreaming(
	c *gin.Context,
	resp *http.Response,
	account *Account,
	originalModel string,
	billingModel string,
	upstreamModel string,
	reasoningEffort *string,
	serviceTier *string,
	startTime time.Time,
) (*OpenAIForwardResult, error) {
	requestID := resp.Header.Get("x-request-id")
	respBody, err := ReadUpstreamResponseBody(resp.Body, s.cfg, c, openAITooLargeError)
	if err != nil {
		if !errors.Is(err, ErrUpstreamResponseBodyTooLarge) {
			writeChatCompletionsError(c, http.StatusBadGateway, "api_error", "Failed to read upstream response")
		}
		return nil, fmt.Errorf("read upstream body: %w", err)
	}

	observer := upstreamResponseModelObserverFromContext(c)
	if observer == nil {
		observer = beginUpstreamResponseModelObservation(c)
	}
	observer.ObserveOpenAI(respBody, strings.TrimSpace(gjson.GetBytes(respBody, "type").String()))

	var usage OpenAIUsage
	if parsedUsage, ok := extractOpenAIUsageFromJSONBytes(respBody); ok {
		usage = parsedUsage
	}

	respBody = applyRawChatCompletionsReasoningCompatResponse(account, upstreamModel, respBody)
	var ccResp apicompat.ChatCompletionsResponse
	if err := json.Unmarshal(respBody, &ccResp); err != nil {
		writeChatCompletionsError(c, http.StatusBadGateway, "upstream_error", "Failed to parse upstream response")
		return nil, fmt.Errorf("parse non-streaming chat completion for sse synthesis: %w", err)
	}

	ms := int(time.Since(startTime).Milliseconds())
	firstTokenMs := &ms

	writeStreamHeaders := s.newStreamHeaderWriter(c, resp.Header)
	clientDisconnected := false
	chunks := chatCompletionsResponseToStreamChunks(&ccResp, originalModel)
	writeStreamHeaders()
	for _, chunk := range chunks {
		sse, merr := apicompat.ChatChunkToSSE(*chunk)
		if merr != nil {
			logger.L().Warn("openai chat_completions raw: failed to marshal synthesized chunk",
				zap.Error(merr),
				zap.String("request_id", requestID),
			)
			continue
		}
		if _, werr := fmt.Fprint(c.Writer, sse); werr != nil {
			clientDisconnected = true
			break
		}
	}
	if !clientDisconnected {
		if _, werr := fmt.Fprint(c.Writer, "data: [DONE]\n\n"); werr != nil {
			clientDisconnected = true
		}
	}
	if !clientDisconnected {
		c.Writer.Flush()
	}

	return &OpenAIForwardResult{
		RequestID:                     requestID,
		UpstreamHeaders:               resp.Header,
		Usage:                         usage,
		Model:                         originalModel,
		BillingModel:                  billingModel,
		UpstreamModel:                 upstreamModel,
		UpstreamResponseModel:         observedUpstreamResponseModel(c),
		UpstreamResponseModelConflict: observedUpstreamResponseModelConflict(c),
		UpstreamResponseServiceTier:   observedUpstreamResponseServiceTier(c),
		ReasoningEffort:               reasoningEffort,
		ServiceTier:                   resolvedOpenAIUpstreamServiceTier(c, serviceTier),
		Stream:                        true,
		Duration:                      time.Since(startTime),
		FirstTokenMs:                  firstTokenMs,
	}, nil
}

// synthesizeResponsesSSEFromNonStreamingChat 读取上游非流式 Chat Completions JSON 响应，
// 复用现有 Chat→Responses 流式状态机合成为标准 Responses SSE 流发回客户端。
func (s *OpenAIGatewayService) synthesizeResponsesSSEFromNonStreamingChat(
	c *gin.Context,
	resp *http.Response,
	account *Account,
	originalModel string,
	customTools map[string]bool,
	functionTools map[string]bool,
	toolSearch bool,
	namespaceTools map[string]apicompat.NamespacedToolName,
	billingModel string,
	upstreamModel string,
	reasoningEffort *string,
	serviceTier *string,
	startTime time.Time,
) (*OpenAIForwardResult, error) {
	requestID := resp.Header.Get("x-request-id")
	ccResp, usage, err := s.readCCUpstreamJSONResponse(c, resp, account, upstreamModel, writeOpenAIResponsesFallbackError)
	if err != nil {
		return nil, err
	}

	ms := int(time.Since(startTime).Milliseconds())
	firstTokenMs := &ms

	writeStreamHeaders := s.newStreamHeaderWriter(c, resp.Header)
	state := apicompat.NewChatCompletionsToResponsesStreamState(originalModel)
	state.CustomTools = customTools
	state.FunctionTools = functionTools
	state.ToolSearchDeclared = toolSearch
	state.NamespaceTools = namespaceTools
	clientDisconnected := false

	writeEvents := func(events []apicompat.ResponsesStreamEvent) {
		if clientDisconnected || len(events) == 0 {
			return
		}
		writeStreamHeaders()
		for _, event := range events {
			sse, merr := apicompat.ResponsesEventToSSE(event)
			if merr != nil {
				logger.L().Warn("openai responses chat fallback: failed to marshal synthesized stream event",
					zap.Error(merr),
					zap.String("request_id", requestID),
				)
				continue
			}
			if _, werr := fmt.Fprint(c.Writer, sse); werr != nil {
				clientDisconnected = true
				return
			}
		}
		c.Writer.Flush()
	}

	for _, chunk := range chatCompletionsResponseToStreamChunks(ccResp, originalModel) {
		events := apicompat.ChatCompletionsChunkToResponsesEvents(chunk, state)
		s.cacheReasoningItemsFromEvents(events)
		writeEvents(events)
	}
	if err := state.ValidateToolCallArguments(); err != nil {
		return &OpenAIForwardResult{
			RequestID:                     requestID,
			UpstreamHeaders:               resp.Header,
			Usage:                         usage,
			Model:                         originalModel,
			BillingModel:                  billingModel,
			UpstreamModel:                 upstreamModel,
			ReasoningEffort:               reasoningEffort,
			UpstreamResponseModel:         observedUpstreamResponseModel(c),
			UpstreamResponseModelConflict: observedUpstreamResponseModelConflict(c),
			UpstreamResponseServiceTier:   observedUpstreamResponseServiceTier(c),
			ServiceTier:                   resolvedOpenAIUpstreamServiceTier(c, serviceTier),
			Stream:                        true,
			Duration:                      time.Since(startTime),
			FirstTokenMs:                  firstTokenMs,
		}, fmt.Errorf("invalid tool call arguments from upstream: %w", err)
	}

	finalEvents := apicompat.FinalizeChatCompletionsResponsesStream(state)
	s.cacheReasoningItemsFromEvents(finalEvents)
	writeEvents(finalEvents)
	if !clientDisconnected {
		writeStreamHeaders()
		if _, werr := fmt.Fprint(c.Writer, "data: [DONE]\n\n"); werr != nil {
			clientDisconnected = true
		}
		if !clientDisconnected {
			c.Writer.Flush()
		}
	}

	return &OpenAIForwardResult{
		RequestID:                     requestID,
		UpstreamHeaders:               resp.Header,
		Usage:                         usage,
		Model:                         originalModel,
		BillingModel:                  billingModel,
		UpstreamModel:                 upstreamModel,
		ReasoningEffort:               reasoningEffort,
		UpstreamResponseModel:         observedUpstreamResponseModel(c),
		UpstreamResponseModelConflict: observedUpstreamResponseModelConflict(c),
		UpstreamResponseServiceTier:   observedUpstreamResponseServiceTier(c),
		ServiceTier:                   resolvedOpenAIUpstreamServiceTier(c, serviceTier),
		Stream:                        true,
		Duration:                      time.Since(startTime),
		FirstTokenMs:                  firstTokenMs,
	}, nil
}

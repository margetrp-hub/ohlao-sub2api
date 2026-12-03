package service

import (
	"context"
	"fmt"
	"sync"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/tidwall/gjson"
)

type openAIResponsesToolsContextKey struct{}

type openAIResponsesToolRoutingState struct {
	hasTools      bool
	mu            sync.Mutex
	rejectedModel string
}

// WithOpenAIResponsesToolRequirements carries tool use through every selection,
// sticky reuse, failover and fresh-account recheck. The model is resolved per
// account so aliases cannot bypass the native Responses requirement.
func WithOpenAIResponsesToolRequirements(ctx context.Context, body []byte) context.Context {
	hasTools := len(gjson.GetBytes(body, "tools").Array()) > 0
	if !hasTools {
		gjson.GetBytes(body, "input").ForEach(func(_, item gjson.Result) bool {
			switch item.Get("type").String() {
			case "additional_tools", "tool_search_output":
				hasTools = len(item.Get("tools").Array()) > 0
			case "function_call", "function_call_output", "custom_tool_call", "custom_tool_call_output", "tool_search_call":
				hasTools = true
			}
			return !hasTools
		})
	}
	return context.WithValue(ctx, openAIResponsesToolsContextKey{}, &openAIResponsesToolRoutingState{hasTools: hasTools})
}

func openAIAccountSupportsResponsesTools(ctx context.Context, account *Account, model string, requireCompact bool) bool {
	state, _ := ctx.Value(openAIResponsesToolsContextKey{}).(*openAIResponsesToolRoutingState)
	if state == nil || !state.hasTools || account == nil || !account.IsOpenAI() {
		return true
	}
	upstreamModel := resolveOpenAIAccountUpstreamModelForRequest(account, model, requireCompact)
	if !openai.RequiresResponsesForToolCalls(upstreamModel) ||
		account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityResponses) {
		return true
	}
	state.mu.Lock()
	if state.rejectedModel == "" {
		state.rejectedModel = normalizeKnownOpenAICodexModel(upstreamModel)
	}
	state.mu.Unlock()
	return false
}

// OpenAIResponsesToolsUnsupportedMessage returns a client-facing error when
// tool-carrying /v1/responses requests cannot run because candidate accounts
// only support Chat Completions.
func OpenAIResponsesToolsUnsupportedMessage(ctx context.Context) (string, bool) {
	state, _ := ctx.Value(openAIResponsesToolsContextKey{}).(*openAIResponsesToolRoutingState)
	if state == nil {
		return "", false
	}
	state.mu.Lock()
	model := state.rejectedModel
	state.mu.Unlock()
	if model == "" {
		return "", false
	}
	return fmt.Sprintf("%s requires Responses for tool calls; this account only supports Chat Completions", model), true
}

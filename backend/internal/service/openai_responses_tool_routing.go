package service

import (
	"context"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/tidwall/gjson"
)

type openAIResponsesToolsContextKey struct{}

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
	return context.WithValue(ctx, openAIResponsesToolsContextKey{}, hasTools)
}

func openAIAccountSupportsResponsesTools(ctx context.Context, account *Account, model string, requireCompact bool) bool {
	hasTools, _ := ctx.Value(openAIResponsesToolsContextKey{}).(bool)
	if !hasTools || account == nil || !account.IsOpenAI() {
		return true
	}
	upstreamModel := resolveOpenAIAccountUpstreamModelForRequest(account, model, requireCompact)
	return !openai.RequiresResponsesForToolCalls(upstreamModel) ||
		account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityResponses)
}

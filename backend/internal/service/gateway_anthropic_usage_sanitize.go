package service

import (
	"bytes"
	"strings"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

var (
	anthropicUsageKeyBytes             = []byte(`"usage"`)
	anthropicUsageTriggerBillingUsage  = []byte(`"billing_usage"`)
	anthropicUsageTriggerClaudeCache   = []byte(`"claude_cache_creation_`)
	anthropicUsageTriggerUsageSemantic = []byte(`"usage_semantic"`)
	anthropicUsageTriggerUsageSource   = []byte(`"usage_source"`)
	anthropicUsageStripDirectKeys      = []string{
		"billing_usage",
		"usage_semantic",
		"usage_source",
		"claude_cache_creation_5_m_tokens",
		"claude_cache_creation_1_h_tokens",
	}
)

func anthropicUsagePayloadMayNeedSanitization(payload []byte) bool {
	if len(payload) == 0 || !bytes.Contains(payload, anthropicUsageKeyBytes) {
		return false
	}
	return bytes.Contains(payload, anthropicUsageTriggerBillingUsage) ||
		bytes.Contains(payload, anthropicUsageTriggerClaudeCache) ||
		bytes.Contains(payload, anthropicUsageTriggerUsageSemantic) ||
		bytes.Contains(payload, anthropicUsageTriggerUsageSource)
}

func isAnthropicUsageStripKey(key string) bool {
	switch key {
	case "billing_usage", "usage_semantic", "usage_source":
		return true
	default:
		return strings.HasPrefix(key, "claude_cache_creation_")
	}
}

func stripLeakedAnthropicUsagePath(body []byte, usagePath string) ([]byte, bool) {
	usageRes := gjson.GetBytes(body, usagePath)
	if !usageRes.Exists() || !usageRes.IsObject() {
		return body, false
	}
	var toDelete []string
	usageRes.ForEach(func(k, _ gjson.Result) bool {
		if isAnthropicUsageStripKey(k.String()) {
			toDelete = append(toDelete, k.String())
		}
		return true
	})
	if len(toDelete) == 0 {
		return body, false
	}
	out := body
	changed := false
	for _, key := range toDelete {
		next, err := sjson.DeleteBytes(out, usagePath+"."+key)
		if err == nil {
			out = next
			changed = true
		}
	}
	return out, changed
}

// sanitizeAnthropicMessagesUsageJSON strips leaked upstream relay-internal usage
// fields (billing_usage, usage_semantic, usage_source, claude_cache_creation_*)
// from non-streaming Anthropic /v1/messages JSON responses. Clean payloads return
// untouched with zero allocations.
func sanitizeAnthropicMessagesUsageJSON(body []byte) []byte {
	if !anthropicUsagePayloadMayNeedSanitization(body) || !gjson.ValidBytes(body) {
		return body
	}
	topType := gjson.GetBytes(body, "type").String()
	topObj := gjson.GetBytes(body, "object").String()
	if topType == "error" || strings.HasPrefix(topType, "response.") || topObj == "response" {
		return body
	}
	out, changed := stripLeakedAnthropicUsagePath(body, "usage")
	if !changed {
		return body
	}
	return out
}

// sanitizeAnthropicMessagesUsageSSEData strips leaked upstream relay-internal
// usage fields from a single Anthropic /v1/messages SSE JSON event payload
// (message_start -> message.usage, message_delta -> usage).
func sanitizeAnthropicMessagesUsageSSEData(data []byte) []byte {
	if !anthropicUsagePayloadMayNeedSanitization(data) || !gjson.ValidBytes(data) {
		return data
	}
	topType := gjson.GetBytes(data, "type").String()
	switch topType {
	case "message_start":
		out, changed := stripLeakedAnthropicUsagePath(data, "message.usage")
		if changed {
			return out
		}
		return data
	case "message_delta":
		out, changed := stripLeakedAnthropicUsagePath(data, "usage")
		if changed {
			return out
		}
		return data
	default:
		return data
	}
}

// sanitizeAnthropicMessagesUsageSSELine strips leaked relay usage fields from a
// single Anthropic SSE `data:` line while preserving its exact prefix/spacing.
func sanitizeAnthropicMessagesUsageSSELine(line string) string {
	payload, ok := extractAnthropicSSEDataLine(line)
	if !ok {
		return line
	}
	trimmed := strings.TrimSpace(payload)
	if trimmed == "" || trimmed == "[DONE]" {
		return line
	}
	raw := []byte(payload)
	if !anthropicUsagePayloadMayNeedSanitization(raw) {
		return line
	}
	sanitized := sanitizeAnthropicMessagesUsageSSEData(raw)
	if bytes.Equal(sanitized, raw) {
		return line
	}
	prefixLen := len(line) - len(payload)
	if prefixLen < 0 {
		return line
	}
	return line[:prefixLen] + string(sanitized)
}

// sanitizeAnthropicMessagesUsageSSEBlock strips leaked relay usage fields from
// a formatted multi-line SSE block (e.g. "event: ...\ndata: {...}\n\n").
func sanitizeAnthropicMessagesUsageSSEBlock(block string) string {
	if !anthropicUsagePayloadMayNeedSanitization([]byte(block)) {
		return block
	}
	lines := strings.Split(block, "\n")
	changed := false
	for i, line := range lines {
		if strings.HasPrefix(line, "data:") {
			next := sanitizeAnthropicMessagesUsageSSELine(line)
			if next != line {
				lines[i] = next
				changed = true
			}
		}
	}
	if !changed {
		return block
	}
	return strings.Join(lines, "\n")
}

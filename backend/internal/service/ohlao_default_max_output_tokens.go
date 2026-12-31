package service

import (
	"encoding/json"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
	"go.uber.org/zap"
)

// DefaultMaxOutputTokensExtraKey 是账号 extra 中的可选配置键，用于控制
// API-Key 账号在客户端未指定输出上限时注入的默认最大输出 token 数：
//   - 未配置：使用平台默认值（Grok/Gemini 均为 32768）
//   - 正整数：覆盖平台默认值
//   - 0 或负数：显式禁用该账号的默认输出上限注入
const DefaultMaxOutputTokensExtraKey = "default_max_output_tokens"

const (
	// defaultGrokAPIKeyMaxOutputTokens 在客户端未传 max_output_tokens / max_tokens 时，
	// 为 Grok API-Key 中转账号补齐默认输出上限，防止 grok-4.7 陷入死循环持续生成 40+ 分钟
	// 超出本地 300s drain 窗口导致上游高额计费而本地未扣费。
	// 按实测 ~180-210 tok/s 估算，32768 tokens 约 160-180s 内自然完结。
	defaultGrokAPIKeyMaxOutputTokens int64 = 32768

	// defaultGeminiAPIKeyMaxOutputTokens 为 Gemini API-Key 中转账号补齐默认
	// generationConfig.maxOutputTokens，防止长思考请求越过 360s 墙导致中转倒挂。
	defaultGeminiAPIKeyMaxOutputTokens int64 = 32768
)

// resolveDefaultMaxOutputTokens 解析账号生效的默认输出上限。
// 仅对 API-Key 账号生效（OAuth / SetupToken / Vertex ServiceAccount 一律返回 0）。
func resolveDefaultMaxOutputTokens(account *Account, fallback int64) int64 {
	if account == nil || account.Type != AccountTypeAPIKey || fallback <= 0 {
		return 0
	}
	if account.Extra == nil {
		return fallback
	}
	value, ok := account.Extra[DefaultMaxOutputTokensExtraKey]
	if !ok {
		return fallback
	}
	switch number := value.(type) {
	case float64:
		if number <= 0 {
			return 0
		}
		return int64(number)
	case int64:
		if number <= 0 {
			return 0
		}
		return number
	case int:
		if number <= 0 {
			return 0
		}
		return int64(number)
	case json.Number:
		parsed, err := number.Int64()
		if err != nil {
			return fallback
		}
		if parsed <= 0 {
			return 0
		}
		return parsed
	default:
		return fallback
	}
}

func hasNonNullJSONField(body []byte, path string) bool {
	res := gjson.GetBytes(body, path)
	return res.Exists() && res.Type != gjson.Null
}

func isValidJSONObject(body []byte) bool {
	if len(body) == 0 || !gjson.ValidBytes(body) {
		return false
	}
	return gjson.ParseBytes(body).IsObject()
}

// applyDefaultGrokResponsesMaxOutputTokens 为 Grok API-Key 账号的 /v1/responses 出站请求
// 在客户端未指定 max_output_tokens（缺失或 null）时补齐默认上限；永不覆盖客户端显式传值，
// 且不触碰 Grok OAuth 及 OpenAI/Codex 等其他平台。
func applyDefaultGrokResponsesMaxOutputTokens(account *Account, body []byte) []byte {
	if account == nil || account.Platform != PlatformGrok {
		return body
	}
	limit := resolveDefaultMaxOutputTokens(account, defaultGrokAPIKeyMaxOutputTokens)
	if limit <= 0 || !isValidJSONObject(body) {
		return body
	}
	if hasNonNullJSONField(body, "max_output_tokens") {
		return body
	}
	out, err := sjson.SetBytes(body, "max_output_tokens", limit)
	if err != nil {
		return body
	}
	logger.L().Debug("grok responses: injected default max_output_tokens for api-key account",
		zap.Int64("account_id", account.ID),
		zap.Int64("default_max_output_tokens", limit),
	)
	return out
}

// applyDefaultGrokChatMaxTokens 为 Grok API-Key 账号的 raw /v1/chat/completions 出站请求
// 在客户端未指定 max_tokens 与 max_completion_tokens 时补齐默认 max_tokens。
func applyDefaultGrokChatMaxTokens(account *Account, body []byte) []byte {
	if account == nil || account.Platform != PlatformGrok {
		return body
	}
	limit := resolveDefaultMaxOutputTokens(account, defaultGrokAPIKeyMaxOutputTokens)
	if limit <= 0 || !isValidJSONObject(body) {
		return body
	}
	if hasNonNullJSONField(body, "max_tokens") || hasNonNullJSONField(body, "max_completion_tokens") {
		return body
	}
	out, err := sjson.SetBytes(body, "max_tokens", limit)
	if err != nil {
		return body
	}
	logger.L().Debug("grok chat_completions: injected default max_tokens for api-key account",
		zap.Int64("account_id", account.ID),
		zap.Int64("default_max_output_tokens", limit),
	)
	return out
}

// applyDefaultGeminiMaxOutputTokens 为 Gemini API-Key 账号的 generateContent /
// streamGenerateContent 出站请求在客户端未指定 maxOutputTokens 时补齐默认上限。
// 自动跳过 countTokens 等非生成动作及生图请求，并沿用客户端既有的 camelCase /
// snake_case 配置键风格以避免同时出现 generationConfig 与 generation_config 导致 400。
func applyDefaultGeminiMaxOutputTokens(account *Account, action, mappedModel string, body []byte) []byte {
	if account == nil || account.Platform != PlatformGemini {
		return body
	}
	if action != "generateContent" && action != "streamGenerateContent" {
		return body
	}
	limit := resolveDefaultMaxOutputTokens(account, defaultGeminiAPIKeyMaxOutputTokens)
	if limit <= 0 || !isValidJSONObject(body) {
		return body
	}
	if isGeminiImageGenerationIntent(body, mappedModel) {
		return body
	}
	if hasNonNullJSONField(body, "generationConfig.maxOutputTokens") ||
		hasNonNullJSONField(body, "generationConfig.max_output_tokens") ||
		hasNonNullJSONField(body, "generation_config.maxOutputTokens") ||
		hasNonNullJSONField(body, "generation_config.max_output_tokens") {
		return body
	}

	targetPath := "generationConfig.maxOutputTokens"
	if gjson.GetBytes(body, "generation_config").IsObject() && !gjson.GetBytes(body, "generationConfig").Exists() {
		targetPath = "generation_config.max_output_tokens"
	}
	out, err := sjson.SetBytes(body, targetPath, limit)
	if err != nil {
		return body
	}
	logger.L().Debug("gemini generateContent: injected default maxOutputTokens for api-key account",
		zap.Int64("account_id", account.ID),
		zap.String("field", targetPath),
		zap.Int64("default_max_output_tokens", limit),
	)
	return out
}

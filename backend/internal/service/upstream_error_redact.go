package service

import (
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"
)

const maxClientUpstreamErrorBytes = 512

// A relay can include routing metadata in text or nested JSON errors. Keep
// the complete diagnostic in ops, but don't echo an account trail to clients.
var upstreamRoutingDiagnostic = regexp.MustCompile(`(?i)\b(?:(?:(?:upstream|previous|selected|bound|from|to|sticky)[_ -]?)?account[_ -]?(?:ids?|name)|(?:account[_ -]?)?switch[_ -]?count|attempt[_ -]?accounts|scheduling[_ -]?trace|upstream[_ -]?errors|sticky[_ -]?(?:hit|reason))\b["'\s]*[:=#]|\baccount\s*#\s*[0-9]+|(?:上游账号|上游账户|切换账号|换号)[：:#\s]*[0-9]+`)

func hideUpstreamRoutingDiagnostic(raw, fallback string) string {
	if upstreamRoutingDiagnostic.MatchString(raw) {
		return fallback
	}
	return raw
}

var allowedPublicUpstreamDocHosts = map[string]struct{}{
	"platform.openai.com":  {},
	"help.openai.com":      {},
	"status.openai.com":    {},
	"api.openai.com":       {},
	"docs.anthropic.com":   {},
	"platform.claude.com":  {},
	"docs.claude.com":      {},
	"status.anthropic.com": {},
	"api.anthropic.com":    {},
	"ai.google.dev":        {},
	"cloud.google.com":     {},
	"docs.x.ai":            {},
}

var (
	upstreamURLPattern       = regexp.MustCompile(`(?i)(?:https?|wss?)://[^\s"'<>\]\)]+`)
	upstreamIPPortPattern    = regexp.MustCompile(`\b(?:\d{1,3}\.){3}\d{1,3}:\d{1,5}\b`)
	upstreamBearerPattern    = regexp.MustCompile(`(?i)\bBearer\s+[A-Za-z0-9._\-]{12,}`)
	upstreamOpenAIKeyPattern = regexp.MustCompile(`\bsk-[A-Za-z0-9_\-]{12,}\b`)
	upstreamGoogleKeyPattern = regexp.MustCompile(`\bAIza[A-Za-z0-9_\-]{16,}\b`)
)

// RedactUpstreamErrorForClient 对返回给下游客户端的上游报错进行深度脱敏：
//   - 保留官方供应商文档域名 URL（如 platform.claude.com / docs.anthropic.com / platform.openai.com）
//   - 抹除第三方/内部中转站域名 URL 为 [redacted-url]
//   - 抹除裸 IPv4:port 与疑似凭据（sk-..., AIza..., Bearer ...）为 [redacted]
//   - 不误伤 JSON 字段路径（如 messages.0.foo_unknown_field / tools.1.input_schema）
func RedactUpstreamErrorForClient(message string) string {
	trimmed := strings.TrimSpace(message)
	if trimmed == "" {
		return ""
	}
	cleaned := SanitizeUpstreamErrorMessage(hideUpstreamRoutingDiagnostic(trimmed, "Upstream request failed"))

	cleaned = upstreamURLPattern.ReplaceAllStringFunc(cleaned, func(raw string) string {
		trimmedURL := strings.TrimRight(raw, ".,;:!?")
		suffix := raw[len(trimmedURL):]
		parsed, err := url.Parse(trimmedURL)
		if err != nil || parsed.Host == "" {
			return "[redacted-url]" + suffix
		}
		host := strings.ToLower(parsed.Hostname())
		if _, ok := allowedPublicUpstreamDocHosts[host]; ok {
			return raw
		}
		return "[redacted-url]" + suffix
	})

	cleaned = upstreamIPPortPattern.ReplaceAllString(cleaned, "[redacted]")
	cleaned = upstreamBearerPattern.ReplaceAllString(cleaned, "Bearer [redacted]")
	cleaned = upstreamOpenAIKeyPattern.ReplaceAllString(cleaned, "[redacted]")
	cleaned = upstreamGoogleKeyPattern.ReplaceAllString(cleaned, "[redacted]")
	return cleaned
}

// IsSensitiveUpstreamFinancialOrCredentialError 判断错误是否涉及上游认证凭据或财务余额隐私
// （此类错误即使命中兜底或透传也绝不应直接暴露上游余额或认证失败细节给下游）。
func IsSensitiveUpstreamFinancialOrCredentialError(statusCode int, body []byte, msg string) bool {
	if statusCode == 401 || statusCode == 403 {
		return true
	}
	combined := strings.ToLower(msg)
	if len(body) > 0 {
		if combined != "" {
			combined += "\n"
		}
		combined += strings.ToLower(string(body))
	}
	if combined == "" {
		return false
	}
	for _, needle := range []string{
		"insufficient_quota",
		"insufficient quota",
		"credit balance is too low",
		"account balance",
		"billing hard limit",
		"payment required",
		"exceeded your current quota",
		"invalid_api_key",
		"invalid api key",
		"incorrect api key",
		"余额不足",
		"额度不足",
		"欠费",
	} {
		if strings.Contains(combined, needle) {
			return true
		}
	}
	return false
}

// TruncateSafeUpstreamMessage 按最大字节数安全截断消息（保证不截断 UTF-8 多字节字符）。
func TruncateSafeUpstreamMessage(msg string, maxBytes int) string {
	msg = strings.TrimSpace(msg)
	if maxBytes <= 0 || len(msg) <= maxBytes {
		return msg
	}
	if maxBytes <= 3 {
		return msg[:maxBytes]
	}
	cut := maxBytes - 3
	for cut > 0 && !utf8.RuneStart(msg[cut]) {
		cut--
	}
	return strings.TrimSpace(msg[:cut]) + "..."
}

// FormatSafeClientUpstreamMessage 对透传给客户端的上游错误做脱敏与长度收敛。
func FormatSafeClientUpstreamMessage(msg string) string {
	return TruncateSafeUpstreamMessage(RedactUpstreamErrorForClient(msg), maxClientUpstreamErrorBytes)
}

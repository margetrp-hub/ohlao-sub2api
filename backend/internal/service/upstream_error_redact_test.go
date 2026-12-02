package service

import (
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRedactUpstreamErrorForClient(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		wantCont []string
		wantNot  []string
	}{
		{
			name:     "保留官方Claude和OpenAI文档URL并打码第三方中转域名",
			input:    `See https://docs.claude.com/en/api/errors and https://platform.claude.com/docs/intro and https://relay.secret-pool.internal/v1/messages?key=abc`,
			wantCont: []string{"https://docs.claude.com/en/api/errors", "https://platform.claude.com/docs/intro", "[redacted-url]"},
			wantNot:  []string{"relay.secret-pool.internal"},
		},
		{
			name:     "隐藏内网IP端口与凭据且绝不误伤JSON字段路径",
			input:    `messages.0.foo_unknown_field and tools.2.input_schema failed via 10.0.8.12:8080 auth Bearer eyJhbGciOiJIUzI1NiJ9.abcdefg key sk-proj-1234567890abcdef and AIzaSyA1234567890abcdefg`,
			wantCont: []string{"messages.0.foo_unknown_field", "tools.2.input_schema", "[redacted]"},
			wantNot:  []string{"10.0.8.12:8080", "eyJhbGciOiJIUzI1NiJ9", "sk-proj-1234567890abcdef", "AIzaSyA1234567890abcdefg"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := RedactUpstreamErrorForClient(tt.input)
			for _, c := range tt.wantCont {
				require.Contains(t, got, c)
			}
			for _, n := range tt.wantNot {
				require.NotContains(t, got, n)
			}
		})
	}
}

func TestIsSensitiveUpstreamFinancialOrCredentialError(t *testing.T) {
	require.True(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusUnauthorized, nil, ""))
	require.True(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusForbidden, nil, ""))
	require.True(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusBadGateway, []byte(`{"error":{"message":"Your credit balance is too low to access the Anthropic API."}}`), ""))
	require.True(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusTooManyRequests, nil, "You exceeded your current quota, please check your plan"))
	require.True(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusBadGateway, nil, "上游渠道余额不足，请联系管理员"))

	require.False(t, IsSensitiveUpstreamFinancialOrCredentialError(http.StatusBadRequest, []byte(`{"error":{"message":"messages.0.content: invalid block"}}`), "messages.0.content: invalid block"))
}

func TestFormatSafeClientUpstreamMessageTruncatesUTF8Safely(t *testing.T) {
	long := strings.Repeat("中文", 300)
	got := FormatSafeClientUpstreamMessage(long)
	require.LessOrEqual(t, len(got), maxClientUpstreamErrorBytes)
	require.True(t, strings.HasSuffix(got, "..."))
}

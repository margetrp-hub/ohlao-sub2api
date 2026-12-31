//go:build unit

package service

import (
	"context"
	"encoding/json"
	"io"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestApplyDefaultGrokResponsesMaxOutputTokens(t *testing.T) {
	t.Parallel()

	t.Run("injects default for Grok API-Key when omitted", func(t *testing.T) {
		account := &Account{ID: 6123, Platform: PlatformGrok, Type: AccountTypeAPIKey}
		out := applyDefaultGrokResponsesMaxOutputTokens(account, []byte(`{"model":"grok-4.7","input":"hi","stream":true}`))
		require.Equal(t, int64(32768), gjson.GetBytes(out, "max_output_tokens").Int())
		require.Equal(t, "grok-4.7", gjson.GetBytes(out, "model").String())
	})

	t.Run("injects default when max_output_tokens is null", func(t *testing.T) {
		account := &Account{ID: 6123, Platform: PlatformGrok, Type: AccountTypeAPIKey}
		out := applyDefaultGrokResponsesMaxOutputTokens(account, []byte(`{"model":"grok-4.7","max_output_tokens":null}`))
		require.Equal(t, int64(32768), gjson.GetBytes(out, "max_output_tokens").Int())
	})

	t.Run("preserves client supplied max_output_tokens", func(t *testing.T) {
		account := &Account{ID: 6123, Platform: PlatformGrok, Type: AccountTypeAPIKey}
		in := []byte(`{"model":"grok-4.7","max_output_tokens":64000}`)
		out := applyDefaultGrokResponsesMaxOutputTokens(account, in)
		require.Equal(t, string(in), string(out))
	})

	t.Run("honors account extra override and zero disable", func(t *testing.T) {
		overrideAcc := &Account{
			ID:       5806,
			Platform: PlatformGrok,
			Type:     AccountTypeAPIKey,
			Extra:    map[string]any{DefaultMaxOutputTokensExtraKey: float64(16384)},
		}
		out := applyDefaultGrokResponsesMaxOutputTokens(overrideAcc, []byte(`{"model":"grok-4.7"}`))
		require.Equal(t, int64(16384), gjson.GetBytes(out, "max_output_tokens").Int())

		jsonNumAcc := &Account{
			ID:       5807,
			Platform: PlatformGrok,
			Type:     AccountTypeAPIKey,
			Extra:    map[string]any{DefaultMaxOutputTokensExtraKey: json.Number("24576")},
		}
		out = applyDefaultGrokResponsesMaxOutputTokens(jsonNumAcc, []byte(`{"model":"grok-4.7"}`))
		require.Equal(t, int64(24576), gjson.GetBytes(out, "max_output_tokens").Int())

		disabledAcc := &Account{
			ID:       5808,
			Platform: PlatformGrok,
			Type:     AccountTypeAPIKey,
			Extra:    map[string]any{DefaultMaxOutputTokensExtraKey: 0},
		}
		in := []byte(`{"model":"grok-4.7"}`)
		out = applyDefaultGrokResponsesMaxOutputTokens(disabledAcc, in)
		require.False(t, gjson.GetBytes(out, "max_output_tokens").Exists())
	})

	t.Run("skips Grok OAuth and OpenAI API-Key accounts", func(t *testing.T) {
		oauthAcc := &Account{ID: 100, Platform: PlatformGrok, Type: AccountTypeOAuth}
		out := applyDefaultGrokResponsesMaxOutputTokens(oauthAcc, []byte(`{"model":"grok-4.7"}`))
		require.False(t, gjson.GetBytes(out, "max_output_tokens").Exists())

		openaiAcc := &Account{ID: 101, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
		out = applyDefaultGrokResponsesMaxOutputTokens(openaiAcc, []byte(`{"model":"gpt-5"}`))
		require.False(t, gjson.GetBytes(out, "max_output_tokens").Exists())
	})

	t.Run("wired into buildGrokResponsesRequest for API-Key only", func(t *testing.T) {
		apiKeyAcc := &Account{
			ID:          5806,
			Platform:    PlatformGrok,
			Type:        AccountTypeAPIKey,
			Credentials: map[string]any{"base_url": "https://relay.example.test/v1"},
		}
		req, err := buildGrokResponsesRequest(context.Background(), nil, apiKeyAcc, []byte(`{"model":"grok-4.7"}`), "k", "", nil)
		require.NoError(t, err)
		sent, err := io.ReadAll(req.Body)
		require.NoError(t, err)
		require.Equal(t, int64(32768), gjson.GetBytes(sent, "max_output_tokens").Int())

		oauthAcc := &Account{
			ID:          5809,
			Platform:    PlatformGrok,
			Type:        AccountTypeOAuth,
			Credentials: map[string]any{"base_url": "https://cli-chat-proxy.grok.com/v1"},
		}
		reqOAuth, err := buildGrokResponsesRequest(context.Background(), nil, oauthAcc, []byte(`{"model":"grok-4.7"}`), "tok", "", nil)
		require.NoError(t, err)
		sentOAuth, err := io.ReadAll(reqOAuth.Body)
		require.NoError(t, err)
		require.False(t, gjson.GetBytes(sentOAuth, "max_output_tokens").Exists())
	})
}

func TestApplyDefaultGrokChatMaxTokens(t *testing.T) {
	t.Parallel()

	account := &Account{ID: 5806, Platform: PlatformGrok, Type: AccountTypeAPIKey}

	out := applyDefaultGrokChatMaxTokens(account, []byte(`{"model":"grok-4.7","messages":[{"role":"user","content":"hi"}]}`))
	require.Equal(t, int64(32768), gjson.GetBytes(out, "max_tokens").Int())

	withMaxTokens := []byte(`{"model":"grok-4.7","max_tokens":4096}`)
	require.Equal(t, string(withMaxTokens), string(applyDefaultGrokChatMaxTokens(account, withMaxTokens)))

	withMaxCompletion := []byte(`{"model":"grok-4.7","max_completion_tokens":8192}`)
	require.Equal(t, string(withMaxCompletion), string(applyDefaultGrokChatMaxTokens(account, withMaxCompletion)))

	openaiAcc := &Account{ID: 200, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	inOpenAI := []byte(`{"model":"gpt-5","messages":[]}`)
	require.Equal(t, string(inOpenAI), string(applyDefaultGrokChatMaxTokens(openaiAcc, inOpenAI)))
}

func TestApplyDefaultGeminiMaxOutputTokens(t *testing.T) {
	t.Parallel()

	account := &Account{ID: 6181, Platform: PlatformGemini, Type: AccountTypeAPIKey}

	t.Run("injects default for generateContent and streamGenerateContent", func(t *testing.T) {
		for _, action := range []string{"generateContent", "streamGenerateContent"} {
			out := applyDefaultGeminiMaxOutputTokens(account, action, "gemini-4-hydrogen", []byte(`{"contents":[{"role":"user","parts":[{"text":"hi"}]}]}`))
			require.Equal(t, int64(32768), gjson.GetBytes(out, "generationConfig.maxOutputTokens").Int())
		}
	})

	t.Run("merges into existing generationConfig without clobbering sibling fields", func(t *testing.T) {
		in := []byte(`{"contents":[],"generationConfig":{"temperature":0.5,"thinkingConfig":{"thinkingLevel":"high"}}}`)
		out := applyDefaultGeminiMaxOutputTokens(account, "streamGenerateContent", "gemini-4-hydrogen", in)
		require.Equal(t, int64(32768), gjson.GetBytes(out, "generationConfig.maxOutputTokens").Int())
		require.Equal(t, 0.5, gjson.GetBytes(out, "generationConfig.temperature").Float())
		require.Equal(t, "high", gjson.GetBytes(out, "generationConfig.thinkingConfig.thinkingLevel").String())
	})

	t.Run("uses snake_case when request already uses generation_config", func(t *testing.T) {
		in := []byte(`{"contents":[],"generation_config":{"temperature":0.3}}`)
		out := applyDefaultGeminiMaxOutputTokens(account, "generateContent", "gemini-4-hydrogen", in)
		require.Equal(t, int64(32768), gjson.GetBytes(out, "generation_config.max_output_tokens").Int())
		require.False(t, gjson.GetBytes(out, "generationConfig").Exists())
	})

	t.Run("preserves existing camelCase or snake_case cap", func(t *testing.T) {
		inCamel := []byte(`{"contents":[],"generationConfig":{"maxOutputTokens":65536}}`)
		require.Equal(t, string(inCamel), string(applyDefaultGeminiMaxOutputTokens(account, "generateContent", "gemini-4-hydrogen", inCamel)))

		inSnake := []byte(`{"contents":[],"generation_config":{"max_output_tokens":12000}}`)
		require.Equal(t, string(inSnake), string(applyDefaultGeminiMaxOutputTokens(account, "streamGenerateContent", "gemini-4-hydrogen", inSnake)))
	})

	t.Run("skips countTokens, image models, and IMAGE modality requests", func(t *testing.T) {
		in := []byte(`{"contents":[{"role":"user","parts":[{"text":"hi"}]}]}`)
		require.Equal(t, string(in), string(applyDefaultGeminiMaxOutputTokens(account, "countTokens", "gemini-4-hydrogen", in)))
		require.Equal(t, string(in), string(applyDefaultGeminiMaxOutputTokens(account, "generateContent", "gemini-2.5-flash-image", in)))

		inImageModality := []byte(`{"contents":[],"generationConfig":{"responseModalities":["TEXT","IMAGE"]}}`)
		require.Equal(t, string(inImageModality), string(applyDefaultGeminiMaxOutputTokens(account, "generateContent", "gemini-3.7-flash", inImageModality)))
	})

	t.Run("skips OAuth and ServiceAccount accounts and honors account extra disable", func(t *testing.T) {
		in := []byte(`{"contents":[]}`)
		oauthAcc := &Account{ID: 300, Platform: PlatformGemini, Type: AccountTypeOAuth}
		require.Equal(t, string(in), string(applyDefaultGeminiMaxOutputTokens(oauthAcc, "generateContent", "gemini-4-hydrogen", in)))

		vertexAcc := &Account{ID: 301, Platform: PlatformGemini, Type: AccountTypeServiceAccount}
		require.Equal(t, string(in), string(applyDefaultGeminiMaxOutputTokens(vertexAcc, "generateContent", "gemini-4-hydrogen", in)))

		disabledAcc := &Account{
			ID:       302,
			Platform: PlatformGemini,
			Type:     AccountTypeAPIKey,
			Extra:    map[string]any{DefaultMaxOutputTokensExtraKey: -1},
		}
		require.Equal(t, string(in), string(applyDefaultGeminiMaxOutputTokens(disabledAcc, "generateContent", "gemini-4-hydrogen", in)))
	})
}

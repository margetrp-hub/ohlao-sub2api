package service

import (
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestNormalizeDeepSeekResponsesRequestBody_RenamesDuplicateCallIDs(t *testing.T) {
	account := &Account{
		ID:       901,
		Platform: PlatformDeepseek,
		Type:     AccountTypeAPIKey,
		Credentials: map[string]any{
			"api_key":      "sk-test",
			"api_protocol": APIProtocolResponses,
		},
	}

	t.Run("duplicate call_ids are deterministically suffix-renamed with paired outputs", func(t *testing.T) {
		body := []byte(`{"model":"deepseek-chat","input":[` +
			`{"type":"function_call","id":"call_0","call_id":"call_0","name":"ls","arguments":"{}"},` +
			`{"type":"function_call","id":"call_0","call_id":"call_0","name":"pwd","arguments":"{\"a\":1}"},` +
			`{"type":"function_call_output","call_id":"call_0","output":"/a"},` +
			`{"type":"function_call_output","call_id":"call_0","output":"/b"},` +
			`{"type":"message","role":"user","content":"next"}]}`)

		out, err := normalizeDeepSeekResponsesRequestBody(account, body)
		require.NoError(t, err)
		require.Len(t, gjson.GetBytes(out, "input").Array(), 5)
		require.Equal(t, "call_0", gjson.GetBytes(out, "input.0.call_id").String())
		require.Equal(t, "call_0", gjson.GetBytes(out, "input.0.id").String())
		require.Equal(t, "call_0_dup2", gjson.GetBytes(out, "input.1.call_id").String())
		require.Equal(t, "call_0_dup2", gjson.GetBytes(out, "input.1.id").String())
		require.Equal(t, "call_0", gjson.GetBytes(out, "input.2.call_id").String())
		require.Equal(t, "call_0_dup2", gjson.GetBytes(out, "input.3.call_id").String())
		require.False(t, gjson.GetBytes(out, "store").Bool())
	})

	t.Run("unique call_ids remain unchanged", func(t *testing.T) {
		body := []byte(`{"model":"deepseek-chat","store":false,"input":[` +
			`{"type":"function_call","id":"call_1","call_id":"call_1","name":"ls","arguments":"{}"},` +
			`{"type":"function_call_output","call_id":"call_1","output":"/a"}]}`)

		out, err := normalizeDeepSeekResponsesRequestBody(account, body)
		require.NoError(t, err)
		require.Equal(t, "call_1", gjson.GetBytes(out, "input.0.call_id").String())
		require.Equal(t, "call_1", gjson.GetBytes(out, "input.1.call_id").String())
	})
}

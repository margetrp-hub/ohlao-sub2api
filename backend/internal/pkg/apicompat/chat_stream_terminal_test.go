// Adapted from kiss-kedaya/sub2api #1286 for the native Chat bridge.
package apicompat

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestChatStreamTerminalIdentity(t *testing.T) {
	for _, tc := range []struct {
		name   string
		chunks []string
		want   []string
	}{
		{"reasoning and tool", []string{
			`{"choices":[{"delta":{"reasoning_content":"plan"}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_a","function":{"name":"read","arguments":"{}"}}]}}]}`,
		}, []string{"reasoning", "function_call"}},
		{"sparse and reordered", []string{
			`{"choices":[{"delta":{"tool_calls":[{"index":8,"id":"call_a","function":{"name":"read","arguments":"{"}}]}}]}`,
			`{"choices":[{"delta":{"content":"progress"}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":2,"id":"call_b","function":{"name":"list","arguments":"{}"}}]}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":8,"function":{"arguments":"}"}}]},"finish_reason":"length"}]}`,
		}, []string{"function_call", "message", "function_call"}},
		{"sparse then indexless", []string{
			`{"choices":[{"delta":{"tool_calls":[{"index":1,"id":"call_a","function":{"name":"read","arguments":"{"}}]}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"function":{"arguments":"}"}}]}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"id":"call_b","function":{"name":"list","arguments":"{}"}}]}}]}`,
		}, []string{"function_call", "function_call"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			state := NewChatCompletionsToResponsesStreamState("model")
			events := feedChatChunks(t, state, tc.chunks)
			require.NoError(t, state.ValidateToolCallArguments())
			events = append(events, FinalizeChatCompletionsResponsesStream(state)...)
			require.Empty(t, FinalizeChatCompletionsResponsesStream(state))
			last := events[len(events)-1]
			require.NotNil(t, last.Response)
			output := last.Response.Output
			require.Len(t, output, len(tc.want))
			added, done := map[int]string{}, map[int]string{}
			for _, event := range events {
				switch event.Type {
				case "response.output_item.added":
					added[event.OutputIndex] = event.Item.ID
				case "response.output_item.done":
					done[event.OutputIndex] = event.Item.ID
				}
			}
			require.Len(t, added, len(tc.want))
			require.Equal(t, added, done)
			for i, kind := range tc.want {
				require.Equal(t, kind, output[i].Type)
				require.NotEmpty(t, added[i])
				require.Equal(t, added[i], output[i].ID)
				if kind == "function_call" {
					require.Equal(t, "{}", output[i].Arguments)
				}
			}
		})
	}
}

package apicompat

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRenameDuplicateResponsesCallIDs(t *testing.T) {
	t.Run("unique call_ids remain untouched", func(t *testing.T) {
		input := []any{
			map[string]any{"type": "function_call", "id": "call_1", "call_id": "call_1", "name": "ls"},
			map[string]any{"type": "function_call_output", "call_id": "call_1", "output": "ok"},
			map[string]any{"type": "function_call", "id": "call_2", "call_id": "call_2", "name": "pwd"},
			map[string]any{"type": "function_call_output", "call_id": "call_2", "output": "/tmp"},
		}
		got, changed := RenameDuplicateResponsesCallIDs(input)
		require.False(t, changed)
		require.Equal(t, input, got)
	})

	t.Run("duplicate calls and paired outputs receive deterministic _dup suffixes", func(t *testing.T) {
		input := []any{
			map[string]any{"type": "function_call", "id": "call_0", "call_id": "call_0", "arguments": "{}"},
			map[string]any{"type": "function_call", "id": "call_0", "call_id": "call_0", "arguments": `{"cmd":"pwd"}`},
			map[string]any{"type": "function_call_output", "call_id": "call_0", "output": "first"},
			map[string]any{"type": "function_call_output", "call_id": "call_0", "output": "second"},
			map[string]any{"type": "message", "role": "user", "content": "next"},
		}
		gotAny, changed := RenameDuplicateResponsesCallIDs(input)
		require.True(t, changed)
		got := gotAny.([]any)
		require.Len(t, got, 5)
		require.Equal(t, "call_0", got[0].(map[string]any)["call_id"])
		require.Equal(t, "call_0", got[0].(map[string]any)["id"])
		require.Equal(t, "call_0_dup2", got[1].(map[string]any)["call_id"])
		require.Equal(t, "call_0_dup2", got[1].(map[string]any)["id"])
		require.Equal(t, "call_0", got[2].(map[string]any)["call_id"])
		require.Equal(t, "call_0_dup2", got[3].(map[string]any)["call_id"])
		// Caller input was not mutated in place.
		require.Equal(t, "call_0", input[1].(map[string]any)["call_id"])
	})

	t.Run("avoids collision with pre-existing _dup2 id", func(t *testing.T) {
		input := []any{
			map[string]any{"type": "function_call", "id": "call_x", "call_id": "call_x"},
			map[string]any{"type": "function_call", "id": "call_x_dup2", "call_id": "call_x_dup2"},
			map[string]any{"type": "function_call", "id": "call_x", "call_id": "call_x"},
		}
		gotAny, changed := RenameDuplicateResponsesCallIDs(input)
		require.True(t, changed)
		got := gotAny.([]any)
		require.Equal(t, "call_x", got[0].(map[string]any)["call_id"])
		require.Equal(t, "call_x_dup2", got[1].(map[string]any)["call_id"])
		require.Equal(t, "call_x_dup3", got[2].(map[string]any)["call_id"])
	})
}

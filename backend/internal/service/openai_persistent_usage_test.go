//go:build unit

package service

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestGPT63PersistentUsageRepresentations(t *testing.T) {
	for _, tc := range []struct{ model, fields, want string }{
		{"gpt-6.3-astra", `"reasoning":{"effort":"disabled"}`, "persistent"},
		{"gpt-6.3-astra", `"reasoning_effort":"disabled"`, "persistent"},
		{"gpt-6.3-astra", `"reasoning":{"experimental":{"persistent":{}}}`, "persistent"},
		{"gpt-6.3-astra", `"reasoning":{"experimental":{"p\u0065rsistent":{"deadline":"24h"}}}`, "persistent"},
		{"gpt-6.3-astra", `"reasoning":{"effort":"low"},"input":[{"type":"configuration_update","reasoning":{"effort":"disabled"}}]`, "persistent"},
		{"gpt-6.3-astra", `"reasoning":{"effort":"disabled"},"input":[{"type":"configuration_update","reasoning":{"effort":"high"}}]`, "high"},
		{"gpt-6.3-astra", `"input":"persistent"`, ""},
		{"gpt-6.3-astra", `"reasoning":{"experimental":{"persistent":null}}`, ""},
		{"gpt-6.3-astra", `"reasoning":{"effort":"unknown"}`, ""},
		{"gpt-6.3-sol", `"reasoning":{"effort":"disabled"}`, "persistent"},
		{"gpt-6.3-sol", `"reasoning":{"experimental":{"persistent":{}}}`, "persistent"},
		{"gpt-6.2", `"reasoning":{"effort":"disabled"}`, ""},
		{"other", `"reasoning":{"experimental":{"persistent":{}}}`, ""},
	} {
		body := []byte(`{"model":"` + tc.model + `",` + tc.fields + `}`)
		original := string(body)
		var obj map[string]any
		require.NoError(t, json.Unmarshal(body, &obj))
		view := newOpenAIRequestView(body)
		for _, value := range []*string{CanonicalRequestedReasoningEffort(body, tc.model), CanonicalRequestedReasoningEffortWithFields(body, view.ReasoningEffort, view.ReasoningEffortTop, "", tc.model), CanonicalRequestedReasoningEffortFromReqBody(obj, tc.model), extractOpenAIReasoningEffortFromView(view, tc.model), extractOpenAIReasoningEffortFromBody(body, tc.model), extractOpenAIReasoningEffort(obj, tc.model)} {
			require.Equal(t, tc.want, optionalStringValue(value), original)
		}
		require.Equal(t, original, string(body))
	}
}

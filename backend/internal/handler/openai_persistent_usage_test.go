//go:build unit

package handler

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAIResponsesUsagePersistent(t *testing.T) {
	const model = "gpt-6.3-astra"
	for _, tc := range []struct{ name, fields, ceiling, wirePath, wireEffort, requested, forwarded string }{
		{"codex", `"reasoning":{"effort":"disabled"},"input":"hello"`, "", "reasoning.effort", "disabled", "persistent", "persistent"},
		{"explicit persistent", `"reasoning":{"experimental":{"persistent":{"deadline":"24h"}}},"input":"hello"`, "", "reasoning.experimental.persistent.deadline", "24h", "persistent", "persistent"},
		{"capped", `"reasoning":{"effort":"disabled"},"input":"hello"`, "high", "reasoning.effort", "high", "persistent", "high"},
		{"active turn", `"reasoning":{"effort":"low"},"input":[{"role":"user","content":"hello"},{"type":"configuration_update","reasoning":{"effort":"disabled"}}]`, "", "input.1.reasoning.effort", "disabled", "persistent", "persistent"},
		{"changed back", `"reasoning":{"effort":"disabled"},"input":[{"role":"user","content":"hello"},{"type":"configuration_update","reasoning":{"effort":"high"}}]`, "", "input.1.reasoning.effort", "high", "high", "high"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			wire, usage := captureResponsesEffortUsage(t, model, `{"model":"gpt-6.3-astra","service_tier":"priority",`+tc.fields+`}`, tc.ceiling, nil)
			require.Equal(t, tc.wireEffort, gjson.GetBytes(wire, tc.wirePath).String())
			require.Equal(t, "priority", gjson.GetBytes(wire, "service_tier").String())
			require.Equal(t, &tc.requested, usage.RequestedReasoningEffort)
			require.Equal(t, &tc.forwarded, usage.ReasoningEffort)
			require.Equal(t, &tc.requested, dto.UsageLogFromService(usage).ReasoningEffort)
			admin := dto.UsageLogFromServiceAdmin(usage)
			if tc.requested == tc.forwarded {
				require.Nil(t, admin.UpstreamReasoningEffort)
			} else {
				require.Equal(t, &tc.forwarded, admin.UpstreamReasoningEffort)
			}
		})
	}
}

package dto

import (
	"encoding/json"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestAccountMappersRedactCodexTicketMaterial(t *testing.T) {
	src := &service.Account{ID: 41, Extra: map[string]any{
		"custom": "keep", "codex_ticket_config": map[string]any{"proxy_url": "http://private-credential@proxy.example"},
		"codex_turn_ticket:gpt-6-astra": map[string]any{"state": "private-state"},
		"codex_ticket_watchdog":         map[string]any{"last_reason": "state_312"},
		"codex_harvest_proxy_url":       "http://legacy-credential@proxy.example",
	}}
	for _, result := range []any{AccountFromService(src), AccountFromServiceShallow(src), AccountListItemFromAccount(AccountFromService(src))} {
		body, err := json.Marshal(result)
		require.NoError(t, err)
		require.NotContains(t, string(body), "private-state")
		require.NotContains(t, string(body), "private-credential")
		require.NotContains(t, string(body), "legacy-credential")
		require.NotContains(t, string(body), "codex_ticket_config")
		require.Contains(t, string(body), "keep")
	}
	require.Len(t, src.Extra, 5, "redaction must not mutate persistent account state")
}

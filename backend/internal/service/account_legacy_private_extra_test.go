package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRetiredTicketMetadataStaysPrivate(t *testing.T) {
	extra := map[string]any{
		"custom": "keep", "codex_skip_harvest": true,
		"codex_ticket_config":        map[string]any{"proxy_url": "private"},
		"codex_ticket_watchdog":      map[string]any{"last_reason": "private"},
		"codex_turn_ticket:gpt-test": "private-state",
		"codex_harvest_proxy_url":    "http://private@proxy.example",
	}
	redacted := RedactLegacyCodexTicketExtra(extra)
	require.Equal(t, map[string]any{"custom": "keep", "codex_skip_harvest": true}, redacted)
	require.Len(t, extra, 6, "redaction must not modify stored data")
	encoded := string(accountReadableSnapshotJSON(&Account{ID: 1, Extra: extra}))
	require.NotContains(t, encoded, "private")
	require.Contains(t, encoded, "keep")
}

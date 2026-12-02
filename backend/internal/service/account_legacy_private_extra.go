package service

import (
	"maps"
	"strings"
)

// Legacy ticket collection is retired. Older backups may still contain private
// state or proxy credentials; never expose them through DTOs, exports or plugins.
func IsLegacyCodexTicketPrivateExtraKey(key string) bool {
	return key == "codex_ticket_config" || key == "codex_ticket_watchdog" ||
		key == "codex_harvest_proxy_url" || strings.HasPrefix(key, "codex_turn_ticket:")
}

func RedactLegacyCodexTicketExtra(extra map[string]any) map[string]any {
	redacted := maps.Clone(extra)
	for key := range redacted {
		if IsLegacyCodexTicketPrivateExtraKey(key) {
			delete(redacted, key)
		}
	}
	return redacted
}

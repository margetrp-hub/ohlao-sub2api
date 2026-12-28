package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMigration289SubsiteAutoSyncAndRateHints(t *testing.T) {
	content, err := FS.ReadFile("289_ohlao_subsite_auto_sync_and_rate_hints.sql")
	require.NoError(t, err)

	sql := string(content)
	trimmed := strings.TrimSpace(sql)
	require.True(t, strings.HasPrefix(trimmed, "SET LOCAL lock_timeout = '5s';"))
	require.NotContains(t, strings.ToLower(sql), "concurrent")
	require.Contains(t, sql, "ADD COLUMN IF NOT EXISTS group_auto_sync_rule JSONB NOT NULL DEFAULT '{}'::jsonb;")
	require.Contains(t, sql, "ADD COLUMN IF NOT EXISTS show_rate_change_hints BOOLEAN NOT NULL DEFAULT TRUE;")
	require.Contains(t, sql, "CREATE TABLE IF NOT EXISTS group_rate_history")
	require.Contains(t, sql, "CREATE TRIGGER trg_groups_rate_history")
	require.Contains(t, sql, "CREATE TABLE IF NOT EXISTS subsite_group_rate_history")
	require.Contains(t, sql, "CREATE TRIGGER trg_subsite_group_configs_rate_history")
}

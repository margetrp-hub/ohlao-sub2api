package migrations

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMigration287GameBunkerEmbedded(t *testing.T) {
	data, err := FS.ReadFile("287_ohlao_game_bunker.sql")
	require.NoError(t, err)
	sqlText := string(data)
	require.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS game_bunker_profiles")
	require.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS game_bunker_globals")
	require.Contains(t, sqlText, "idx_game_bunker_profiles_leaderboard")
	require.Contains(t, sqlText, "SET LOCAL lock_timeout")
}

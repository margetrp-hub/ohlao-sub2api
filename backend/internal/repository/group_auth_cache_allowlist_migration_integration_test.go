//go:build integration

package repository

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"strings"
	"testing"

	dbmigrations "github.com/Wei-Shaw/sub2api/migrations"
	"github.com/stretchr/testify/require"
)

const groupAuthCacheAllowlistMigration = "237_ohlao_group_auth_cache_model_allowlist.sql"

func TestMigration237RepairsLegacyGroupAuthTrigger(t *testing.T) {
	testGroupAuthCacheAllowlistMigration(t, "legacy")
}

func TestMigration237AddsOfficialGroupAllowlistInvalidation(t *testing.T) {
	testGroupAuthCacheAllowlistMigration(t, "official")
}

func TestMigration237PreservesAlreadyRepairedGroupAuthTrigger(t *testing.T) {
	testGroupAuthCacheAllowlistMigration(t, "repaired")
}

func testGroupAuthCacheAllowlistMigration(t *testing.T, variant string) {
	t.Helper()
	tx := testTx(t)
	ctx := context.Background()
	exec := func(query string, args ...any) sql.Result {
		t.Helper()
		result, err := tx.ExecContext(ctx, query, args...)
		require.NoError(t, err)
		return result
	}
	definition := func() string {
		t.Helper()
		var body string
		require.NoError(t, tx.QueryRowContext(ctx,
			"SELECT pg_get_functiondef('enqueue_group_auth_cache_invalidation()'::regprocedure)").Scan(&body))
		return body
	}

	// Each test rolls back the complete fixture and function DDL together.
	var groupID, secondGroupID, userID int64
	require.NoError(t, tx.QueryRowContext(ctx, `
INSERT INTO groups (name, platform) VALUES ($1, 'openai') RETURNING id
`, t.Name()).Scan(&groupID))
	require.NoError(t, tx.QueryRowContext(ctx, `
INSERT INTO groups (name, platform, status) VALUES ($1, 'openai', 'disabled') RETURNING id
`, t.Name()+"-second").Scan(&secondGroupID))
	require.NoError(t, tx.QueryRowContext(ctx, `
INSERT INTO users (email, password_hash) VALUES ($1, 'unused-test-hash') RETURNING id
`, t.Name()+"@example.invalid").Scan(&userID))
	keyValue := "sk-migration-237-" + variant
	exec(`INSERT INTO api_keys (user_id, group_id, key, name) VALUES ($1, $2, $3, 'migration-237')`, userID, groupID, keyValue)
	sum := sha256.Sum256([]byte(keyValue))
	cacheKey := hex.EncodeToString(sum[:])
	clearOutbox := func() { exec("DELETE FROM auth_cache_invalidation_outbox WHERE cache_key = $1", cacheKey) }
	countOutbox := func() int {
		t.Helper()
		var count int
		require.NoError(t, tx.QueryRowContext(ctx,
			"SELECT COUNT(*) FROM auth_cache_invalidation_outbox WHERE cache_key = $1", cacheKey).Scan(&count))
		return count
	}
	clearOutbox()

	originalSQL, err := dbmigrations.FS.ReadFile("193_group_profit_control_auth_cache_invalidation.sql")
	require.NoError(t, err)
	legacyDefinition := string(originalSQL)
	if variant != "official" {
		// Existing installations may monitor more auth fields than migration 193.
		// They must survive the repair, not be replaced by a canned function body.
		legacyDefinition = strings.Replace(legacyDefinition,
			"AND OLD.status", "AND OLD.force_openai_fast IS NOT DISTINCT FROM NEW.force_openai_fast\n       AND OLD.status", 1)
		column := "model_allowlist"
		if variant == "legacy" {
			column = "models_list_config"
		}
		legacyDefinition = strings.Replace(legacyDefinition,
			"AND OLD.status", "AND OLD."+column+" IS NOT DISTINCT FROM NEW."+column+"\n       AND OLD.status", 1)
	}
	exec(legacyDefinition)
	beforeRepair := definition()
	if variant == "legacy" {
		// Reproduce the production failure after 235/236 renamed the column.
		exec("SAVEPOINT legacy_group_update")
		_, err := tx.ExecContext(ctx, "UPDATE groups SET name = name WHERE id IN ($1, $2)", groupID, secondGroupID)
		require.ErrorContains(t, err, `record "old" has no field "models_list_config"`)
		exec("ROLLBACK TO SAVEPOINT legacy_group_update")
	}

	migrationSQL, err := dbmigrations.FS.ReadFile(groupAuthCacheAllowlistMigration)
	require.NoError(t, err)
	exec(string(migrationSQL))
	afterRepair := definition()
	require.NotContains(t, afterRepair, "models_list_config")
	require.Equal(t, 1, strings.Count(afterRepair, "OLD.model_allowlist"))
	require.Equal(t, 1, strings.Count(afterRepair, "NEW.model_allowlist"))
	if variant != "official" {
		require.Contains(t, afterRepair, "OLD.force_openai_fast IS NOT DISTINCT FROM NEW.force_openai_fast")
	}
	if variant == "repaired" {
		require.Equal(t, beforeRepair, afterRepair, "already hotfixed functions must stay unchanged")
	}

	result := exec("UPDATE groups SET name = name WHERE id IN ($1, $2)", groupID, secondGroupID)
	updated, err := result.RowsAffected()
	require.NoError(t, err)
	require.EqualValues(t, 2, updated, "active and disabled groups must both accept no-op updates")
	exec("UPDATE groups SET name = name || '-renamed', description = 'edited description' WHERE id = $1", groupID)
	require.Zero(t, countOutbox(), "cosmetic edits must preserve existing no-invalidation semantics")
	var renamed string
	require.NoError(t, tx.QueryRowContext(ctx, "SELECT name FROM groups WHERE id = $1", groupID).Scan(&renamed))
	require.Equal(t, t.Name()+"-renamed", renamed)

	exec(`UPDATE groups SET model_allowlist = '{"enabled":true,"models":["allowed-model"]}'::jsonb WHERE id = $1`, groupID)
	require.Equal(t, 1, countOutbox(), "changed allowlists must invalidate the bound API-key auth snapshot")
	var storedHash string
	require.NoError(t, tx.QueryRowContext(ctx,
		"SELECT cache_key FROM auth_cache_invalidation_outbox WHERE cache_key = $1", cacheKey).Scan(&storedHash))
	require.Equal(t, cacheKey, storedHash)
	require.NotContains(t, storedHash, keyValue)
	clearOutbox()
	exec("UPDATE groups SET model_allowlist = model_allowlist WHERE id = $1", groupID)
	require.Zero(t, countOutbox(), "unchanged allowlists must not enqueue")

	exec("UPDATE groups SET rate_multiplier = rate_multiplier + 0.1 WHERE id = $1", groupID)
	require.Equal(t, 1, countOutbox(), "existing billing comparisons must survive")
	clearOutbox()
	if variant != "official" {
		exec("UPDATE groups SET force_openai_fast = NOT force_openai_fast WHERE id = $1", groupID)
		require.Equal(t, 1, countOutbox(), "additional deployed auth comparisons must survive")
		clearOutbox()
	}
	exec("UPDATE groups SET status = 'disabled' WHERE id = $1", groupID)
	require.Equal(t, 1, countOutbox(), "group deactivation must still invalidate bound API keys")

	exec(string(migrationSQL))
	require.Equal(t, afterRepair, definition(), "repair must be idempotent")
}

// The runner keys migrations by full filename, so both 237 migrations must
// remain recorded with their original checksums on a v0.2.3 OH LAO upgrade.
func TestMigration237MiniMaxCoexistsWithDeployedAuthRepair(t *testing.T) {
	tx := testTx(t)
	ctx := context.Background()
	const minimaxMigration = "237_add_minimax_platform.sql"
	for _, name := range []string{minimaxMigration, groupAuthCacheAllowlistMigration} {
		data, err := dbmigrations.FS.ReadFile(name)
		require.NoError(t, err)
		expected := sha256.Sum256([]byte(strings.TrimSpace(string(data))))
		var stored string
		require.NoError(t, tx.QueryRowContext(ctx,
			"SELECT checksum FROM schema_migrations WHERE filename = $1", name).Scan(&stored))
		require.Equal(t, hex.EncodeToString(expected[:]), stored)
	}

	var before string
	require.NoError(t, tx.QueryRowContext(ctx,
		"SELECT pg_get_functiondef('enqueue_group_auth_cache_invalidation()'::regprocedure)").Scan(&before))
	// MiniMax arrives after the private repair has already shipped. Its DDL
	// must preserve the repaired function and allow all four provider uses.
	data, err := dbmigrations.FS.ReadFile(minimaxMigration)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, string(data))
	require.NoError(t, err)
	var after string
	require.NoError(t, tx.QueryRowContext(ctx,
		"SELECT pg_get_functiondef('enqueue_group_auth_cache_invalidation()'::regprocedure)").Scan(&after))
	require.Equal(t, before, after)
	require.Contains(t, after, "OLD.model_allowlist")
	require.NotContains(t, after, "models_list_config")
	for _, tc := range []struct{ table, constraint string }{
		{"user_platform_quotas", "user_platform_quotas_platform_check"},
		{"composite_model_routes", "composite_model_routes_target_platform_check"},
		{"channel_monitors", "channel_monitors_provider_check"},
		{"channel_monitor_request_templates", "channel_monitor_request_templates_provider_check"},
	} {
		requireConstraintDefinitionContains(t, tx, tc.table, tc.constraint, "'minimax'")
	}
}

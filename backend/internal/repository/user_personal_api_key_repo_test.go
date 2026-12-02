package repository

import (
	"context"
	"database/sql"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUserPersonalAPIKeyRepo_CRUDAndThrottleTouch(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := NewUserPersonalAPIKeyRepository(db)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Second)

	key := &service.UserPersonalAPIKey{
		ID:          "abc123def456",
		UserID:      99,
		Name:        "partner-portal",
		Description: "外置分销门户",
		KeyPrefix:   "uak_abc123de...",
		KeyHash:     "deadbeef",
		Scopes:      []string{service.PersonalScopeProfileRead, service.PersonalScopeUsageRead},
		AllowedIPs:  []string{"203.0.113.0/24"},
		Enabled:     true,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	mock.ExpectExec(`INSERT INTO user_personal_api_keys`).
		WithArgs(
			key.ID,
			key.UserID,
			key.Name,
			key.Description,
			key.KeyPrefix,
			key.KeyHash,
			`["profile:read","usage:read"]`,
			`["203.0.113.0/24"]`,
			true,
			nil,
			now,
			now,
		).
		WillReturnResult(sqlmock.NewResult(0, 1))
	require.NoError(t, repo.Create(ctx, key))

	cols := []string{
		"id", "user_id", "name", "description", "key_prefix", "key_hash",
		"scopes", "allowed_ips", "enabled", "expires_at", "last_used_at", "last_used_ip",
		"revoked_at", "created_at", "updated_at",
	}

	mock.ExpectQuery(`SELECT id, user_id, name, description, key_prefix, key_hash`).
		WithArgs("abc123def456").
		WillReturnRows(sqlmock.NewRows(cols).AddRow(
			key.ID, key.UserID, key.Name, key.Description, key.KeyPrefix, key.KeyHash,
			`["profile:read","usage:read"]`, `["203.0.113.0/24"]`, true,
			nil, nil, sql.NullString{}, nil, now, now,
		))
	loaded, err := repo.GetByID(ctx, "abc123def456")
	require.NoError(t, err)
	require.Equal(t, []string{"profile:read", "usage:read"}, loaded.Scopes)
	require.Equal(t, []string{"203.0.113.0/24"}, loaded.AllowedIPs)

	newName := "updated-portal"
	disabled := false
	mock.ExpectQuery(`UPDATE user_personal_api_keys SET name = \$1, enabled = \$2, updated_at = \$3 WHERE id = \$4 AND user_id = \$5 AND revoked_at IS NULL RETURNING`).
		WithArgs(newName, disabled, now.Add(time.Minute), key.ID, key.UserID).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(
			key.ID, key.UserID, newName, key.Description, key.KeyPrefix, key.KeyHash,
			`["profile:read","usage:read"]`, `["203.0.113.0/24"]`, disabled,
			nil, nil, sql.NullString{}, nil, now, now.Add(time.Minute),
		))
	updated, err := repo.Update(ctx, 99, "abc123def456", &service.UserPersonalAPIKeyUpdateInput{
		Name:    &newName,
		Enabled: &disabled,
	}, now.Add(time.Minute))
	require.NoError(t, err)
	require.Equal(t, "updated-portal", updated.Name)
	require.False(t, updated.Enabled)

	// TouchLastUsed 使用 key_hash CAS 与最小更新间隔阈值
	touchNow := now.Add(2 * time.Minute)
	mock.ExpectExec(`UPDATE user_personal_api_keys SET last_used_at = \$3, last_used_ip = \$4 WHERE id = \$1 AND key_hash = \$2 AND revoked_at IS NULL AND \(last_used_at IS NULL OR last_used_at <= \$5\)`).
		WithArgs(key.ID, key.KeyHash, touchNow, "203.0.113.10", touchNow.Add(-time.Minute)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	require.NoError(t, repo.TouchLastUsed(ctx, key.ID, key.KeyHash, "203.0.113.10", touchNow, time.Minute))

	// 跨用户撤销（影响行数为 0）返回 ErrPersonalAPIKeyNotFound
	mock.ExpectExec(`UPDATE user_personal_api_keys SET revoked_at = \$3, enabled = FALSE, updated_at = \$3 WHERE id = \$1 AND user_id = \$2 AND revoked_at IS NULL`).
		WithArgs(key.ID, int64(100), touchNow).
		WillReturnResult(sqlmock.NewResult(0, 0))
	require.ErrorIs(t, repo.Revoke(ctx, 100, key.ID, touchNow), service.ErrPersonalAPIKeyNotFound)

	mock.ExpectExec(`UPDATE user_personal_api_keys SET revoked_at = \$3, enabled = FALSE, updated_at = \$3 WHERE id = \$1 AND user_id = \$2 AND revoked_at IS NULL`).
		WithArgs(key.ID, key.UserID, touchNow).
		WillReturnResult(sqlmock.NewResult(0, 1))
	require.NoError(t, repo.Revoke(ctx, key.UserID, key.ID, touchNow))

	require.NoError(t, mock.ExpectationsWereMet())
}

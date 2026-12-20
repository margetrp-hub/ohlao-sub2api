package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

type userPersonalAPIKeyRepository struct {
	db *sql.DB
}

// NewUserPersonalAPIKeyRepository 创建纯 SQL 实现的个人 / Partner API 密钥仓储。
func NewUserPersonalAPIKeyRepository(db *sql.DB) service.UserPersonalAPIKeyRepository {
	return &userPersonalAPIKeyRepository{db: db}
}

func (r *userPersonalAPIKeyRepository) Create(ctx context.Context, key *service.UserPersonalAPIKey) error {
	if r == nil || r.db == nil {
		return errors.New("user personal api key repository db is nil")
	}
	if key == nil {
		return service.ErrPersonalAPIKeyInvalidInput
	}
	scopesJSON, err := marshalStringSliceJSON(key.Scopes)
	if err != nil {
		return err
	}
	allowedIPsJSON, err := marshalStringSliceJSON(key.AllowedIPs)
	if err != nil {
		return err
	}

	const q = `
INSERT INTO user_personal_api_keys (
	id, user_id, name, description, key_prefix, key_hash,
	scopes, allowed_ips, enabled, expires_at, created_at, updated_at
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`
	_, err = r.db.ExecContext(
		ctx,
		q,
		key.ID,
		key.UserID,
		key.Name,
		key.Description,
		key.KeyPrefix,
		key.KeyHash,
		scopesJSON,
		allowedIPsJSON,
		key.Enabled,
		nullableTime(key.ExpiresAt),
		key.CreatedAt.UTC(),
		key.UpdatedAt.UTC(),
	)
	return err
}

// CreateWithLimit atomically enforces the per-user active personal API key cap under a user row lock.
func (r *userPersonalAPIKeyRepository) CreateWithLimit(ctx context.Context, key *service.UserPersonalAPIKey, maxKeys int) error {
	if r == nil || r.db == nil {
		return errors.New("user personal api key repository db is nil")
	}
	if key == nil {
		return service.ErrPersonalAPIKeyInvalidInput
	}
	scopesJSON, err := marshalStringSliceJSON(key.Scopes)
	if err != nil {
		return err
	}
	allowedIPsJSON, err := marshalStringSliceJSON(key.AllowedIPs)
	if err != nil {
		return err
	}

	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var lockedUID int64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, key.UserID).Scan(&lockedUID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrUserNotFound
		}
		return err
	}
	if maxKeys > 0 {
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM user_personal_api_keys WHERE user_id = $1 AND revoked_at IS NULL`, key.UserID).Scan(&count); err != nil {
			return err
		}
		if count >= maxKeys {
			return service.ErrPersonalAPIKeyLimitExceeded
		}
	}

	const q = `
INSERT INTO user_personal_api_keys (
	id, user_id, name, description, key_prefix, key_hash,
	scopes, allowed_ips, enabled, expires_at, created_at, updated_at
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`
	if _, err := tx.ExecContext(
		ctx,
		q,
		key.ID,
		key.UserID,
		key.Name,
		key.Description,
		key.KeyPrefix,
		key.KeyHash,
		scopesJSON,
		allowedIPsJSON,
		key.Enabled,
		nullableTime(key.ExpiresAt),
		key.CreatedAt.UTC(),
		key.UpdatedAt.UTC(),
	); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *userPersonalAPIKeyRepository) GetByID(ctx context.Context, id string) (*service.UserPersonalAPIKey, error) {
	if r == nil || r.db == nil || strings.TrimSpace(id) == "" {
		return nil, service.ErrPersonalAPIKeyNotFound
	}
	const q = `
SELECT id, user_id, name, description, key_prefix, key_hash,
       scopes, allowed_ips, enabled, expires_at, last_used_at, last_used_ip,
       revoked_at, created_at, updated_at
FROM user_personal_api_keys
WHERE id = $1 AND revoked_at IS NULL`
	row := r.db.QueryRowContext(ctx, q, id)
	item, err := scanUserPersonalAPIKey(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrPersonalAPIKeyNotFound
	}
	return item, err
}

func (r *userPersonalAPIKeyRepository) ListByUserID(ctx context.Context, userID int64) ([]*service.UserPersonalAPIKey, error) {
	if r == nil || r.db == nil || userID <= 0 {
		return []*service.UserPersonalAPIKey{}, nil
	}
	const q = `
SELECT id, user_id, name, description, key_prefix, key_hash,
       scopes, allowed_ips, enabled, expires_at, last_used_at, last_used_ip,
       revoked_at, created_at, updated_at
FROM user_personal_api_keys
WHERE user_id = $1 AND revoked_at IS NULL
ORDER BY created_at DESC`
	rows, err := r.db.QueryContext(ctx, q, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]*service.UserPersonalAPIKey, 0)
	for rows.Next() {
		item, err := scanUserPersonalAPIKey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (r *userPersonalAPIKeyRepository) CountActiveByUserID(ctx context.Context, userID int64) (int, error) {
	if r == nil || r.db == nil || userID <= 0 {
		return 0, nil
	}
	const q = `SELECT COUNT(*) FROM user_personal_api_keys WHERE user_id = $1 AND revoked_at IS NULL`
	var count int
	if err := r.db.QueryRowContext(ctx, q, userID).Scan(&count); err != nil {
		return 0, err
	}
	return count, nil
}

func (r *userPersonalAPIKeyRepository) Update(
	ctx context.Context,
	userID int64,
	id string,
	patch *service.UserPersonalAPIKeyUpdateInput,
	updatedAt time.Time,
) (*service.UserPersonalAPIKey, error) {
	if r == nil || r.db == nil {
		return nil, errors.New("user personal api key repository db is nil")
	}
	if patch == nil || userID <= 0 || strings.TrimSpace(id) == "" {
		return nil, service.ErrPersonalAPIKeyInvalidInput
	}

	setClauses := make([]string, 0, 7)
	args := make([]any, 0, 9)
	nextArg := func(val any) string {
		args = append(args, val)
		return fmt.Sprintf("$%d", len(args))
	}

	if patch.Name != nil {
		setClauses = append(setClauses, "name = "+nextArg(*patch.Name))
	}
	if patch.Description != nil {
		setClauses = append(setClauses, "description = "+nextArg(*patch.Description))
	}
	if patch.Scopes != nil {
		raw, err := marshalStringSliceJSON(*patch.Scopes)
		if err != nil {
			return nil, err
		}
		setClauses = append(setClauses, "scopes = "+nextArg(raw))
	}
	if patch.AllowedIPs != nil {
		raw, err := marshalStringSliceJSON(*patch.AllowedIPs)
		if err != nil {
			return nil, err
		}
		setClauses = append(setClauses, "allowed_ips = "+nextArg(raw))
	}
	if patch.Enabled != nil {
		setClauses = append(setClauses, "enabled = "+nextArg(*patch.Enabled))
	}
	if patch.ClearExpiry {
		setClauses = append(setClauses, "expires_at = NULL")
	} else if patch.ExpiresAt != nil {
		setClauses = append(setClauses, "expires_at = "+nextArg(patch.ExpiresAt.UTC()))
	}

	setClauses = append(setClauses, "updated_at = "+nextArg(updatedAt.UTC()))
	idPh := nextArg(id)
	userPh := nextArg(userID)

	q := fmt.Sprintf(`
UPDATE user_personal_api_keys
SET %s
WHERE id = %s AND user_id = %s AND revoked_at IS NULL
RETURNING id, user_id, name, description, key_prefix, key_hash,
          scopes, allowed_ips, enabled, expires_at, last_used_at, last_used_ip,
          revoked_at, created_at, updated_at`,
		strings.Join(setClauses, ", "), idPh, userPh)

	row := r.db.QueryRowContext(ctx, q, args...)
	item, err := scanUserPersonalAPIKey(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrPersonalAPIKeyNotFound
	}
	return item, err
}

func (r *userPersonalAPIKeyRepository) Revoke(ctx context.Context, userID int64, id string, revokedAt time.Time) error {
	if r == nil || r.db == nil || userID <= 0 || strings.TrimSpace(id) == "" {
		return service.ErrPersonalAPIKeyNotFound
	}
	ts := revokedAt.UTC()
	const q = `
UPDATE user_personal_api_keys
SET revoked_at = $3, enabled = FALSE, updated_at = $3
WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`
	res, err := r.db.ExecContext(ctx, q, id, userID, ts)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return service.ErrPersonalAPIKeyNotFound
	}
	return nil
}

func (r *userPersonalAPIKeyRepository) TouchLastUsed(
	ctx context.Context,
	id string,
	keyHash string,
	lastUsedIP string,
	now time.Time,
	minInterval time.Duration,
) error {
	if r == nil || r.db == nil || strings.TrimSpace(id) == "" || strings.TrimSpace(keyHash) == "" {
		return nil
	}
	ts := now.UTC()
	threshold := ts.Add(-minInterval)
	const q = `
UPDATE user_personal_api_keys
SET last_used_at = $3, last_used_ip = $4
WHERE id = $1 AND key_hash = $2 AND revoked_at IS NULL
  AND (last_used_at IS NULL OR last_used_at <= $5)`
	_, err := r.db.ExecContext(ctx, q, id, keyHash, ts, lastUsedIP, threshold)
	return err
}

type personalKeyRowScanner interface {
	Scan(dest ...any) error
}

func scanUserPersonalAPIKey(row personalKeyRowScanner) (*service.UserPersonalAPIKey, error) {
	var (
		item          service.UserPersonalAPIKey
		scopesRaw     string
		allowedIPsRaw string
		expiresAt     sql.NullTime
		lastUsedAt    sql.NullTime
		lastUsedIP    sql.NullString
		revokedAt     sql.NullTime
	)
	if err := row.Scan(
		&item.ID,
		&item.UserID,
		&item.Name,
		&item.Description,
		&item.KeyPrefix,
		&item.KeyHash,
		&scopesRaw,
		&allowedIPsRaw,
		&item.Enabled,
		&expiresAt,
		&lastUsedAt,
		&lastUsedIP,
		&revokedAt,
		&item.CreatedAt,
		&item.UpdatedAt,
	); err != nil {
		return nil, err
	}

	item.Scopes = unmarshalStringSliceJSON(scopesRaw)
	item.AllowedIPs = unmarshalStringSliceJSON(allowedIPsRaw)
	if expiresAt.Valid {
		t := expiresAt.Time
		item.ExpiresAt = &t
	}
	if lastUsedAt.Valid {
		t := lastUsedAt.Time
		item.LastUsedAt = &t
	}
	if lastUsedIP.Valid {
		item.LastUsedIP = lastUsedIP.String
	}
	if revokedAt.Valid {
		t := revokedAt.Time
		item.RevokedAt = &t
	}
	return &item, nil
}

func marshalStringSliceJSON(values []string) (string, error) {
	if len(values) == 0 {
		return "[]", nil
	}
	b, err := json.Marshal(values)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func unmarshalStringSliceJSON(raw string) []string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || trimmed == "null" {
		return []string{}
	}
	var out []string
	if err := json.Unmarshal([]byte(trimmed), &out); err != nil || out == nil {
		return []string{}
	}
	return out
}

func nullableTime(t *time.Time) any {
	if t == nil || t.IsZero() {
		return nil
	}
	return t.UTC()
}

package repository

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func openBatch3PostgresTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := strings.TrimSpace(os.Getenv("OHLAO_BATCH3_TEST_DSN"))
	if dsn == "" {
		t.Skip("未设置 OHLAO_BATCH3_TEST_DSN，跳过真实 PostgreSQL 集成测试")
	}

	base, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	require.NoError(t, base.Ping())

	schema := fmt.Sprintf("batch3_verify_%d", time.Now().UnixNano())
	_, err = base.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)

	scopedDSN, err := withPostgresSearchPath(dsn, schema)
	require.NoError(t, err)

	db, err := sql.Open("postgres", scopedDSN)
	require.NoError(t, err)
	require.NoError(t, db.Ping())

	t.Cleanup(func() {
		_ = db.Close()
		_, _ = base.Exec("DROP SCHEMA IF EXISTS " + schema + " CASCADE")
		_ = base.Close()
	})
	return db
}

func withPostgresSearchPath(dsn, schema string) (string, error) {
	if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
		u, err := url.Parse(dsn)
		if err != nil {
			return "", err
		}
		q := u.Query()
		q.Set("search_path", schema)
		u.RawQuery = q.Encode()
		return u.String(), nil
	}
	return dsn + " search_path=" + schema, nil
}

func TestBatch3Postgres_Migration258AndAPIKeyMaxConcurrency(t *testing.T) {
	db := openBatch3PostgresTestDB(t)
	ctx := context.Background()

	_, err := db.Exec(`
CREATE TABLE api_keys (
	id BIGINT PRIMARY KEY,
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	deleted_at TIMESTAMPTZ NULL
);
INSERT INTO api_keys (id, deleted_at) VALUES (1, NULL), (2, NOW());`)
	require.NoError(t, err)

	mig, err := os.ReadFile(filepath.Join("..", "..", "migrations", "258_ohlao_api_key_concurrency_limit.sql"))
	require.NoError(t, err)

	// 验证迁移幂等性：连续执行两次均无报错
	_, err = db.Exec(string(mig))
	require.NoError(t, err)
	_, err = db.Exec(string(mig))
	require.NoError(t, err)

	var defVal int
	require.NoError(t, db.QueryRow(`SELECT max_concurrency FROM api_keys WHERE id = 1`).Scan(&defVal))
	require.Equal(t, 0, defVal)

	repo := &apiKeyRepository{sql: db}

	require.NoError(t, repo.updateMaxConcurrency(ctx, 1, 7))
	k1 := &service.APIKey{ID: 1}
	repo.attachMaxConcurrency(ctx, k1)
	require.Equal(t, 7, k1.MaxConcurrency)

	slice := []service.APIKey{{ID: 1}, {ID: 2}}
	repo.attachMaxConcurrencySlice(ctx, slice)
	require.Equal(t, 7, slice[0].MaxConcurrency)
	require.Equal(t, 0, slice[1].MaxConcurrency)

	now := time.Now().UTC().Truncate(time.Microsecond)
	require.NoError(t, repo.updateMaxConcurrencyChecked(ctx, 1, 15, now))

	k1After := &service.APIKey{ID: 1}
	repo.attachMaxConcurrency(ctx, k1After)
	require.Equal(t, 15, k1After.MaxConcurrency)

	// 已软删除记录必须返回 ErrAPIKeyNotFound
	require.ErrorIs(t, repo.updateMaxConcurrencyChecked(ctx, 2, 5, now), service.ErrAPIKeyNotFound)
}

func TestBatch3Postgres_Migration259AndPersonalAPIKeyLifecycle(t *testing.T) {
	db := openBatch3PostgresTestDB(t)
	ctx := context.Background()

	_, err := db.Exec(`CREATE TABLE users (id BIGINT PRIMARY KEY); INSERT INTO users (id) VALUES (101), (102);`)
	require.NoError(t, err)

	mig, err := os.ReadFile(filepath.Join("..", "..", "migrations", "259_ohlao_user_personal_api_keys.sql"))
	require.NoError(t, err)

	// 验证迁移幂等性：连续执行两次均无报错
	_, err = db.Exec(string(mig))
	require.NoError(t, err)
	_, err = db.Exec(string(mig))
	require.NoError(t, err)

	repo := NewUserPersonalAPIKeyRepository(db)
	svc := service.NewUserPersonalAPIKeyService(repo, nil)

	exp := time.Now().UTC().Add(24 * time.Hour)
	created, err := svc.Create(ctx, 101, service.UserPersonalAPIKeyCreateInput{
		Name:        "pg-verify-portal",
		Description: "PostgreSQL 真实生命周期测试",
		Scopes:      []string{service.PersonalScopeProfileRead, service.PersonalScopeKeysRead},
		AllowedIPs:  []string{"198.51.100.0/24"},
		ExpiresAt:   &exp,
	})
	require.NoError(t, err)
	require.NotEmpty(t, created.PlaintextKey)

	// CIDR 白名单放行并真实写入 last_used_at / last_used_ip
	authRes, err := svc.Authenticate(ctx, created.PlaintextKey, "198.51.100.25")
	require.NoError(t, err)
	require.Equal(t, int64(101), authRes.User.ID)

	loaded, err := repo.GetByID(ctx, created.Key.ID)
	require.NoError(t, err)
	require.NotNil(t, loaded.LastUsedAt)
	require.Equal(t, "198.51.100.25", loaded.LastUsedIP)

	// 白名单外 IP 拒绝
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "8.8.8.8")
	require.ErrorIs(t, err, service.ErrPersonalAPIKeyIPDenied)

	// List 与 Count 校验
	list, err := svc.List(ctx, 101)
	require.NoError(t, err)
	require.Len(t, list, 1)
	cnt, err := repo.CountActiveByUserID(ctx, 101)
	require.NoError(t, err)
	require.Equal(t, 1, cnt)

	// Update + ClearExpiry
	newName := "pg-portal-renamed"
	disabled := false
	updated, err := svc.Update(ctx, 101, created.Key.ID, service.UserPersonalAPIKeyUpdateInput{
		Name:        &newName,
		Enabled:     &disabled,
		ClearExpiry: true,
	})
	require.NoError(t, err)
	require.Equal(t, "pg-portal-renamed", updated.Name)
	require.False(t, updated.Enabled)
	require.Nil(t, updated.ExpiresAt)

	// 跨用户操作隔离
	_, err = svc.Update(ctx, 102, created.Key.ID, service.UserPersonalAPIKeyUpdateInput{Name: &newName})
	require.ErrorIs(t, err, service.ErrPersonalAPIKeyNotFound)
	require.ErrorIs(t, svc.Revoke(ctx, 102, created.Key.ID), service.ErrPersonalAPIKeyNotFound)

	// Revoke 后失效
	require.NoError(t, svc.Revoke(ctx, 101, created.Key.ID))
	_, err = repo.GetByID(ctx, created.Key.ID)
	require.ErrorIs(t, err, service.ErrPersonalAPIKeyNotFound)
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "198.51.100.25")
	require.ErrorIs(t, err, service.ErrPersonalAPIKeyUnauthorized)

	// ON DELETE CASCADE 级联清理验证
	created2, err := svc.Create(ctx, 101, service.UserPersonalAPIKeyCreateInput{
		Name:   "cascade-check",
		Scopes: []string{service.PersonalScopeProfileRead},
	})
	require.NoError(t, err)
	require.NotEmpty(t, created2.Key.ID)

	_, err = db.Exec(`DELETE FROM users WHERE id = 101`)
	require.NoError(t, err)

	var remaining int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM user_personal_api_keys WHERE user_id = 101`).Scan(&remaining))
	require.Equal(t, 0, remaining)
}

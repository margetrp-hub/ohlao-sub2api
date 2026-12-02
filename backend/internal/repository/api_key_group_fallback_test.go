package repository

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyGroupFallbackPersistenceAndPreciseUpdate(t *testing.T) {
	repo, client := newAPIKeyRepoSQLite(t)
	ctx := context.Background()
	user := mustCreateAPIKeyRepoUser(t, ctx, client, "group-fallback-persistence@test.com")
	key := &service.APIKey{UserID: user.ID, Key: "sk-group-fallback-persistence", Name: "Fallback", Status: service.StatusActive,
		GroupFallbackEnabled: true, FallbackGroupIDs: []int64{11, 12}, Quota: 100, QuotaUsed: 3, Usage5h: 2}
	require.NoError(t, repo.Create(ctx, key))
	for _, read := range []func() (*service.APIKey, error){
		func() (*service.APIKey, error) { return repo.GetByID(ctx, key.ID) },
		func() (*service.APIKey, error) { return repo.GetByKey(ctx, key.Key) },
		func() (*service.APIKey, error) { return repo.GetByKeyForAuth(ctx, key.Key) },
	} {
		got, err := read()
		require.NoError(t, err)
		require.True(t, got.GroupFallbackEnabled)
		require.Equal(t, []int64{11, 12}, got.FallbackGroupIDs)
	}
	// A stale settings object must not overwrite quota changes made by billing.
	_, err := client.APIKey.UpdateOneID(key.ID).SetQuotaUsed(15).SetUsage5h(9).Save(ctx)
	require.NoError(t, err)
	key.GroupFallbackEnabled = false
	key.FallbackGroupIDs = []int64{13}
	require.NoError(t, repo.Update(ctx, key, service.APIKeyUpdateFields{GroupFallbackEnabled: true}))
	got, err := repo.GetByID(ctx, key.ID)
	require.NoError(t, err)
	require.False(t, got.GroupFallbackEnabled)
	require.Equal(t, []int64{11, 12}, got.FallbackGroupIDs)
	require.Equal(t, 15.0, got.QuotaUsed)
	require.Equal(t, 9.0, got.Usage5h)
	require.NoError(t, repo.Update(ctx, key, service.APIKeyUpdateFields{FallbackGroupIDs: true}))
	got, err = repo.GetByKeyForAuth(ctx, key.Key)
	require.NoError(t, err)
	require.Equal(t, []int64{13}, got.FallbackGroupIDs)
	key.FallbackGroupIDs = nil
	require.NoError(t, repo.Update(ctx, key, service.APIKeyUpdateFields{FallbackGroupIDs: true}))
	got, err = repo.GetByID(ctx, key.ID)
	require.NoError(t, err)
	require.NotNil(t, got.FallbackGroupIDs)
	require.Empty(t, got.FallbackGroupIDs)
}

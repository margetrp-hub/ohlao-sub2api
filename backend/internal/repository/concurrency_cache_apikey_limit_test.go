package repository

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestConcurrencyCache_AcquireAPIKeySlot(t *testing.T) {
	mr := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	cache := NewConcurrencyCache(client, 15, 300)
	admission, ok := cache.(service.APIKeySlotAdmissionCache)
	require.True(t, ok)

	ctx := context.Background()
	const keyID = int64(88)

	ok1, err := admission.AcquireAPIKeySlot(ctx, keyID, 2, "req-1")
	require.NoError(t, err)
	require.True(t, ok1)

	// 同一 requestID 重入刷新不占用新槽位
	ok1Refresh, err := admission.AcquireAPIKeySlot(ctx, keyID, 2, "req-1")
	require.NoError(t, err)
	require.True(t, ok1Refresh)

	ok2, err := admission.AcquireAPIKeySlot(ctx, keyID, 2, "req-2")
	require.NoError(t, err)
	require.True(t, ok2)

	// 第 3 路超限拒绝
	ok3, err := admission.AcquireAPIKeySlot(ctx, keyID, 2, "req-3")
	require.NoError(t, err)
	require.False(t, ok3)

	// 释放 req-1 后，req-3 可恢复获取
	require.NoError(t, admission.ReleaseAPIKeySlot(ctx, keyID, "req-1"))
	ok3Retry, err := admission.AcquireAPIKeySlot(ctx, keyID, 2, "req-3")
	require.NoError(t, err)
	require.True(t, ok3Retry)

	counts, err := admission.GetAPIKeyConcurrencyBatch(ctx, []int64{keyID})
	require.NoError(t, err)
	require.Equal(t, 2, counts[keyID])
}

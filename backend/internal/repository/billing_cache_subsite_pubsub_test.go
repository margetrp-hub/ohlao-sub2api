package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestBillingCacheSubsiteSubscriber_BlocksUntilContextCancellationAndDoesNotLeak(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	defer func() { _ = client.Close() }()

	cache := NewBillingCache(client)
	pubsubCache, ok := cache.(service.SubsiteCacheInvalidationPubSub)
	require.True(t, ok)

	ctx, cancel := context.WithCancel(context.Background())
	received := make(chan string, 2)
	returned := make(chan error, 1)
	go func() {
		returned <- pubsubCache.SubscribeSubsiteCacheInvalidation(ctx, func(payload string) {
			received <- payload
		})
	}()

	var got string
	require.Eventually(t, func() bool {
		require.NoError(t, pubsubCache.PublishSubsiteCacheInvalidation(context.Background(), "node-a"))
		select {
		case got = <-received:
			return true
		default:
			return false
		}
	}, time.Second, 10*time.Millisecond)
	require.Equal(t, "node-a", got)

	select {
	case err := <-returned:
		t.Fatalf("subscriber returned while connection was active: %v", err)
	default:
	}

	cancel()
	select {
	case err := <-returned:
		require.True(t, errors.Is(err, context.Canceled))
	case <-time.After(time.Second):
		t.Fatal("subscriber did not stop after context cancellation")
	}

	require.Eventually(t, func() bool {
		counts, err := client.PubSubNumSub(context.Background(), subsiteCacheInvalidateChan).Result()
		return err == nil && counts[subsiteCacheInvalidateChan] == 0
	}, time.Second, 10*time.Millisecond)

	// Verify SubsiteService.StartCacheInvalidationSubscriber keeps a single subscription
	// past the initial 1s retry backoff instead of accumulating leaked PubSub clients.
	loopCtx, loopCancel := context.WithCancel(context.Background())
	defer loopCancel()
	subSvc := &service.SubsiteService{}
	subSvc.SetCacheInvalidationPubSub(pubsubCache)
	subSvc.StartCacheInvalidationSubscriber(loopCtx)

	require.Eventually(t, func() bool {
		counts, err := client.PubSubNumSub(context.Background(), subsiteCacheInvalidateChan).Result()
		return err == nil && counts[subsiteCacheInvalidateChan] == 1
	}, time.Second, 10*time.Millisecond)

	time.Sleep(1250 * time.Millisecond)
	counts, err := client.PubSubNumSub(context.Background(), subsiteCacheInvalidateChan).Result()
	require.NoError(t, err)
	require.Equal(t, int64(1), counts[subsiteCacheInvalidateChan], "must hold exactly 1 PubSub connection without leaking")

	loopCancel()
	require.Eventually(t, func() bool {
		c, err := client.PubSubNumSub(context.Background(), subsiteCacheInvalidateChan).Result()
		return err == nil && c[subsiteCacheInvalidateChan] == 0
	}, time.Second, 10*time.Millisecond)
}

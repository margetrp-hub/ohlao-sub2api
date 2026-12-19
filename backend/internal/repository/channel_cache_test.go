package repository

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/model"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestChannelCachePubSub(t *testing.T) {
	redisServer := miniredis.RunT(t)
	publisherRedis := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	subscriberRedis := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	t.Cleanup(func() {
		_ = publisherRedis.Close()
		_ = subscriberRedis.Close()
	})

	publisher := NewChannelCache(publisherRedis)
	subscriber := NewChannelCache(subscriberRedis)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	received := make(chan struct{}, 1)
	subscriber.SubscribeUpdates(ctx, func() {
		select {
		case received <- struct{}{}:
		default:
		}
	})

	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(channelCachePubSubKey)[channelCachePubSubKey] == 1
	}, time.Second, 10*time.Millisecond)
	require.NoError(t, publisher.NotifyUpdate(context.Background()))

	select {
	case <-received:
	case <-time.After(time.Second):
		t.Fatal("channel cache invalidation notification was not received")
	}
}

func TestChannelCachePubSub_ReconnectsAfterRedisRestart(t *testing.T) {
	redisServer := miniredis.RunT(t)
	publisherRedis := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	subscriberRedis := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	t.Cleanup(func() {
		_ = publisherRedis.Close()
		_ = subscriberRedis.Close()
	})

	publisher := NewChannelCache(publisherRedis)
	subscriber := NewChannelCache(subscriberRedis)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var calls atomic.Int32
	subscriber.SubscribeUpdates(ctx, func() {
		calls.Add(1)
	})

	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(channelCachePubSubKey)[channelCachePubSubKey] == 1
	}, time.Second, 10*time.Millisecond)

	redisServer.Close()
	require.NoError(t, redisServer.Restart())

	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(channelCachePubSubKey)[channelCachePubSubKey] == 1 && calls.Load() >= 1
	}, 5*time.Second, 25*time.Millisecond, "subscriber must auto-reconnect and trigger cache invalidation on reconnect")

	beforeNotify := calls.Load()
	require.NoError(t, publisher.NotifyUpdate(context.Background()))
	require.Eventually(t, func() bool {
		return calls.Load() > beforeNotify
	}, 2*time.Second, 20*time.Millisecond)

	cancel()
	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(channelCachePubSubKey)[channelCachePubSubKey] == 0
	}, time.Second, 10*time.Millisecond)
}

func TestErrorPassthroughAndTLSProfileCachePubSub_ReconnectAndReconcile(t *testing.T) {
	redisServer := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	epCache := NewErrorPassthroughCache(rdb)
	tlsCache := NewTLSFingerprintProfileCache(rdb)

	require.NoError(t, epCache.Set(context.Background(), []*model.ErrorPassthroughRule{{ID: 1, Name: "stale"}}))
	require.NoError(t, tlsCache.Set(context.Background(), []*model.TLSFingerprintProfile{{ID: 1, Name: "stale"}}))

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var epRefreshes, tlsRefreshes atomic.Int32
	epCache.SubscribeUpdates(ctx, func() { epRefreshes.Add(1) })
	tlsCache.SubscribeUpdates(ctx, func() { tlsRefreshes.Add(1) })

	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(errorPassthroughPubSubKey)[errorPassthroughPubSubKey] == 1 &&
			redisServer.PubSubNumSub(tlsFPProfilePubSubKey)[tlsFPProfilePubSubKey] == 1
	}, time.Second, 10*time.Millisecond)

	redisServer.Close()
	require.NoError(t, redisServer.Restart())

	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(errorPassthroughPubSubKey)[errorPassthroughPubSubKey] == 1 &&
			redisServer.PubSubNumSub(tlsFPProfilePubSubKey)[tlsFPProfilePubSubKey] == 1 &&
			epRefreshes.Load() >= 1 &&
			tlsRefreshes.Load() >= 1
	}, 5*time.Second, 25*time.Millisecond)

	_, epHit := epCache.Get(context.Background())
	require.False(t, epHit, "local error passthrough cache must be cleared after reconnect")
	_, tlsHit := tlsCache.Get(context.Background())
	require.False(t, tlsHit, "local TLS profile cache must be cleared after reconnect")

	cancel()
	require.Eventually(t, func() bool {
		return redisServer.PubSubNumSub(errorPassthroughPubSubKey)[errorPassthroughPubSubKey] == 0 &&
			redisServer.PubSubNumSub(tlsFPProfilePubSubKey)[tlsFPProfilePubSubKey] == 0
	}, time.Second, 10*time.Millisecond)
}

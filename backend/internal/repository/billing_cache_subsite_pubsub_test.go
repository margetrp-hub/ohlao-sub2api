package repository

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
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

type stubSubscriptionPubSubRepo struct {
	service.UserSubscriptionRepository
	mu    sync.RWMutex
	daily float64
}

func (r *stubSubscriptionPubSubRepo) GetActiveByUserIDAndGroupID(_ context.Context, userID, groupID int64) (*service.UserSubscription, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return &service.UserSubscription{
		ID:            1,
		UserID:        userID,
		GroupID:       groupID,
		Status:        service.SubscriptionStatusActive,
		ExpiresAt:     time.Now().Add(24 * time.Hour),
		DailyUsageUSD: r.daily,
	}, nil
}

func (r *stubSubscriptionPubSubRepo) setDaily(v float64) {
	r.mu.Lock()
	r.daily = v
	r.mu.Unlock()
}

func TestBillingCacheSubscriptionSubscriber_BlocksReconnectsAndDoesNotLeak(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	defer func() { _ = client.Close() }()

	rawCache, ok := NewBillingCache(client).(*billingCache)
	require.True(t, ok)

	ctx, cancel := context.WithCancel(context.Background())
	received := make(chan string, 2)
	returned := make(chan error, 1)
	go func() {
		returned <- rawCache.SubscribeSubscriptionCacheInvalidation(ctx, func(cacheKey string) {
			received <- cacheKey
		})
	}()

	require.Eventually(t, func() bool {
		return server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel] == 1
	}, time.Second, 10*time.Millisecond)

	require.NoError(t, rawCache.PublishSubscriptionCacheInvalidation(context.Background(), "sub:1:2"))
	select {
	case got := <-received:
		require.Equal(t, "sub:1:2", got)
	case <-time.After(time.Second):
		t.Fatal("did not receive subscription invalidation message")
	}

	select {
	case err := <-returned:
		t.Fatalf("SubscribeSubscriptionCacheInvalidation returned early: %v", err)
	default:
	}

	cancel()
	select {
	case err := <-returned:
		require.ErrorIs(t, err, context.Canceled)
	case <-time.After(time.Second):
		t.Fatal("SubscribeSubscriptionCacheInvalidation did not return after cancel")
	}
	require.Eventually(t, func() bool {
		return server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel] == 0
	}, time.Second, 10*time.Millisecond)

	// Verify SubscriptionService auto-reconnects after Redis restart, clears stale L1 cache,
	// holds exactly 1 PubSub connection without leaking, and stops cleanly.
	cfg := &config.Config{
		SubscriptionCache: config.SubscriptionCacheConfig{
			L1Size:       64,
			L1TTLSeconds: 60,
		},
	}
	subRepo := &stubSubscriptionPubSubRepo{daily: 1.25}
	billingSvc := service.NewBillingCacheService(rawCache, nil, subRepo, nil, nil, nil, cfg, nil)
	defer billingSvc.Stop()

	subSvc := service.NewSubscriptionService(nil, subRepo, billingSvc, nil, cfg)
	defer subSvc.Stop()

	require.Eventually(t, func() bool {
		return server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel] == 1
	}, time.Second, 10*time.Millisecond)

	sub, err := subSvc.GetActiveSubscription(context.Background(), 101, 202)
	require.NoError(t, err)
	require.InDelta(t, 1.25, sub.DailyUsageUSD, 1e-6)

	// Update DB while L1 still holds 1.25; confirm L1 is serving cached 1.25 before restart.
	subRepo.setDaily(9.5)
	require.Eventually(t, func() bool {
		cur, err := subSvc.GetActiveSubscription(context.Background(), 101, 202)
		return err == nil && cur.DailyUsageUSD == 1.25
	}, 500*time.Millisecond, 10*time.Millisecond)

	// Simulate Redis outage + restart: subscriber must reconnect and clear stale L1 cache.
	server.Close()
	require.NoError(t, server.Restart())

	require.Eventually(t, func() bool {
		if server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel] != 1 {
			return false
		}
		cur, err := subSvc.GetActiveSubscription(context.Background(), 101, 202)
		return err == nil && cur.DailyUsageUSD == 9.5
	}, 5*time.Second, 25*time.Millisecond, "subscriber must reconnect and flush stale L1 entries")

	// Subsequent invalidation messages must continue invalidating L1 without leaking connections.
	subRepo.setDaily(15.0)
	require.NoError(t, billingSvc.PublishSubscriptionCacheInvalidation(context.Background(), "sub:101:202"))
	require.Eventually(t, func() bool {
		cur, err := subSvc.GetActiveSubscription(context.Background(), 101, 202)
		return err == nil && cur.DailyUsageUSD == 15.0
	}, 2*time.Second, 20*time.Millisecond)
	require.Equal(t, 1, server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel])

	subSvc.Stop()
	require.Eventually(t, func() bool {
		return server.PubSubNumSub(subCacheInvalidateChannel)[subCacheInvalidateChannel] == 0
	}, time.Second, 10*time.Millisecond)
}

func TestBillingCacheIncrUserPlatformQuotaUsage_UsesEvalSha(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	defer func() { _ = client.Close() }()

	cache := NewBillingCache(client)
	ctx := context.Background()

	require.NoError(t, cache.SetUserPlatformQuotaCache(ctx, 77, "openai", &service.UserPlatformQuotaCacheEntry{
		SchemaVersion:   service.UserPlatformQuotaCacheSchemaV1,
		DailyUsageUSD:   2.0,
		WeeklyUsageUSD:  4.0,
		MonthlyUsageUSD: 6.0,
		Version:         1,
	}, 5*time.Minute))

	require.NoError(t, cache.IncrUserPlatformQuotaUsageCache(ctx, 77, "openai", 1.5, 5*time.Minute, true))

	got, hit, err := cache.GetUserPlatformQuotaCache(ctx, 77, "openai")
	require.NoError(t, err)
	require.True(t, hit)
	require.InDelta(t, 3.5, got.DailyUsageUSD, 1e-6)
	require.InDelta(t, 5.5, got.WeeklyUsageUSD, 1e-6)
	require.InDelta(t, 7.5, got.MonthlyUsageUSD, 1e-6)
	require.Equal(t, int64(2), got.Version)

	dirty, err := cache.PopDirtyUserPlatformQuotaKeys(ctx, 10)
	require.NoError(t, err)
	require.Equal(t, []service.UserPlatformQuotaKey{{UserID: 77, Platform: "openai"}}, dirty)
}

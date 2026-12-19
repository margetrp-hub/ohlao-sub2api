package repository

import (
	"context"
	"log/slog"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

const (
	channelCachePubSubKey = "channel_cache_updated"
	channelSubRetryBase   = time.Second
	channelSubRetryMax    = 30 * time.Second
)

type channelCache struct {
	rdb *redis.Client
}

// NewChannelCache creates the Redis-backed channel cache invalidation bus.
func NewChannelCache(rdb *redis.Client) service.ChannelCachePubSub {
	return &channelCache{rdb: rdb}
}

// NotifyUpdate notifies all instances to invalidate their local channel cache.
func (c *channelCache) NotifyUpdate(ctx context.Context) error {
	return c.rdb.Publish(ctx, channelCachePubSubKey, "refresh").Err()
}

// SubscribeUpdates subscribes to channel cache invalidation notifications with automatic backoff reconnect.
func (c *channelCache) SubscribeUpdates(ctx context.Context, handler func()) {
	if c == nil || c.rdb == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	go func() {
		backoff := channelSubRetryBase
		hadFailure := false
		for {
			if ctx.Err() != nil {
				return
			}
			startedAt := time.Now()
			err := c.runSubscriptionSession(ctx, handler, hadFailure)
			if ctx.Err() != nil {
				return
			}
			hadFailure = true
			if time.Since(startedAt) >= 10*time.Second {
				backoff = channelSubRetryBase
			}
			slog.Warn("channel cache subscriber disconnected, retrying", "backoff", backoff, "error", err)
			timer := time.NewTimer(backoff)
			select {
			case <-ctx.Done():
				timer.Stop()
				return
			case <-timer.C:
			}
			backoff *= 2
			if backoff > channelSubRetryMax {
				backoff = channelSubRetryMax
			}
		}
	}()
}

func (c *channelCache) runSubscriptionSession(ctx context.Context, handler func(), clearOnConnect bool) error {
	pubsub := c.rdb.Subscribe(ctx, channelCachePubSubKey)
	defer func() {
		if err := pubsub.Close(); err != nil {
			slog.Warn("failed to close channel cache subscriber", "error", err)
		}
	}()
	if _, err := pubsub.Receive(ctx); err != nil {
		return err
	}
	if clearOnConnect && handler != nil {
		handler()
	}

	messages := pubsub.ChannelWithSubscriptions()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case item, ok := <-messages:
			if !ok {
				return redis.ErrClosed
			}
			switch msg := item.(type) {
			case *redis.Message:
				if handler != nil {
					handler()
				}
			case *redis.Subscription:
				if msg.Kind == "subscribe" && handler != nil {
					handler()
				}
			}
		}
	}
}

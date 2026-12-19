package repository

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/model"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

const (
	tlsFPProfileCacheKey      = "tls_fingerprint_profiles"
	tlsFPProfilePubSubKey     = "tls_fingerprint_profiles_updated"
	tlsFPProfileCacheTTL      = 24 * time.Hour
	tlsFPProfileSubRetryBase  = time.Second
	tlsFPProfileSubRetryMax   = 30 * time.Second
	tlsFPProfileReconcileWait = 3 * time.Second
)

type tlsFingerprintProfileCache struct {
	rdb        *redis.Client
	localCache []*model.TLSFingerprintProfile
	localMu    sync.RWMutex
}

// NewTLSFingerprintProfileCache 创建 TLS 指纹模板缓存
func NewTLSFingerprintProfileCache(rdb *redis.Client) service.TLSFingerprintProfileCache {
	return &tlsFingerprintProfileCache{
		rdb: rdb,
	}
}

// Get 从缓存获取模板列表
func (c *tlsFingerprintProfileCache) Get(ctx context.Context) ([]*model.TLSFingerprintProfile, bool) {
	c.localMu.RLock()
	if c.localCache != nil {
		profiles := c.localCache
		c.localMu.RUnlock()
		return profiles, true
	}
	c.localMu.RUnlock()

	data, err := c.rdb.Get(ctx, tlsFPProfileCacheKey).Bytes()
	if err != nil {
		if err != redis.Nil {
			slog.Warn("tls_fp_profile_cache_get_failed", "error", err)
		}
		return nil, false
	}

	var profiles []*model.TLSFingerprintProfile
	if err := json.Unmarshal(data, &profiles); err != nil {
		slog.Warn("tls_fp_profile_cache_unmarshal_failed", "error", err)
		return nil, false
	}

	c.localMu.Lock()
	c.localCache = profiles
	c.localMu.Unlock()

	return profiles, true
}

// Set 设置缓存
func (c *tlsFingerprintProfileCache) Set(ctx context.Context, profiles []*model.TLSFingerprintProfile) error {
	data, err := json.Marshal(profiles)
	if err != nil {
		return err
	}

	if err := c.rdb.Set(ctx, tlsFPProfileCacheKey, data, tlsFPProfileCacheTTL).Err(); err != nil {
		return err
	}

	c.localMu.Lock()
	c.localCache = profiles
	c.localMu.Unlock()

	return nil
}

// Invalidate 使缓存失效
func (c *tlsFingerprintProfileCache) Invalidate(ctx context.Context) error {
	c.localMu.Lock()
	c.localCache = nil
	c.localMu.Unlock()

	return c.rdb.Del(ctx, tlsFPProfileCacheKey).Err()
}

// NotifyUpdate 通知其他实例刷新缓存
func (c *tlsFingerprintProfileCache) NotifyUpdate(ctx context.Context) error {
	return c.rdb.Publish(ctx, tlsFPProfilePubSubKey, "refresh").Err()
}

// SubscribeUpdates 订阅缓存更新通知（支持断线退避重连与重连后快照刷新）
func (c *tlsFingerprintProfileCache) SubscribeUpdates(ctx context.Context, handler func()) {
	if c == nil || c.rdb == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	go func() {
		backoff := tlsFPProfileSubRetryBase
		hadFailure := false
		for {
			if ctx.Err() != nil {
				slog.Debug("tls_fp_profile_cache_subscriber_stopped", "reason", "context_done")
				return
			}
			startedAt := time.Now()
			err := c.runSubscriptionSession(ctx, handler, hadFailure)
			if ctx.Err() != nil {
				slog.Debug("tls_fp_profile_cache_subscriber_stopped", "reason", "context_done")
				return
			}
			hadFailure = true
			if time.Since(startedAt) >= 10*time.Second {
				backoff = tlsFPProfileSubRetryBase
			}
			slog.Warn("tls_fp_profile_cache_subscriber_retrying", "backoff", backoff, "error", err)
			timer := time.NewTimer(backoff)
			select {
			case <-ctx.Done():
				timer.Stop()
				return
			case <-timer.C:
			}
			backoff *= 2
			if backoff > tlsFPProfileSubRetryMax {
				backoff = tlsFPProfileSubRetryMax
			}
		}
	}()
}

func (c *tlsFingerprintProfileCache) reconcileAfterReconnect(ctx context.Context, handler func()) {
	c.localMu.Lock()
	c.localCache = nil
	c.localMu.Unlock()

	delCtx, cancel := context.WithTimeout(ctx, tlsFPProfileReconcileWait)
	_ = c.rdb.Del(delCtx, tlsFPProfileCacheKey).Err()
	cancel()

	if handler != nil {
		handler()
	}
}

func (c *tlsFingerprintProfileCache) runSubscriptionSession(ctx context.Context, handler func(), reconcileOnConnect bool) error {
	sub := c.rdb.Subscribe(ctx, tlsFPProfilePubSubKey)
	defer func() { _ = sub.Close() }()
	if _, err := sub.Receive(ctx); err != nil {
		return err
	}
	if reconcileOnConnect {
		c.reconcileAfterReconnect(ctx, handler)
	}

	ch := sub.ChannelWithSubscriptions()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case item, ok := <-ch:
			if !ok {
				return redis.ErrClosed
			}
			switch msg := item.(type) {
			case *redis.Message:
				c.localMu.Lock()
				c.localCache = nil
				c.localMu.Unlock()
				if handler != nil {
					handler()
				}
			case *redis.Subscription:
				if msg.Kind == "subscribe" {
					c.reconcileAfterReconnect(ctx, handler)
				}
			}
		}
	}
}

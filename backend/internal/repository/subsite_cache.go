package repository

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

type redisSubsiteTLSRateLimiter struct {
	rdb *redis.Client
}

// NewSubsiteTLSRateLimiter creates a Redis-backed TLS pre-issuance rate limiter.
// Returns nil if rdb is nil so SubsiteService falls back to process-local rate limiting.
func NewSubsiteTLSRateLimiter(rdb *redis.Client) service.SubsiteTLSRateLimiter {
	if rdb == nil {
		return nil
	}
	return &redisSubsiteTLSRateLimiter{rdb: rdb}
}

func (l *redisSubsiteTLSRateLimiter) AllowTLSAsk(ctx context.Context, domain string, perDomainPerDay, globalPerMin int) (bool, error) {
	if l == nil || l.rdb == nil {
		return true, nil
	}
	now := time.Now().UTC()
	dayKey := fmt.Sprintf("subsite:tls_ask:dom:%s:%s", strings.ToLower(domain), now.Format("20060102"))
	minKey := fmt.Sprintf("subsite:tls_ask:global:%s", now.Format("200601021504"))

	pipe := l.rdb.TxPipeline()
	domIncr := pipe.Incr(ctx, dayKey)
	pipe.Expire(ctx, dayKey, 25*time.Hour)
	minIncr := pipe.Incr(ctx, minKey)
	pipe.Expire(ctx, minKey, 2*time.Minute)
	if _, err := pipe.Exec(ctx); err != nil {
		return false, err
	}
	if domIncr.Val() > int64(perDomainPerDay) || minIncr.Val() > int64(globalPerMin) {
		return false, nil
	}
	return true, nil
}

package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

// consumeRefreshTokenScript atomically reads and deletes a refresh token.
// Rotation must only succeed for one concurrent caller, otherwise the same
// token can be exchanged twice (double-spend).
var consumeRefreshTokenScript = redis.NewScript(`
	local value = redis.call('GET', KEYS[1])
	if not value then
		return nil
	end
	redis.call('DEL', KEYS[1])
	return value
`)

const (
	refreshTokenKeyPrefix      = "refresh_token:"
	refreshGraceKeyPrefix      = "refresh_grace:"
	userRevokedBeforePrefix    = "user:revoked_before:"
	sessionRevokedBeforePrefix = "session:revoked_before:"
	userRefreshTokensPrefix    = "user_refresh_tokens:"
	tokenFamilyPrefix          = "token_family:"
)

// refreshTokenKey generates the Redis key for a refresh token.
func refreshTokenKey(tokenHash string) string {
	return refreshTokenKeyPrefix + tokenHash
}

// userRefreshTokensKey generates the Redis key for user's token set.
func userRefreshTokensKey(userID int64) string {
	return fmt.Sprintf("%s%d", userRefreshTokensPrefix, userID)
}

// tokenFamilyKey generates the Redis key for token family set.
func tokenFamilyKey(familyID string) string {
	return tokenFamilyPrefix + familyID
}

type refreshTokenCache struct {
	rdb *redis.Client
}

// NewRefreshTokenCache creates a new RefreshTokenCache implementation.
func NewRefreshTokenCache(rdb *redis.Client) service.RefreshTokenCache {
	return &refreshTokenCache{rdb: rdb}
}

func (c *refreshTokenCache) StoreRefreshToken(ctx context.Context, tokenHash string, data *service.RefreshTokenData, ttl time.Duration) error {
	key := refreshTokenKey(tokenHash)
	val, err := json.Marshal(data)
	if err != nil {
		return fmt.Errorf("marshal refresh token data: %w", err)
	}
	return c.rdb.Set(ctx, key, val, ttl).Err()
}

func (c *refreshTokenCache) GetRefreshToken(ctx context.Context, tokenHash string) (*service.RefreshTokenData, error) {
	key := refreshTokenKey(tokenHash)
	val, err := c.rdb.Get(ctx, key).Result()
	if err != nil {
		if err == redis.Nil {
			return nil, service.ErrRefreshTokenNotFound
		}
		return nil, err
	}
	var data service.RefreshTokenData
	if err := json.Unmarshal([]byte(val), &data); err != nil {
		return nil, fmt.Errorf("unmarshal refresh token data: %w", err)
	}
	return &data, nil
}

func (c *refreshTokenCache) DeleteRefreshToken(ctx context.Context, tokenHash string) error {
	key := refreshTokenKey(tokenHash)
	return c.rdb.Del(ctx, key).Err()
}

func (c *refreshTokenCache) ConsumeRefreshToken(ctx context.Context, tokenHash string) (*service.RefreshTokenData, error) {
	val, err := consumeRefreshTokenScript.Run(ctx, c.rdb, []string{refreshTokenKey(tokenHash)}).Text()
	if err != nil {
		if errors.Is(err, redis.Nil) {
			return nil, service.ErrRefreshTokenNotFound
		}
		return nil, err
	}
	var data service.RefreshTokenData
	if err := json.Unmarshal([]byte(val), &data); err != nil {
		return nil, fmt.Errorf("unmarshal refresh token data: %w", err)
	}
	return &data, nil
}

func (c *refreshTokenCache) DeleteUserRefreshTokens(ctx context.Context, userID int64) error {
	// Get all token hashes for this user
	tokenHashes, err := c.GetUserTokenHashes(ctx, userID)
	if err != nil && err != redis.Nil {
		return fmt.Errorf("get user token hashes: %w", err)
	}

	if len(tokenHashes) == 0 {
		return nil
	}

	// Build keys to delete
	keys := make([]string, 0, len(tokenHashes)+1)
	for _, hash := range tokenHashes {
		keys = append(keys, refreshTokenKey(hash))
	}
	keys = append(keys, userRefreshTokensKey(userID))

	// Delete all keys in a pipeline
	pipe := c.rdb.Pipeline()
	for _, key := range keys {
		pipe.Del(ctx, key)
	}
	_, err = pipe.Exec(ctx)
	return err
}

func (c *refreshTokenCache) DeleteTokenFamily(ctx context.Context, familyID string) error {
	// Get all token hashes in this family
	tokenHashes, err := c.GetFamilyTokenHashes(ctx, familyID)
	if err != nil && err != redis.Nil {
		return fmt.Errorf("get family token hashes: %w", err)
	}

	if len(tokenHashes) == 0 {
		return nil
	}

	// Build keys to delete
	keys := make([]string, 0, len(tokenHashes)+1)
	for _, hash := range tokenHashes {
		keys = append(keys, refreshTokenKey(hash))
	}
	keys = append(keys, tokenFamilyKey(familyID))

	// Delete all keys in a pipeline
	pipe := c.rdb.Pipeline()
	for _, key := range keys {
		pipe.Del(ctx, key)
	}
	_, err = pipe.Exec(ctx)
	return err
}

func (c *refreshTokenCache) AddToUserTokenSet(ctx context.Context, userID int64, tokenHash string, ttl time.Duration) error {
	key := userRefreshTokensKey(userID)
	pipe := c.rdb.Pipeline()
	pipe.SAdd(ctx, key, tokenHash)
	pipe.Expire(ctx, key, ttl)
	_, err := pipe.Exec(ctx)
	return err
}

func (c *refreshTokenCache) AddToFamilyTokenSet(ctx context.Context, familyID string, tokenHash string, ttl time.Duration) error {
	key := tokenFamilyKey(familyID)
	pipe := c.rdb.Pipeline()
	pipe.SAdd(ctx, key, tokenHash)
	pipe.Expire(ctx, key, ttl)
	_, err := pipe.Exec(ctx)
	return err
}

func (c *refreshTokenCache) GetUserTokenHashes(ctx context.Context, userID int64) ([]string, error) {
	key := userRefreshTokensKey(userID)
	return c.rdb.SMembers(ctx, key).Result()
}

func (c *refreshTokenCache) GetFamilyTokenHashes(ctx context.Context, familyID string) ([]string, error) {
	key := tokenFamilyKey(familyID)
	return c.rdb.SMembers(ctx, key).Result()
}

func (c *refreshTokenCache) IsTokenInFamily(ctx context.Context, familyID string, tokenHash string) (bool, error) {
	key := tokenFamilyKey(familyID)
	return c.rdb.SIsMember(ctx, key, tokenHash).Result()
}

func (c *refreshTokenCache) StoreRefreshGrace(ctx context.Context, tokenHash string, entry *service.RefreshGraceEntry, ttl time.Duration) error {
	if c == nil || c.rdb == nil || entry == nil || ttl <= 0 {
		return nil
	}
	val, err := json.Marshal(entry)
	if err != nil {
		return fmt.Errorf("marshal refresh grace entry: %w", err)
	}
	return c.rdb.Set(ctx, refreshGraceKeyPrefix+tokenHash, val, ttl).Err()
}

func (c *refreshTokenCache) GetRefreshGrace(ctx context.Context, tokenHash string) (*service.RefreshGraceEntry, error) {
	if c == nil || c.rdb == nil {
		return nil, service.ErrRefreshTokenNotFound
	}
	val, err := c.rdb.Get(ctx, refreshGraceKeyPrefix+tokenHash).Result()
	if err != nil {
		if err == redis.Nil {
			return nil, service.ErrRefreshTokenNotFound
		}
		return nil, err
	}
	var entry service.RefreshGraceEntry
	if err := json.Unmarshal([]byte(val), &entry); err != nil {
		return nil, fmt.Errorf("unmarshal refresh grace entry: %w", err)
	}
	return &entry, nil
}

func (c *refreshTokenCache) SetUserRevokedBefore(ctx context.Context, userID int64, unixSec int64, ttl time.Duration) error {
	if c == nil || c.rdb == nil || ttl <= 0 {
		return nil
	}
	return c.rdb.Set(ctx, fmt.Sprintf("%s%d", userRevokedBeforePrefix, userID), unixSec, ttl).Err()
}

func (c *refreshTokenCache) GetUserRevokedBefore(ctx context.Context, userID int64) (int64, error) {
	if c == nil || c.rdb == nil {
		return 0, nil
	}
	val, err := c.rdb.Get(ctx, fmt.Sprintf("%s%d", userRevokedBeforePrefix, userID)).Result()
	if err != nil {
		if err == redis.Nil {
			return 0, nil
		}
		return 0, err
	}
	ts, err := strconv.ParseInt(val, 10, 64)
	if err != nil {
		return 0, nil
	}
	return ts, nil
}

func (c *refreshTokenCache) SetSessionRevokedBefore(ctx context.Context, sessionID string, unixSec int64, ttl time.Duration) error {
	if c == nil || c.rdb == nil || ttl <= 0 || sessionID == "" {
		return nil
	}
	return c.rdb.Set(ctx, sessionRevokedBeforePrefix+sessionID, unixSec, ttl).Err()
}

func (c *refreshTokenCache) GetSessionRevokedBefore(ctx context.Context, sessionID string) (int64, error) {
	if c == nil || c.rdb == nil || sessionID == "" {
		return 0, nil
	}
	val, err := c.rdb.Get(ctx, sessionRevokedBeforePrefix+sessionID).Result()
	if err != nil {
		if err == redis.Nil {
			return 0, nil
		}
		return 0, err
	}
	ts, err := strconv.ParseInt(val, 10, 64)
	if err != nil {
		return 0, nil
	}
	return ts, nil
}

//go:build unit

package service_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type graceRevocationCacheStub struct {
	*emailBindRefreshTokenCacheStub
	gMu          sync.Mutex
	grace        map[string]*service.RefreshGraceEntry
	revokedAfter map[int64]int64
}

func newGraceRevocationCacheStub() *graceRevocationCacheStub {
	return &graceRevocationCacheStub{
		emailBindRefreshTokenCacheStub: newEmailBindRefreshTokenCacheStub(),
		grace:                          make(map[string]*service.RefreshGraceEntry),
		revokedAfter:                   make(map[int64]int64),
	}
}

func (s *graceRevocationCacheStub) StoreRefreshGrace(_ context.Context, tokenHash string, entry *service.RefreshGraceEntry, _ time.Duration) error {
	s.gMu.Lock()
	defer s.gMu.Unlock()
	copied := *entry
	s.grace[tokenHash] = &copied
	return nil
}

func (s *graceRevocationCacheStub) GetRefreshGrace(_ context.Context, tokenHash string) (*service.RefreshGraceEntry, error) {
	s.gMu.Lock()
	defer s.gMu.Unlock()
	entry, ok := s.grace[tokenHash]
	if !ok {
		return nil, service.ErrRefreshTokenNotFound
	}
	copied := *entry
	return &copied, nil
}

func (s *graceRevocationCacheStub) SetUserRevokedBefore(_ context.Context, userID int64, unixSec int64, _ time.Duration) error {
	s.gMu.Lock()
	defer s.gMu.Unlock()
	s.revokedAfter[userID] = unixSec
	return nil
}

func (s *graceRevocationCacheStub) GetUserRevokedBefore(_ context.Context, userID int64) (int64, error) {
	s.gMu.Lock()
	defer s.gMu.Unlock()
	return s.revokedAfter[userID], nil
}

func TestAuthServiceRefreshGraceAndInstantJWTRevocation(t *testing.T) {
	ctx := context.Background()
	cache := newGraceRevocationCacheStub()
	user := &service.User{
		ID:           77,
		Email:        "grace@example.com",
		Username:     "grace",
		Role:         service.RoleUser,
		Status:       service.StatusActive,
		TokenVersion: 1,
	}
	cfg := &config.Config{
		JWT: config.JWTConfig{
			Secret:                   "test-grace-secret",
			ExpireHour:               24,
			AccessTokenExpireMinutes: 60,
			RefreshTokenExpireDays:   7,
		},
	}
	svc := service.NewAuthService(nil, newEmailBindUserRepoStub(user), nil, cache, cfg, nil, nil, nil, nil, nil, nil, nil, nil)

	pair, err := svc.GenerateTokenPair(ctx, user, "")
	require.NoError(t, err)

	// 1. Concurrent second caller reusing same refresh token inside grace window receives exact rotated pair.
	first, err := svc.RefreshTokenPair(ctx, pair.RefreshToken)
	require.NoError(t, err)
	second, err := svc.RefreshTokenPair(ctx, pair.RefreshToken)
	require.NoError(t, err)
	require.Equal(t, first.RefreshToken, second.RefreshToken)
	require.Equal(t, first.AccessToken, second.AccessToken)

	// 2. Old access token is rejected once RevokeAllUserTokens sets revoked_before cutoff.
	oldClaims, err := svc.ValidateToken(first.AccessToken)
	require.NoError(t, err)
	require.False(t, svc.IsTokenRevokedForUser(ctx, oldClaims))

	require.NoError(t, svc.RevokeAllUserTokens(ctx, user.ID))
	require.True(t, svc.IsTokenRevokedForUser(ctx, oldClaims))

	// 3. Grace reuse is also blocked after revocation.
	_, err = svc.RefreshTokenPair(ctx, pair.RefreshToken)
	require.True(t, errors.Is(err, service.ErrRefreshTokenInvalid))

	// Sanity check raw hash usage matches expectation (no unused imports).
	sum := sha256.Sum256([]byte(pair.RefreshToken))
	_ = hex.EncodeToString(sum[:])
}

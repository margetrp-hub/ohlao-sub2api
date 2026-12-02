package service

import (
	"context"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
)

type apiKeyAdmissionCacheStub struct {
	mu      sync.Mutex
	active  map[int64]map[string]struct{}
	tracked []int64
}

func newAPIKeyAdmissionCacheStub() *apiKeyAdmissionCacheStub {
	return &apiKeyAdmissionCacheStub{
		active: make(map[int64]map[string]struct{}),
	}
}

func (s *apiKeyAdmissionCacheStub) AcquireAccountSlot(context.Context, int64, int, string) (bool, error) {
	return true, nil
}
func (s *apiKeyAdmissionCacheStub) ReleaseAccountSlot(context.Context, int64, string) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) GetAccountConcurrency(context.Context, int64) (int, error) {
	return 0, nil
}
func (s *apiKeyAdmissionCacheStub) GetAccountConcurrencyBatch(_ context.Context, ids []int64) (map[int64]int, error) {
	out := make(map[int64]int, len(ids))
	for _, id := range ids {
		out[id] = 0
	}
	return out, nil
}
func (s *apiKeyAdmissionCacheStub) IncrementAccountWaitCount(context.Context, int64, int) (bool, error) {
	return true, nil
}
func (s *apiKeyAdmissionCacheStub) DecrementAccountWaitCount(context.Context, int64) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) GetAccountWaitingCount(context.Context, int64) (int, error) {
	return 0, nil
}
func (s *apiKeyAdmissionCacheStub) AcquireUserSlot(context.Context, int64, int, string) (bool, error) {
	return true, nil
}
func (s *apiKeyAdmissionCacheStub) ReleaseUserSlot(context.Context, int64, string) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) GetUserConcurrency(context.Context, int64) (int, error) {
	return 0, nil
}
func (s *apiKeyAdmissionCacheStub) IncrementWaitCount(context.Context, int64, int) (bool, error) {
	return true, nil
}
func (s *apiKeyAdmissionCacheStub) DecrementWaitCount(context.Context, int64) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) GetAccountsLoadBatch(context.Context, []AccountWithConcurrency) (map[int64]*AccountLoadInfo, error) {
	return map[int64]*AccountLoadInfo{}, nil
}
func (s *apiKeyAdmissionCacheStub) GetUsersLoadBatch(context.Context, []UserWithConcurrency) (map[int64]*UserLoadInfo, error) {
	return map[int64]*UserLoadInfo{}, nil
}
func (s *apiKeyAdmissionCacheStub) CleanupExpiredAccountSlots(context.Context, int64) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) CleanupExpiredAccountSlotKeys(context.Context) error {
	return nil
}
func (s *apiKeyAdmissionCacheStub) CleanupStaleProcessSlots(context.Context, string) error {
	return nil
}

func (s *apiKeyAdmissionCacheStub) TrackAPIKeySlot(_ context.Context, apiKeyID int64, requestID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tracked = append(s.tracked, apiKeyID)
	if s.active[apiKeyID] == nil {
		s.active[apiKeyID] = make(map[string]struct{})
	}
	s.active[apiKeyID][requestID] = struct{}{}
	return nil
}

func (s *apiKeyAdmissionCacheStub) ReleaseAPIKeySlot(_ context.Context, apiKeyID int64, requestID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if m := s.active[apiKeyID]; m != nil {
		delete(m, requestID)
	}
	return nil
}

func (s *apiKeyAdmissionCacheStub) GetAPIKeyConcurrencyBatch(_ context.Context, ids []int64) (map[int64]int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[int64]int, len(ids))
	for _, id := range ids {
		out[id] = len(s.active[id])
	}
	return out, nil
}

func (s *apiKeyAdmissionCacheStub) AcquireAPIKeySlot(_ context.Context, apiKeyID int64, maxConcurrency int, requestID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if maxConcurrency <= 0 {
		return true, nil
	}
	m := s.active[apiKeyID]
	if m == nil {
		m = make(map[string]struct{})
		s.active[apiKeyID] = m
	}
	if _, exists := m[requestID]; exists {
		return true, nil
	}
	if len(m) >= maxConcurrency {
		return false, nil
	}
	m[requestID] = struct{}{}
	return true, nil
}

func TestValidateAPIKeyConcurrencyLimit(t *testing.T) {
	require.NoError(t, validateCreateAPIKeyRequest(CreateAPIKeyRequest{MaxConcurrency: 0}))
	require.NoError(t, validateCreateAPIKeyRequest(CreateAPIKeyRequest{MaxConcurrency: 1}))
	require.NoError(t, validateCreateAPIKeyRequest(CreateAPIKeyRequest{MaxConcurrency: 10000}))

	require.Error(t, validateCreateAPIKeyRequest(CreateAPIKeyRequest{MaxConcurrency: -1}))
	require.Error(t, validateCreateAPIKeyRequest(CreateAPIKeyRequest{MaxConcurrency: 10001}))

	validZero, validMax, neg, over := 0, 10000, -1, 10001
	require.NoError(t, validateUpdateAPIKeyRequest(UpdateAPIKeyRequest{MaxConcurrency: &validZero}))
	require.NoError(t, validateUpdateAPIKeyRequest(UpdateAPIKeyRequest{MaxConcurrency: &validMax}))
	require.Error(t, validateUpdateAPIKeyRequest(UpdateAPIKeyRequest{MaxConcurrency: &neg}))
	require.Error(t, validateUpdateAPIKeyRequest(UpdateAPIKeyRequest{MaxConcurrency: &over}))
}

func TestAPIKeyAuthSnapshot_PreservesMaxConcurrency(t *testing.T) {
	svc := &APIKeyService{}
	src := &APIKey{
		ID:             42,
		UserID:         7,
		Name:           "partner-key",
		Status:         StatusActive,
		MaxConcurrency: 12,
		User: &User{
			ID:          7,
			Status:      StatusActive,
			Role:        RoleUser,
			Balance:     100,
			Concurrency: 50,
		},
	}

	snap := svc.snapshotFromAPIKey(context.Background(), src)
	require.NotNil(t, snap)
	require.Equal(t, apiKeyAuthSnapshotVersion, snap.Version)
	require.Equal(t, 12, snap.MaxConcurrency)

	restored := svc.snapshotToAPIKey("sk-test-secret", snap)
	require.NotNil(t, restored)
	require.Equal(t, 12, restored.MaxConcurrency)
}

func TestConcurrencyService_AcquireAPIKeySlot(t *testing.T) {
	cache := newAPIKeyAdmissionCacheStub()
	svc := NewConcurrencyService(cache)
	ctx := context.Background()

	// maxConcurrency <= 0 仅记录追踪，不限制
	unbounded1, err := svc.AcquireAPIKeySlot(ctx, 100, 0)
	require.NoError(t, err)
	require.True(t, unbounded1.Acquired)
	unbounded2, err := svc.AcquireAPIKeySlot(ctx, 100, 0)
	require.NoError(t, err)
	require.True(t, unbounded2.Acquired)
	unbounded1.ReleaseFunc()
	unbounded2.ReleaseFunc()

	// maxConcurrency = 2 时第 1/2 路成功，第 3 路被拒绝，释放 1 路后恢复
	r1, err := svc.AcquireAPIKeySlot(ctx, 200, 2)
	require.NoError(t, err)
	require.True(t, r1.Acquired)
	require.NotNil(t, r1.ReleaseFunc)

	r2, err := svc.AcquireAPIKeySlot(ctx, 200, 2)
	require.NoError(t, err)
	require.True(t, r2.Acquired)

	r3, err := svc.AcquireAPIKeySlot(ctx, 200, 2)
	require.NoError(t, err)
	require.False(t, r3.Acquired)
	require.Nil(t, r3.ReleaseFunc)

	r1.ReleaseFunc()

	r4, err := svc.AcquireAPIKeySlot(ctx, 200, 2)
	require.NoError(t, err)
	require.True(t, r4.Acquired)
	r2.ReleaseFunc()
	r4.ReleaseFunc()
}

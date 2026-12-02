package handler

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"testing"
	"time"

	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type helperAPIKeyAdmissionCacheStub struct {
	*helperConcurrencyCacheStub
	keyMu     sync.Mutex
	keyActive map[int64]map[string]struct{}
}

func newHelperAPIKeyAdmissionCacheStub(userSeq []bool) *helperAPIKeyAdmissionCacheStub {
	return &helperAPIKeyAdmissionCacheStub{
		helperConcurrencyCacheStub: &helperConcurrencyCacheStub{userSeq: userSeq},
		keyActive:                  make(map[int64]map[string]struct{}),
	}
}

func (s *helperAPIKeyAdmissionCacheStub) AcquireAPIKeySlot(_ context.Context, apiKeyID int64, maxConcurrency int, requestID string) (bool, error) {
	s.keyMu.Lock()
	defer s.keyMu.Unlock()
	if maxConcurrency <= 0 {
		return true, nil
	}
	m := s.keyActive[apiKeyID]
	if m == nil {
		m = make(map[string]struct{})
		s.keyActive[apiKeyID] = m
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

func (s *helperAPIKeyAdmissionCacheStub) ReleaseAPIKeySlot(ctx context.Context, apiKeyID int64, requestID string) error {
	s.keyMu.Lock()
	if m := s.keyActive[apiKeyID]; m != nil {
		delete(m, requestID)
	}
	s.keyMu.Unlock()
	return s.helperConcurrencyCacheStub.ReleaseAPIKeySlot(ctx, apiKeyID, requestID)
}

func TestTryAcquireUserSlotForAPIKeyWithLimit_ReleasesUserSlotOnAPIKeyLimit(t *testing.T) {
	cache := newHelperAPIKeyAdmissionCacheStub([]bool{true, true, true})
	helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, time.Second)
	ctx := context.Background()

	// 第 1 次成功占用用户槽位和 API Key 槽位（上限 1）
	release1, acquired1, err := helper.TryAcquireUserSlotForAPIKeyWithLimit(ctx, 10, 5, 501, 1)
	require.NoError(t, err)
	require.True(t, acquired1)
	require.NotNil(t, release1)

	// 第 2 次用户槽位充足，但 API Key 超限：应回滚刚占用的用户槽位并返回 ConcurrencyError{SlotType: "api_key"}
	release2, acquired2, err := helper.TryAcquireUserSlotForAPIKeyWithLimit(ctx, 10, 5, 501, 1)
	require.Nil(t, release2)
	require.False(t, acquired2)
	require.Error(t, err)

	var concErr *ConcurrencyError
	require.True(t, errors.As(err, &concErr))
	require.Equal(t, "api_key", concErr.SlotType)

	status, errType, errCode, errMsg := concurrencyErrorResponse(err, "user")
	require.Equal(t, http.StatusTooManyRequests, status)
	require.Equal(t, "rate_limit_error", errType)
	require.Equal(t, gatewayConcurrencyLimitCode, errCode)
	require.Contains(t, errMsg, "api_key")

	// 验证第 2 次抢到的 user 槽位被立即回滚
	cache.mu.Lock()
	require.Equal(t, 2, cache.userAcquireCalls)
	require.Equal(t, 1, cache.userReleaseCalls)
	cache.mu.Unlock()

	// 释放第 1 次后，第 3 次应重新成功，且最终所有槽位归零
	release1()
	release3, acquired3, err := helper.TryAcquireUserSlotForAPIKeyWithLimit(ctx, 10, 5, 501, 1)
	require.NoError(t, err)
	require.True(t, acquired3)
	release3()

	cache.mu.Lock()
	require.Equal(t, 3, cache.userAcquireCalls)
	require.Equal(t, 3, cache.userReleaseCalls)
	require.Equal(t, 2, cache.apiKeyReleaseCalls)
	cache.mu.Unlock()
}

func TestWithAPIKeySlotFromGin_RollsBackUserReleaseOnLimit(t *testing.T) {
	cache := newHelperAPIKeyAdmissionCacheStub([]bool{true, true})
	helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, time.Second)

	c1, _ := newHelperTestContext(http.MethodPost, "/v1/messages")
	c1.Set(string(middleware2.ContextKeyAPIKey), &service.APIKey{ID: 777, MaxConcurrency: 1})
	var released1 bool
	rel1, err := helper.withAPIKeySlotFromGin(c1, func() { released1 = true })
	require.NoError(t, err)
	require.NotNil(t, rel1)

	c2, _ := newHelperTestContext(http.MethodPost, "/v1/messages")
	c2.Set(string(middleware2.ContextKeyAPIKey), &service.APIKey{ID: 777, MaxConcurrency: 1})
	var rolledBack2 bool
	rel2, err := helper.withAPIKeySlotFromGin(c2, func() { rolledBack2 = true })
	require.Nil(t, rel2)
	require.Error(t, err)
	require.True(t, rolledBack2)

	var concErr *ConcurrencyError
	require.True(t, errors.As(err, &concErr))
	require.Equal(t, "api_key", concErr.SlotType)

	rel1()
	require.True(t, released1)
}

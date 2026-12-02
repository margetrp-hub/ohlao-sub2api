package service

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type proxyBlastStoreStub struct {
	mu           sync.Mutex
	accounts     []Account
	protectedIDs []int64
	untilMap     map[int64]time.Time
}

func (s *proxyBlastStoreStub) ListByPlatform(_ context.Context, platform string) ([]Account, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Account
	for _, a := range s.accounts {
		if a.Platform == platform {
			out = append(out, a)
		}
	}
	return out, nil
}

func (s *proxyBlastStoreStub) SetTempUnschedulable(_ context.Context, id int64, until time.Time, _ string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.protectedIDs = append(s.protectedIDs, id)
	if s.untilMap == nil {
		s.untilMap = make(map[int64]time.Time)
	}
	s.untilMap[id] = until
	return nil
}

type proxyBlastBlockerStub struct {
	blocked []int64
}

func (b *proxyBlastBlockerStub) BlockAccountScheduling(account *Account, _ time.Time, _ string) {
	b.blocked = append(b.blocked, account.ID)
}
func (b *proxyBlastBlockerStub) ClearAccountSchedulingBlock(int64) {}

func TestProxyBlastRadiusGuard_ProtectsSiblingAccountsOnSameProxy(t *testing.T) {
	p1 := int64(10)
	p2 := int64(20)
	store := &proxyBlastStoreStub{
		accounts: []Account{
			{ID: 1, Platform: PlatformAnthropic, ProxyID: &p1, Status: StatusActive, Schedulable: true},
			{ID: 2, Platform: PlatformAnthropic, ProxyID: &p1, Status: StatusActive, Schedulable: true},
			{ID: 3, Platform: PlatformAnthropic, ProxyID: &p1, Status: StatusActive, Schedulable: true},
			{ID: 4, Platform: PlatformAnthropic, ProxyID: &p2, Status: StatusActive, Schedulable: true},   // 不同代理不受影响
			{ID: 5, Platform: PlatformOpenAI, ProxyID: &p1, Status: StatusActive, Schedulable: true},      // 不同平台不受影响
			{ID: 6, Platform: PlatformAnthropic, ProxyID: &p1, Status: StatusError, Schedulable: false},   // 已错误号忽略
		},
	}
	blocker := &proxyBlastBlockerStub{}
	now := time.Date(2026, 12, 2, 12, 0, 0, 0, time.UTC)
	guard := NewProxyBlastRadiusGuard()
	guard.enabled = true
	guard.now = func() time.Time { return now }

	ctx := context.Background()

	// 第 1 个账号失效（同账号重复报错也仅算 1 个）：不触发连坐
	require.Equal(t, 0, guard.ObserveAuthError(ctx, store, blocker, &store.accounts[0]))
	require.Equal(t, 0, guard.ObserveAuthError(ctx, store, blocker, &store.accounts[0]))
	require.Empty(t, store.protectedIDs)

	// 第 2 个同代理同平台不同账号失效：触发保护，自动暂停同代理剩余活跃兄弟账号（ID=1, ID=3）
	now = now.Add(2 * time.Minute)
	count := guard.ObserveAuthError(ctx, store, blocker, &store.accounts[1])
	require.Equal(t, 2, count)
	require.ElementsMatch(t, []int64{1, 3}, store.protectedIDs)
	require.ElementsMatch(t, []int64{1, 3}, blocker.blocked)
}

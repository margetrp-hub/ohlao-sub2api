package service

import (
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestEmailRateGuardCooldownCapsAndIsolation(t *testing.T) {
	now := time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC)
	var nowMu sync.Mutex
	advance := func(d time.Duration) {
		nowMu.Lock()
		now = now.Add(d)
		nowMu.Unlock()
	}

	guard := NewEmailRateGuard()
	guard.nowFunc = func() time.Time {
		nowMu.Lock()
		defer nowMu.Unlock()
		return now
	}

	// 1. 分类冷却（ops_alert: 10m cooldown, 12/hour）
	ok, reason := guard.Allow(EmailAlertCategoryOpsAlert, "Admin@Example.com")
	require.True(t, ok, reason)

	ok2, reason2 := guard.Allow(EmailAlertCategoryOpsAlert, "admin@example.com")
	require.False(t, ok2)
	require.Contains(t, reason2, "category_cooldown")

	// 不同收件人互不干扰
	okOther, reasonOther := guard.Allow(EmailAlertCategoryOpsAlert, "ops2@example.com")
	require.True(t, okOther, reasonOther)

	// 推进 11 分钟：冷却解除
	advance(11 * time.Minute)
	ok3, reason3 := guard.Allow(EmailAlertCategoryOpsAlert, "admin@example.com")
	require.True(t, ok3, reason3)

	// 2. 分类日上限（cyber_policy: 6h cooldown, 2/day）
	ok4, _ := guard.Allow(EmailAlertCategoryCyberPolicy, "user1@example.com")
	require.True(t, ok4)
	advance(7 * time.Hour)
	ok5, _ := guard.Allow(EmailAlertCategoryCyberPolicy, "user1@example.com")
	require.True(t, ok5)
	advance(7 * time.Hour)
	ok6, reason6 := guard.Allow(EmailAlertCategoryCyberPolicy, "user1@example.com")
	require.False(t, ok6)
	require.Contains(t, reason6, "category_cap")

	// 3. 全局非事务邮件单收件人日上限（10 封/天）
	advance(25 * time.Hour)
	for i := 0; i < emailGuardGlobalNonTransactionalDailyCap; i++ {
		okLoop, rLoop := guard.Allow(EmailAlertCategoryOpsAlert, "flood@example.com")
		require.True(t, okLoop, "attempt=%d reason=%s", i, rLoop)
		advance(11 * time.Minute) // ops_alert 10m 冷却外，2h 内仍计入全局 24h 日上限
	}
	okCap, rCap := guard.Allow(EmailAlertCategoryBalanceNotify, "flood@example.com")
	require.False(t, okCap)
	require.Contains(t, rCap, "global_daily_cap")
}

func TestEmailRateGuardEvictsBoundedAndThreadSafe(t *testing.T) {
	guard := NewEmailRateGuard()
	for i := 0; i < emailGuardInProcessMaxEntries+200; i++ {
		ok, _ := guard.Allow(EmailAlertCategoryOpsAlert, fmt.Sprintf("u%d@example.com", i))
		require.True(t, ok)
	}
	catCnt, globalCnt := guard.entryCounts()
	require.LessOrEqual(t, catCnt, emailGuardInProcessMaxEntries)
	require.LessOrEqual(t, globalCnt, emailGuardInProcessMaxEntries)

	// 并发测试：50 个 goroutine 同时向同一邮箱写，最多放行 1 次（冷却生效）
	var wg sync.WaitGroup
	var allowed atomic.Int64
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if ok, _ := guard.Allow(EmailAlertCategoryViolation, "race@example.com"); ok {
				allowed.Add(1)
			}
		}()
	}
	wg.Wait()
	require.Equal(t, int64(1), allowed.Load())
}

package service

import (
	"context"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultProxyBlastWindow          = 15 * time.Minute
	defaultProxyBlastThreshold       = 2
	defaultProxyBlastCooldown        = 30 * time.Minute
	defaultProxyBlastRearmInterval   = 5 * time.Minute
	proxyBlastProtectionReasonPrefix = "Proxy blast-radius protection: multiple accounts failed authentication on the same proxy"
)

type proxyBlastKey struct {
	proxyID  int64
	platform string
}

type proxyBlastEvent struct {
	accountID int64
	at        time.Time
}

// ProxyBlastAccountStore 定义同代理连坐止损所需最小仓储能力。
type ProxyBlastAccountStore interface {
	ListByPlatform(ctx context.Context, platform string) ([]Account, error)
	SetTempUnschedulable(ctx context.Context, id int64, until time.Time, reason string) error
}

// ProxyBlastRadiusGuard 监听同 (proxy_id, platform) 下的连续认证永久失效事件，
// 一旦同一代理在短窗口内导致 >= threshold 个不同账号被禁用，自动对同代理剩余活跃兄弟账号
// 施以临时停调保护（temp_unschedulable），防止坏代理/脏 IP 在故障转移时连环打死全组账号。
type ProxyBlastRadiusGuard struct {
	enabled       bool
	window        time.Duration
	threshold     int
	cooldown      time.Duration
	rearmInterval time.Duration
	now           func() time.Time

	mu          sync.Mutex
	events      map[proxyBlastKey][]proxyBlastEvent
	lastTrigger map[proxyBlastKey]time.Time
}

// NewProxyBlastRadiusGuard 创建默认读取环境变量配置的代理连坐保护器。
func NewProxyBlastRadiusGuard() *ProxyBlastRadiusGuard {
	enabled := true
	if v := strings.TrimSpace(os.Getenv("OHLAO_PROXY_BLAST_GUARD_ENABLED")); v != "" {
		if strings.EqualFold(v, "false") || v == "0" {
			enabled = false
		}
	}
	threshold := defaultProxyBlastThreshold
	if v, err := strconv.Atoi(strings.TrimSpace(os.Getenv("OHLAO_PROXY_BLAST_GUARD_THRESHOLD"))); err == nil && v >= 2 && v <= 50 {
		threshold = v
	}
	cooldown := defaultProxyBlastCooldown
	if sec, err := strconv.Atoi(strings.TrimSpace(os.Getenv("OHLAO_PROXY_BLAST_GUARD_COOLDOWN_SEC"))); err == nil && sec >= 60 && sec <= 86400 {
		cooldown = time.Duration(sec) * time.Second
	}

	return &ProxyBlastRadiusGuard{
		enabled:       enabled,
		window:        defaultProxyBlastWindow,
		threshold:     threshold,
		cooldown:      cooldown,
		rearmInterval: defaultProxyBlastRearmInterval,
		now:           time.Now,
		events:        make(map[proxyBlastKey][]proxyBlastEvent),
		lastTrigger:   make(map[proxyBlastKey]time.Time),
	}
}

// ObserveAuthError 记录一次永久认证失败；达到阈值时返回保护暂停截止时间并对其余同代理活跃账号执行保护性停调。
// 返回值为本轮成功执行保护性暂停的兄弟账号数。
func (g *ProxyBlastRadiusGuard) ObserveAuthError(
	ctx context.Context,
	store ProxyBlastAccountStore,
	blocker AccountRuntimeBlocker,
	failedAccount *Account,
) int {
	if g == nil || !g.enabled || store == nil || failedAccount == nil {
		return 0
	}
	if failedAccount.ProxyID == nil || *failedAccount.ProxyID <= 0 || strings.TrimSpace(failedAccount.Platform) == "" {
		return 0
	}

	now := g.now()
	key := proxyBlastKey{
		proxyID:  *failedAccount.ProxyID,
		platform: strings.TrimSpace(failedAccount.Platform),
	}

	shouldProtect := g.recordAndCheckLocked(key, failedAccount.ID, now)
	if !shouldProtect {
		return 0
	}

	guardCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()

	candidates, err := store.ListByPlatform(guardCtx, key.platform)
	if err != nil {
		slog.Warn("proxy_blast_guard_list_failed", "proxy_id", key.proxyID, "platform", key.platform, "error", err)
		return 0
	}

	until := now.Add(g.cooldown)
	protected := 0
	for i := range candidates {
		cand := &candidates[i]
		if cand.ID == failedAccount.ID {
			continue
		}
		if cand.ProxyID == nil || *cand.ProxyID != key.proxyID {
			continue
		}
		if cand.Status != StatusActive || !cand.Schedulable {
			continue
		}
		if cand.TempUnschedulableUntil != nil && !cand.TempUnschedulableUntil.Before(until) {
			continue
		}
		if err := store.SetTempUnschedulable(guardCtx, cand.ID, until, proxyBlastProtectionReasonPrefix); err != nil {
			slog.Warn("proxy_blast_guard_protect_failed", "account_id", cand.ID, "proxy_id", key.proxyID, "error", err)
			continue
		}
		if blocker != nil {
			blocker.BlockAccountScheduling(cand, until, proxyBlastProtectionReasonPrefix)
		}
		protected++
	}

	if protected > 0 {
		slog.Warn(
			"proxy_blast_guard_triggered",
			"proxy_id", key.proxyID,
			"platform", key.platform,
			"trigger_account_id", failedAccount.ID,
			"protected_siblings", protected,
			"until", until,
		)
	}
	return protected
}

func (g *ProxyBlastRadiusGuard) recordAndCheckLocked(key proxyBlastKey, accountID int64, now time.Time) bool {
	g.mu.Lock()
	defer g.mu.Unlock()

	cutoff := now.Add(-g.window)
	prev := g.events[key]
	kept := make([]proxyBlastEvent, 0, len(prev)+1)
	seenAccounts := make(map[int64]struct{}, len(prev)+1)

	for _, ev := range prev {
		if ev.at.After(cutoff) {
			kept = append(kept, ev)
			seenAccounts[ev.accountID] = struct{}{}
		}
	}
	kept = append(kept, proxyBlastEvent{accountID: accountID, at: now})
	seenAccounts[accountID] = struct{}{}
	g.events[key] = kept

	if len(seenAccounts) < g.threshold {
		return false
	}
	if last, ok := g.lastTrigger[key]; ok && now.Sub(last) < g.rearmInterval {
		return false
	}
	g.lastTrigger[key] = now
	return true
}

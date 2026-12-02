package service

import (
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
)

const (
	EmailAlertCategoryCyberPolicy     = "cyber_policy"
	EmailAlertCategoryViolation       = "violation"
	EmailAlertCategoryAccountDisabled = "account_disabled"
	EmailAlertCategoryOpsAlert        = "ops_alert"
	EmailAlertCategoryBalanceNotify   = "balance_notify"

	emailGuardCyberPolicyCooldown = 6 * time.Hour
	emailGuardCyberPolicyDailyCap = 2

	emailGuardViolationCooldown = 2 * time.Hour
	emailGuardViolationDailyCap = 4

	emailGuardAccountDisabledCooldown = 24 * time.Hour
	emailGuardAccountDisabledDailyCap = 1

	emailGuardOpsAlertCooldown  = 10 * time.Minute
	emailGuardOpsAlertHourlyCap = 12

	emailGuardBalanceNotifyCooldown = 30 * time.Minute
	emailGuardBalanceNotifyDailyCap = 3

	emailGuardGlobalNonTransactionalDailyCap = 10
	emailGuardDayWindow                      = 24 * time.Hour
	emailGuardHourWindow                     = time.Hour
	emailGuardInProcessMaxEntries            = 10000
)

type emailRatePolicy struct {
	cooldown time.Duration
	window   time.Duration
	capCount int
}

var defaultEmailRatePolicies = map[string]emailRatePolicy{
	EmailAlertCategoryCyberPolicy: {
		cooldown: emailGuardCyberPolicyCooldown,
		window:   emailGuardDayWindow,
		capCount: emailGuardCyberPolicyDailyCap,
	},
	EmailAlertCategoryViolation: {
		cooldown: emailGuardViolationCooldown,
		window:   emailGuardDayWindow,
		capCount: emailGuardViolationDailyCap,
	},
	EmailAlertCategoryAccountDisabled: {
		cooldown: emailGuardAccountDisabledCooldown,
		window:   emailGuardDayWindow,
		capCount: emailGuardAccountDisabledDailyCap,
	},
	EmailAlertCategoryOpsAlert: {
		cooldown: emailGuardOpsAlertCooldown,
		window:   emailGuardHourWindow,
		capCount: emailGuardOpsAlertHourlyCap,
	},
	EmailAlertCategoryBalanceNotify: {
		cooldown: emailGuardBalanceNotifyCooldown,
		window:   emailGuardDayWindow,
		capCount: emailGuardBalanceNotifyDailyCap,
	},
}

type emailRateBucket struct {
	lastSentAt  time.Time
	windowStart time.Time
	count       int
	lastTouched time.Time
}

// EmailRateGuard 保护非事务性告警/风控通知邮件不被异常流量打爆 SMTP 配额，
// 从而避免影响注册验证码、找回密码等核心事务性邮件的正常投递。
type EmailRateGuard struct {
	mu          sync.Mutex
	nowFunc     func() time.Time
	categoryMap map[string]*emailRateBucket
	globalMap   map[string]*emailRateBucket
}

// NewEmailRateGuard 创建非事务告警邮件冷却降频守护器。
func NewEmailRateGuard() *EmailRateGuard {
	return &EmailRateGuard{
		nowFunc:     time.Now,
		categoryMap: make(map[string]*emailRateBucket),
		globalMap:   make(map[string]*emailRateBucket),
	}
}

func normalizeGuardEmail(recipient string) string {
	return strings.ToLower(strings.TrimSpace(recipient))
}

func evictIfOversized(m map[string]*emailRateBucket, now time.Time) {
	if len(m) < emailGuardInProcessMaxEntries {
		return
	}
	cutoff := now.Add(-emailGuardDayWindow)
	for k, v := range m {
		if v == nil || v.lastTouched.Before(cutoff) {
			delete(m, k)
		}
	}
	for len(m) >= emailGuardInProcessMaxEntries {
		var oldestKey string
		var oldestAt time.Time
		for k, v := range m {
			if oldestKey == "" || (v != nil && v.lastTouched.Before(oldestAt)) {
				oldestKey = k
				if v != nil {
					oldestAt = v.lastTouched
				}
			}
		}
		if oldestKey == "" {
			break
		}
		delete(m, oldestKey)
	}
}

// Allow 判断指定非事务告警类别与收件人当前是否允许发送；允许时自动记录本次配额消耗。
func (g *EmailRateGuard) Allow(category, recipient string) (bool, string) {
	if g == nil {
		return true, ""
	}
	normRecipient := normalizeGuardEmail(recipient)
	if normRecipient == "" {
		return true, ""
	}
	normCat := strings.ToLower(strings.TrimSpace(category))
	policy, hasPolicy := defaultEmailRatePolicies[normCat]

	g.mu.Lock()
	defer g.mu.Unlock()

	now := g.nowFunc()

	// 1. 先检查全局非事务性邮件单收件人日上限，避免多个类别叠加轰炸同一邮箱
	gBucket := g.globalMap[normRecipient]
	if gBucket != nil {
		if now.Sub(gBucket.windowStart) >= emailGuardDayWindow {
			gBucket.windowStart = now
			gBucket.count = 0
		}
		if gBucket.count >= emailGuardGlobalNonTransactionalDailyCap {
			return false, fmt.Sprintf("global_daily_cap(%d)", emailGuardGlobalNonTransactionalDailyCap)
		}
	}

	// 2. 再检查分类冷却与分类窗口上限
	catKey := normCat + ":" + normRecipient
	cBucket := g.categoryMap[catKey]
	if hasPolicy && cBucket != nil {
		if policy.cooldown > 0 && !cBucket.lastSentAt.IsZero() && now.Sub(cBucket.lastSentAt) < policy.cooldown {
			return false, fmt.Sprintf("category_cooldown(%s)", policy.cooldown)
		}
		if policy.window > 0 && now.Sub(cBucket.windowStart) >= policy.window {
			cBucket.windowStart = now
			cBucket.count = 0
		}
		if policy.capCount > 0 && cBucket.count >= policy.capCount {
			return false, fmt.Sprintf("category_cap(%d)", policy.capCount)
		}
	}

	// 3. 通过检查：分别登记全局与分类配额消耗
	if gBucket == nil {
		evictIfOversized(g.globalMap, now)
		gBucket = &emailRateBucket{windowStart: now}
		g.globalMap[normRecipient] = gBucket
	}
	gBucket.lastSentAt = now
	gBucket.lastTouched = now
	gBucket.count++

	if cBucket == nil {
		evictIfOversized(g.categoryMap, now)
		cBucket = &emailRateBucket{windowStart: now}
		g.categoryMap[catKey] = cBucket
	}
	cBucket.lastSentAt = now
	cBucket.lastTouched = now
	cBucket.count++

	return true, ""
}

func (g *EmailRateGuard) entryCounts() (int, int) {
	if g == nil {
		return 0, 0
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	return len(g.categoryMap), len(g.globalMap)
}

func logEmailRateGuardSuppressed(category, recipient, reason string) {
	slog.Warn("email_rate_guard_suppressed",
		"category", category,
		"recipient_hash", notificationEmailHash(recipient),
		"reason", reason,
	)
}

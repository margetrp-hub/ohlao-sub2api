package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"go.uber.org/zap"
)

const (
	accountCircuitBreakerReason = "account_circuit_breaker"

	defaultAccountCircuitWindow               = 5 * time.Minute
	defaultAccountCircuitBuckets              = 10
	defaultAccountCircuitMinRequests          = int64(20)
	defaultAccountCircuitErrorRate            = 0.50
	defaultAccountCircuitCooldown             = 60 * time.Second
	defaultAccountCircuitMaxCooldown          = 10 * time.Minute
	defaultAccountCircuitConsecutiveFailures  = int64(5)
	defaultAccountCircuitConsecutiveResetIdle = 30 * time.Minute
)

// AccountCircuitBreakerConfig 控制全平台账号错误率与低 QPS 连续失败熔断器阈值。
type AccountCircuitBreakerConfig struct {
	Enabled              bool
	Window               time.Duration
	Buckets              int
	MinRequests          int64
	ErrorRate            float64
	Cooldown             time.Duration
	MaxCooldown          time.Duration
	ConsecutiveFailures  int64
	ConsecutiveResetIdle time.Duration
}

// DefaultAccountCircuitBreakerConfig 返回带环境变量覆盖的默认全平台熔断配置。
func DefaultAccountCircuitBreakerConfig() AccountCircuitBreakerConfig {
	cfg := AccountCircuitBreakerConfig{
		Enabled:              true,
		Window:               defaultAccountCircuitWindow,
		Buckets:              defaultAccountCircuitBuckets,
		MinRequests:          defaultAccountCircuitMinRequests,
		ErrorRate:            defaultAccountCircuitErrorRate,
		Cooldown:             defaultAccountCircuitCooldown,
		MaxCooldown:          defaultAccountCircuitMaxCooldown,
		ConsecutiveFailures:  defaultAccountCircuitConsecutiveFailures,
		ConsecutiveResetIdle: defaultAccountCircuitConsecutiveResetIdle,
	}

	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_ENABLED")); v != "" {
		if parsed, err := strconv.ParseBool(v); err == nil {
			cfg.Enabled = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_MIN_REQUESTS")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed > 0 {
			cfg.MinRequests = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_ERROR_RATE")); v != "" {
		if parsed, err := strconv.ParseFloat(v, 64); err == nil && parsed > 0 && parsed < 1 {
			cfg.ErrorRate = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_COOLDOWN_SECONDS")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed > 0 {
			cfg.Cooldown = time.Duration(parsed) * time.Second
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_MAX_COOLDOWN_SECONDS")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed > 0 {
			cfg.MaxCooldown = time.Duration(parsed) * time.Second
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_CONSECUTIVE_FAILURES")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed >= 0 {
			cfg.ConsecutiveFailures = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_ACCOUNT_CIRCUIT_BREAKER_CONSECUTIVE_IDLE_MINUTES")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed > 0 {
			cfg.ConsecutiveResetIdle = time.Duration(parsed) * time.Minute
		}
	}
	return cfg
}

type accountCircuitBucket struct {
	epoch  int64
	total  int64
	failed int64
}

type accountCircuitState struct {
	mu                  sync.Mutex
	buckets             []accountCircuitBucket
	cooldownUntil       time.Time
	consecutiveFailures int64
	lastFailureAt       time.Time
	tripStreak          int
}

// AccountCircuitBreaker 是进程内全平台账号自动熔断器。
//
// 针对 500/502/503/504、底层网络/EOF 传输错误以及明确的上游余额耗尽（402/403），
// 兼顾两条触发路径：
//  1. 高 QPS 滑窗错误率：5 分钟窗口内样本 >= MinRequests 且失败率 > ErrorRate；
//  2. 低 QPS 连续失败：相邻失败间隔不超过 ConsecutiveResetIdle（默认 30m）时，
//     连续失败 >= ConsecutiveFailures（默认 5）且中间无成功，直接熔断；
//  3. 半开指数退避：冷却到期后的探活请求若继续失败（期间无成功），立即再次熔断
//     并按 1x → 3x → 6x → MaxCooldown（默认 60s → 180s → 360s → 600s）阶梯退避；
//     任意一次成功立即清空连续失败与退避阶梯，实现充值/上游恢复后秒级自愈。
type AccountCircuitBreaker struct {
	cfg     AccountCircuitBreakerConfig
	nowFunc func() time.Time
	states  sync.Map // int64 -> *accountCircuitState
}

// NewAccountCircuitBreaker 创建全平台账号错误率与连续失败熔断器。
func NewAccountCircuitBreaker(cfg AccountCircuitBreakerConfig) *AccountCircuitBreaker {
	if cfg.Window <= 0 {
		cfg.Window = defaultAccountCircuitWindow
	}
	if cfg.Buckets <= 0 {
		cfg.Buckets = defaultAccountCircuitBuckets
	}
	if cfg.MinRequests <= 0 {
		cfg.MinRequests = defaultAccountCircuitMinRequests
	}
	if cfg.ErrorRate <= 0 || cfg.ErrorRate >= 1 {
		cfg.ErrorRate = defaultAccountCircuitErrorRate
	}
	if cfg.Cooldown <= 0 {
		cfg.Cooldown = defaultAccountCircuitCooldown
	}
	if cfg.MaxCooldown < cfg.Cooldown {
		cfg.MaxCooldown = cfg.Cooldown
	}
	if cfg.ConsecutiveFailures < 0 {
		cfg.ConsecutiveFailures = 0
	}
	if cfg.ConsecutiveResetIdle <= 0 {
		cfg.ConsecutiveResetIdle = defaultAccountCircuitConsecutiveResetIdle
	}
	return &AccountCircuitBreaker{
		cfg:     cfg,
		nowFunc: time.Now,
	}
}

func (b *AccountCircuitBreaker) getOrCreateState(accountID int64) *accountCircuitState {
	if existing, ok := b.states.Load(accountID); ok {
		if st, ok := existing.(*accountCircuitState); ok {
			return st
		}
	}
	created := &accountCircuitState{
		buckets: make([]accountCircuitBucket, b.cfg.Buckets),
	}
	actual, _ := b.states.LoadOrStore(accountID, created)
	if st, ok := actual.(*accountCircuitState); ok {
		return st
	}
	return created
}

func (b *AccountCircuitBreaker) bucketStep() time.Duration {
	step := b.cfg.Window / time.Duration(b.cfg.Buckets)
	if step <= 0 {
		return time.Second
	}
	return step
}

func (b *AccountCircuitBreaker) advanceAndAggregate(st *accountCircuitState, now time.Time, failed bool) (total int64, failedSum int64) {
	step := b.bucketStep()
	epoch := now.UnixNano() / step.Nanoseconds()
	if epoch <= 0 {
		epoch = 1
	}
	idx := int(epoch % int64(len(st.buckets)))
	if idx < 0 {
		idx = -idx
	}

	if st.buckets[idx].epoch != epoch {
		st.buckets[idx] = accountCircuitBucket{epoch: epoch}
	}
	st.buckets[idx].total++
	if failed {
		st.buckets[idx].failed++
	}

	minEpoch := epoch - int64(len(st.buckets)) + 1
	for i := range st.buckets {
		if st.buckets[i].epoch >= minEpoch {
			total += st.buckets[i].total
			failedSum += st.buckets[i].failed
		}
	}
	return total, failedSum
}

func (b *AccountCircuitBreaker) escalatedCooldown(tripStreak int) time.Duration {
	mult := time.Duration(1)
	switch {
	case tripStreak <= 1:
		mult = 1
	case tripStreak == 2:
		mult = 3
	case tripStreak == 3:
		mult = 6
	default:
		return b.cfg.MaxCooldown
	}
	cooldown := b.cfg.Cooldown * mult
	if cooldown > b.cfg.MaxCooldown {
		return b.cfg.MaxCooldown
	}
	return cooldown
}

// RecordSuccess 记录一次成功的账号转发样本（同一请求对同一账号只计 1 次），
// 并立即清零连续失败计数与指数退避阶梯。
func (b *AccountCircuitBreaker) RecordSuccess(accountID int64) {
	if b == nil || !b.cfg.Enabled || accountID <= 0 {
		return
	}
	st := b.getOrCreateState(accountID)
	now := b.nowFunc()
	st.mu.Lock()
	b.advanceAndAggregate(st, now, false)
	st.consecutiveFailures = 0
	st.lastFailureAt = time.Time{}
	st.tripStreak = 0
	st.cooldownUntil = time.Time{}
	st.mu.Unlock()
}

// RecordFailure 记录一次失败的账号转发样本，并在越过熔断阈值且未处于当前冷却周期时返回 tripped=true。
func (b *AccountCircuitBreaker) RecordFailure(accountID int64) (tripped bool, total int64, failed int64, until time.Time) {
	if b == nil || !b.cfg.Enabled || accountID <= 0 {
		return false, 0, 0, time.Time{}
	}
	st := b.getOrCreateState(accountID)
	now := b.nowFunc()

	st.mu.Lock()
	defer st.mu.Unlock()

	total, failed = b.advanceAndAggregate(st, now, true)
	if !st.lastFailureAt.IsZero() && now.Sub(st.lastFailureAt) > b.cfg.ConsecutiveResetIdle {
		st.consecutiveFailures = 0
		st.tripStreak = 0
	}
	st.consecutiveFailures++
	st.lastFailureAt = now

	if !st.cooldownUntil.IsZero() && now.Before(st.cooldownUntil) {
		// 同一冷却窗口内同进程只落库 1 次，避免并发请求重复写 DB
		return false, total, failed, time.Time{}
	}

	rateTripped := total >= b.cfg.MinRequests && total > 0 && float64(failed)/float64(total) > b.cfg.ErrorRate
	consecutiveTripped := b.cfg.ConsecutiveFailures > 0 && st.consecutiveFailures >= b.cfg.ConsecutiveFailures
	halfOpenProbeFailed := st.tripStreak > 0 && !st.cooldownUntil.IsZero() && !now.Before(st.cooldownUntil)
	if !rateTripped && !consecutiveTripped && !halfOpenProbeFailed {
		return false, total, failed, time.Time{}
	}

	st.tripStreak++
	until = now.Add(b.escalatedCooldown(st.tripStreak))
	st.cooldownUntil = until
	if !rateTripped && st.consecutiveFailures > failed {
		failed = st.consecutiveFailures
		if total < failed {
			total = failed
		}
	}
	return true, total, failed, until
}

// IsUpstreamInsufficientBalanceError 识别上游中转/供应商明确的余额或额度耗尽响应
// （典型为 HTTP 402，或 403/400 携带 insufficient balance / insufficient account balance 等文案）。
// 严格排除内容安全策略拦截，避免误将提示词安全拒答归类为账号欠费。
func IsUpstreamInsufficientBalanceError(statusCode int, responseBody []byte) bool {
	if statusCode != http.StatusPaymentRequired && statusCode != http.StatusForbidden && statusCode != http.StatusBadRequest {
		return false
	}
	if len(responseBody) > 0 {
		if isGrokContentPolicyRejection(statusCode, responseBody) || isOpenAIUpstreamSafetyRefusal(statusCode, responseBody) {
			return false
		}
		if hit, _, _ := detectOpenAICyberPolicy(responseBody); hit {
			return false
		}
	}
	if statusCode == http.StatusPaymentRequired {
		return true
	}
	if len(responseBody) == 0 {
		return false
	}

	parts := []string{
		extractUpstreamErrorCode(responseBody),
		extractUpstreamErrorMessage(responseBody),
		grokUpstreamErrorCode(responseBody),
		grokUpstreamErrorMessage(responseBody),
	}
	raw := string(responseBody)
	if len(raw) > 2048 {
		raw = raw[:2048]
	}
	parts = append(parts, raw)
	low := strings.ToLower(strings.Join(parts, " "))

	for _, marker := range []string{
		"insufficient account balance",
		"insufficient balance",
		"insufficient_balance",
		"insufficient_quota",
		"insufficient quota",
		"insufficient credits",
		"insufficient credit",
		"credit balance",
		"run out of credits",
		"out of credits",
		"spending limit",
		"billing hard limit",
		"余额不足",
		"欠费",
		"需要付费",
	} {
		if strings.Contains(low, marker) {
			return true
		}
	}
	return false
}

// classifyAccountCircuitFailure 过滤掉客户端取消、限流/过载自有冷却、凭据失效和请求级故障，
// 保留确实归因于账号上游不健康（5xx、底层传输错误或明确余额耗尽 402/403）的样本。
func classifyAccountCircuitFailure(err error) (int, []byte, bool) {
	if err == nil || errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return 0, nil, false
	}

	var failoverErr *UpstreamFailoverError
	if errors.As(err, &failoverErr) {
		if failoverErr.IsCredentialFailure() ||
			failoverErr.RequestScopedTransient ||
			failoverErr.Scope == GatewayFailureScopeRequest ||
			failoverErr.Scope == GatewayFailureScopeProvider ||
			failoverErr.StatusCode == http.StatusTooManyRequests ||
			failoverErr.StatusCode == 529 {
			return failoverErr.StatusCode, failoverErr.ResponseBody, false
		}
		if failoverErr.StatusCode >= http.StatusInternalServerError ||
			failoverErr.StatusCode == 0 ||
			IsUpstreamInsufficientBalanceError(failoverErr.StatusCode, failoverErr.ResponseBody) {
			return failoverErr.StatusCode, failoverErr.ResponseBody, true
		}
		return failoverErr.StatusCode, failoverErr.ResponseBody, false
	}

	var imageErr *OpenAIImagesUpstreamError
	if errors.As(err, &imageErr) {
		body := []byte(strings.TrimSpace(imageErr.Message))
		if imageErr.StatusCode >= http.StatusInternalServerError ||
			IsUpstreamInsufficientBalanceError(imageErr.StatusCode, body) {
			return imageErr.StatusCode, body, true
		}
		return imageErr.StatusCode, body, false
	}
	return 0, nil, false
}

func (s *RateLimitService) getAccountCircuitBreaker() *AccountCircuitBreaker {
	if s == nil {
		return nil
	}
	s.accountCircuitBreakerOnce.Do(func() {
		if s.accountCircuitBreaker == nil {
			s.accountCircuitBreaker = NewAccountCircuitBreaker(DefaultAccountCircuitBreakerConfig())
		}
	})
	return s.accountCircuitBreaker
}

// ObserveAccountCircuitSuccess 向全平台熔断器汇报一次账号转发成功样本。
func (s *RateLimitService) ObserveAccountCircuitSuccess(account *Account) {
	if s == nil || account == nil || account.ID <= 0 {
		return
	}
	if breaker := s.getAccountCircuitBreaker(); breaker != nil {
		breaker.RecordSuccess(account.ID)
	}
}

// ObserveAccountCircuitFailure 向全平台熔断器汇报一次账号转发失败样本；触发熔断时自动临时摘除账号。
func (s *RateLimitService) ObserveAccountCircuitFailure(ctx context.Context, account *Account, upstreamErr error) bool {
	if s == nil || account == nil || account.ID <= 0 || upstreamErr == nil {
		return false
	}
	statusCode, responseBody, eligible := classifyAccountCircuitFailure(upstreamErr)
	if !eligible {
		return false
	}
	breaker := s.getAccountCircuitBreaker()
	if breaker == nil {
		return false
	}
	tripped, total, failed, until := breaker.RecordFailure(account.ID)
	if !tripped {
		return false
	}

	now := breaker.nowFunc()
	state := &TempUnschedState{
		UntilUnix:            until.Unix(),
		TriggeredAtUnix:      now.Unix(),
		StatusCode:           statusCode,
		MatchedKeyword:       accountCircuitBreakerReason,
		RuleIndex:            -1,
		ErrorMessage:         truncateTempUnschedMessage(responseBody, tempUnschedMessageMaxBytes),
		TriggerCount:         failed,
		TriggerThreshold:     int(total),
		TriggerWindowMinutes: int(breaker.cfg.Window.Minutes()),
	}
	reasonBytes, _ := json.Marshal(state)
	reason := string(reasonBytes)
	if reason == "" {
		reason = fmt.Sprintf("%s: %d/%d failures", accountCircuitBreakerReason, failed, total)
	}

	persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	if s.accountRepo != nil {
		if err := s.accountRepo.SetTempUnschedulable(persistCtx, account.ID, until, reason); err != nil {
			logger.L().Warn("account.circuit_breaker_persist_failed", zap.Int64("account_id", account.ID), zap.Error(err))
			return false
		}
	}

	if account.TempUnschedulableUntil == nil || account.TempUnschedulableUntil.Before(until) {
		account.TempUnschedulableUntil = &until
		account.TempUnschedulableReason = reason
	}
	s.notifyAccountSchedulingBlocked(account, until, accountCircuitBreakerReason)
	if s.tempUnschedCache != nil {
		if err := s.tempUnschedCache.SetTempUnsched(persistCtx, account.ID, state); err != nil {
			logger.L().Warn("account.circuit_breaker_cache_failed", zap.Int64("account_id", account.ID), zap.Error(err))
		}
	}
	logger.L().Warn("account.circuit_breaker_tripped",
		zap.Int64("account_id", account.ID),
		zap.String("platform", account.Platform),
		zap.Int64("failed_samples", failed),
		zap.Int64("total_samples", total),
		zap.Int("upstream_status", statusCode),
		zap.Time("until", until),
	)
	return true
}

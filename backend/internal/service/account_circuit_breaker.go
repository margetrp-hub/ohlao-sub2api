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

	defaultAccountCircuitWindow      = 5 * time.Minute
	defaultAccountCircuitBuckets     = 10
	defaultAccountCircuitMinRequests = int64(20)
	defaultAccountCircuitErrorRate   = 0.50
	defaultAccountCircuitCooldown    = 60 * time.Second
)

// AccountCircuitBreakerConfig 控制全平台账号错误率熔断器阈值。
type AccountCircuitBreakerConfig struct {
	Enabled     bool
	Window      time.Duration
	Buckets     int
	MinRequests int64
	ErrorRate   float64
	Cooldown    time.Duration
}

// DefaultAccountCircuitBreakerConfig 返回带环境变量覆盖的默认全平台熔断配置。
func DefaultAccountCircuitBreakerConfig() AccountCircuitBreakerConfig {
	cfg := AccountCircuitBreakerConfig{
		Enabled:     true,
		Window:      defaultAccountCircuitWindow,
		Buckets:     defaultAccountCircuitBuckets,
		MinRequests: defaultAccountCircuitMinRequests,
		ErrorRate:   defaultAccountCircuitErrorRate,
		Cooldown:    defaultAccountCircuitCooldown,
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
	return cfg
}

type accountCircuitBucket struct {
	epoch  int64
	total  int64
	failed int64
}

type accountCircuitState struct {
	mu            sync.Mutex
	buckets       []accountCircuitBucket
	cooldownUntil time.Time
}

// AccountCircuitBreaker 是进程内全平台账号错误率自动熔断器。
//
// 针对 500/502/503/504 及底层网络/EOF 传输错误，在每个账号独立的 5 分钟
// 滑动窗口内统计请求样本；当样本数 >= MinRequests 且失败率严格超过 ErrorRate 时，
// 触发一次冷却并将账号标记为临时不可调度（复用原生 temp_unschedulable），
// 冷却期满后自动自愈，避免故障账号触发重试风暴。
type AccountCircuitBreaker struct {
	cfg     AccountCircuitBreakerConfig
	nowFunc func() time.Time
	states  sync.Map // int64 -> *accountCircuitState
}

// NewAccountCircuitBreaker 创建全平台账号错误率熔断器。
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

// RecordSuccess 记录一次成功的账号转发样本（同一请求对同一账号只计 1 次）。
func (b *AccountCircuitBreaker) RecordSuccess(accountID int64) {
	if b == nil || !b.cfg.Enabled || accountID <= 0 {
		return
	}
	st := b.getOrCreateState(accountID)
	now := b.nowFunc()
	st.mu.Lock()
	b.advanceAndAggregate(st, now, false)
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
	if total < b.cfg.MinRequests || total == 0 {
		return false, total, failed, time.Time{}
	}
	if float64(failed)/float64(total) <= b.cfg.ErrorRate {
		return false, total, failed, time.Time{}
	}
	if !st.cooldownUntil.IsZero() && now.Before(st.cooldownUntil) {
		// 同一冷却窗口内同进程只落库 1 次，避免并发请求重复写 DB
		return false, total, failed, time.Time{}
	}

	until = now.Add(b.cfg.Cooldown)
	st.cooldownUntil = until
	return true, total, failed, until
}

// classifyAccountCircuitFailure 过滤掉客户端取消、限流/过载自有冷却、凭据失效和请求级故障，
// 仅保留确实归因于账号上游不健康（5xx 或底层传输错误）的样本。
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
		if failoverErr.StatusCode >= http.StatusInternalServerError || failoverErr.StatusCode == 0 {
			return failoverErr.StatusCode, failoverErr.ResponseBody, true
		}
		return failoverErr.StatusCode, failoverErr.ResponseBody, false
	}

	var imageErr *OpenAIImagesUpstreamError
	if errors.As(err, &imageErr) {
		if imageErr.StatusCode >= http.StatusInternalServerError {
			return imageErr.StatusCode, []byte(strings.TrimSpace(imageErr.Message)), true
		}
		return imageErr.StatusCode, []byte(strings.TrimSpace(imageErr.Message)), false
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

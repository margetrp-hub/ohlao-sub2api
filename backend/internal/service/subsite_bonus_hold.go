package service

import (
	"context"
	"math"
	"strconv"
	"strings"
	"sync"
	"time"
)

const defaultSubsiteBonusHoldTTL = 15 * time.Minute

type subsiteBonusHoldKey struct {
	subsiteID int64
	userID    int64
}

type subsiteBonusHoldEntry struct {
	amount    float64
	expiresAt time.Time
}

// subsiteBonusHoldStore 进程内原子赠金在途预占存储，用于在未启用 Redis 时保护并发不超扣，并在单测中直接验证。
type subsiteBonusHoldStore struct {
	mu    sync.Mutex
	holds map[subsiteBonusHoldKey]map[string]subsiteBonusHoldEntry
}

func newSubsiteBonusHoldStore() *subsiteBonusHoldStore {
	return &subsiteBonusHoldStore{
		holds: make(map[subsiteBonusHoldKey]map[string]subsiteBonusHoldEntry),
	}
}

func (s *subsiteBonusHoldStore) purgeLocked(key subsiteBonusHoldKey, now time.Time) map[string]subsiteBonusHoldEntry {
	entries := s.holds[key]
	if len(entries) == 0 {
		return entries
	}
	for id, entry := range entries {
		if !entry.expiresAt.After(now) {
			delete(entries, id)
		}
	}
	if len(entries) == 0 {
		delete(s.holds, key)
		return nil
	}
	return entries
}

func (s *subsiteBonusHoldStore) Reserve(subsiteID, userID int64, requestID string, balance, amount float64, ttl time.Duration) (bool, float64) {
	if s == nil || subsiteID <= 0 || userID == 0 || requestID == "" {
		return false, 0
	}
	if ttl <= 0 {
		ttl = defaultSubsiteBonusHoldTTL
	}
	if amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
		return false, 0
	}
	now := time.Now()
	key := subsiteBonusHoldKey{subsiteID: subsiteID, userID: userID}

	s.mu.Lock()
	defer s.mu.Unlock()
	entries := s.purgeLocked(key, now)

	var otherSum float64
	for id, entry := range entries {
		if id == requestID {
			continue
		}
		otherSum += entry.amount
	}
	available := balance - otherSum
	if balance <= 0 || available <= 0 || available+1e-12 < amount {
		return false, otherSum
	}
	if entries == nil {
		entries = make(map[string]subsiteBonusHoldEntry)
		s.holds[key] = entries
	}
	entries[requestID] = subsiteBonusHoldEntry{
		amount:    amount,
		expiresAt: now.Add(ttl),
	}
	return true, otherSum + amount
}

func (s *subsiteBonusHoldStore) Release(subsiteID, userID int64, requestID string) {
	if s == nil || subsiteID <= 0 || userID == 0 || requestID == "" {
		return
	}
	key := subsiteBonusHoldKey{subsiteID: subsiteID, userID: userID}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries := s.holds[key]
	if entries == nil {
		return
	}
	delete(entries, requestID)
	if len(entries) == 0 {
		delete(s.holds, key)
	}
}

func (s *subsiteBonusHoldStore) HeldTotal(subsiteID, userID int64) float64 {
	if s == nil || subsiteID <= 0 || userID <= 0 {
		return 0
	}
	now := time.Now()
	key := subsiteBonusHoldKey{subsiteID: subsiteID, userID: userID}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries := s.purgeLocked(key, now)
	var sum float64
	for _, entry := range entries {
		sum += entry.amount
	}
	return sum
}

func inflightSubsiteBonusScope(subsiteID, userID int64) string {
	return "subsite_bonus:" + strconv.FormatInt(subsiteID, 10) + ":" + strconv.FormatInt(userID, 10)
}

func inflightSubsiteOwnerFeeScope(subsiteID int64) string {
	return "subsite_owner_fee:" + strconv.FormatInt(subsiteID, 10)
}

// ReserveSubsiteOwnerFeeHold 对分站站长侧赠金服务费资金池做原子在途预占（使用 userID=-1 隔离进程内桶），
// 防止并发长上下文请求击穿站长小额钱包制造巨额 debt_balance 坏账。
func (s *BillingCacheService) ReserveSubsiteOwnerFeeHold(
	ctx context.Context,
	subsiteID int64,
	requestID string,
	ownerAvailable, feeEstimate float64,
	ttl time.Duration,
) error {
	if s == nil {
		return ErrBillingServiceUnavailable
	}
	reqID := strings.TrimSpace(requestID)
	if subsiteID <= 0 || reqID == "" || feeEstimate < 0 || math.IsNaN(feeEstimate) || math.IsInf(feeEstimate, 0) {
		return ErrSubsiteInvalidInput
	}
	if feeEstimate <= 0 {
		return nil
	}
	if ownerAvailable <= 0 || ownerAvailable+1e-12 < feeEstimate {
		return ErrSubsiteOwnerFeeFundsInsufficient
	}
	if ttl <= 0 {
		ttl = defaultSubsiteBonusHoldTTL
	}
	if sc, ok := s.cache.(InflightScopeReservationCache); ok && sc != nil {
		scope := inflightSubsiteOwnerFeeScope(subsiteID)
		otherPending, err := sc.ReserveInflightScope(ctx, scope, reqID, feeEstimate, ttl)
		if err == nil {
			if (ownerAvailable-otherPending)+1e-12 < feeEstimate {
				_ = sc.ReleaseInflightScope(context.WithoutCancel(ctx), scope, reqID)
				return ErrSubsiteOwnerFeeFundsInsufficient
			}
			return nil
		}
	}
	store := s.ensureBonusHoldStore()
	if allowed, _ := store.Reserve(subsiteID, -1, reqID, ownerAvailable, feeEstimate, ttl); !allowed {
		return ErrSubsiteOwnerFeeFundsInsufficient
	}
	return nil
}

// ReleaseSubsiteOwnerFeeHold 幂等释放站长侧赠金服务费在途预占。
func (s *BillingCacheService) ReleaseSubsiteOwnerFeeHold(ctx context.Context, subsiteID int64, requestID string) {
	if s == nil || subsiteID <= 0 {
		return
	}
	reqID := strings.TrimSpace(requestID)
	if reqID == "" {
		return
	}
	if sc, ok := s.cache.(InflightScopeReservationCache); ok && sc != nil {
		relCtx := ctx
		if relCtx == nil {
			relCtx = context.Background()
		}
		_ = sc.ReleaseInflightScope(relCtx, inflightSubsiteOwnerFeeScope(subsiteID), reqID)
	}
	if store := s.ensureBonusHoldStore(); store != nil {
		store.Release(subsiteID, -1, reqID)
	}
}

func (s *BillingCacheService) ensureBonusHoldStore() *subsiteBonusHoldStore {
	if s == nil {
		return nil
	}
	s.bonusHoldsMu.Lock()
	defer s.bonusHoldsMu.Unlock()
	if s.bonusHolds == nil {
		s.bonusHolds = newSubsiteBonusHoldStore()
	}
	return s.bonusHolds
}

// ReserveSubsiteBonusHold 对指定 (subsiteID, userID) 赠金钱包进行原子在途预占，防止并发请求超扣。
func (s *BillingCacheService) ReserveSubsiteBonusHold(
	ctx context.Context,
	subsiteID, userID int64,
	requestID string,
	balance, amount float64,
	ttl time.Duration,
) error {
	if s == nil {
		return ErrBillingServiceUnavailable
	}
	reqID := strings.TrimSpace(requestID)
	if subsiteID <= 0 || userID <= 0 || reqID == "" || amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
		return ErrSubsiteInvalidInput
	}
	if balance <= 0 || balance+1e-12 < amount {
		return ErrSubsiteBonusInsufficient
	}
	if ttl <= 0 {
		ttl = defaultSubsiteBonusHoldTTL
	}

	if sc, ok := s.cache.(InflightScopeReservationCache); ok && sc != nil {
		scope := inflightSubsiteBonusScope(subsiteID, userID)
		otherPending, err := sc.ReserveInflightScope(ctx, scope, reqID, amount, ttl)
		if err == nil {
			if (balance-otherPending)+1e-12 < amount {
				_ = sc.ReleaseInflightScope(context.WithoutCancel(ctx), scope, reqID)
				return ErrSubsiteBonusInsufficient
			}
			return nil
		}
		// Redis 执行失败时回落进程内预占，不直接放弃并发隔离。
	}

	store := s.ensureBonusHoldStore()
	if allowed, _ := store.Reserve(subsiteID, userID, reqID, balance, amount, ttl); !allowed {
		return ErrSubsiteBonusInsufficient
	}
	return nil
}

// ReleaseSubsiteBonusHold 幂等释放赠金在途预占。
func (s *BillingCacheService) ReleaseSubsiteBonusHold(ctx context.Context, subsiteID, userID int64, requestID string) {
	if s == nil || subsiteID <= 0 || userID <= 0 {
		return
	}
	reqID := strings.TrimSpace(requestID)
	if reqID == "" {
		return
	}
	if sc, ok := s.cache.(InflightScopeReservationCache); ok && sc != nil {
		relCtx := ctx
		if relCtx == nil {
			relCtx = context.Background()
		}
		_ = sc.ReleaseInflightScope(relCtx, inflightSubsiteBonusScope(subsiteID, userID), reqID)
	}
	if store := s.ensureBonusHoldStore(); store != nil {
		store.Release(subsiteID, userID, reqID)
	}
}

// GetSubsiteBonusHeldTotal 返回指定分站赠金钱包当前活跃在途预占金额合计。
func (s *BillingCacheService) GetSubsiteBonusHeldTotal(ctx context.Context, subsiteID, userID int64) float64 {
	if s == nil || subsiteID <= 0 || userID <= 0 {
		return 0
	}
	if pr, ok := s.cache.(InflightScopePendingReader); ok && pr != nil {
		if pending, err := pr.GetInflightScopePending(ctx, inflightSubsiteBonusScope(subsiteID, userID)); err == nil {
			return pending
		}
	}
	if store := s.ensureBonusHoldStore(); store != nil {
		return store.HeldTotal(subsiteID, userID)
	}
	return 0
}

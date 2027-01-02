package handler

import (
	"context"
	"errors"
	"strings"
	"sync"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// OHLAO-specific helpers extracted from openai_gateway_handler.go to keep
// upstream merge conflict surfaces minimal. Keep only 1–3 line hook calls in
// openai_gateway_handler.go.

type openAIWSTurnInflightHold struct {
	ctx  context.Context
	done func()
}

type openAIWSTurnInflightManager struct {
	mu        sync.Mutex
	holds     map[int]openAIWSTurnInflightHold
	estimates map[int]service.InflightEstimateRequest
}

func (m *openAIWSTurnInflightManager) setHold(turn int, ctx context.Context, done func()) {
	if done == nil {
		done = inflightNoop
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.holds == nil {
		m.holds = make(map[int]openAIWSTurnInflightHold, 2)
	}
	if prev, ok := m.holds[turn]; ok && prev.done != nil {
		prev.done()
	}
	m.holds[turn] = openAIWSTurnInflightHold{ctx: ctx, done: done}
}

func (m *openAIWSTurnInflightManager) hasHold(turn int) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.holds[turn]
	return ok
}

func (m *openAIWSTurnInflightManager) contextOr(turn int, fallback context.Context) context.Context {
	m.mu.Lock()
	defer m.mu.Unlock()
	if hold, ok := m.holds[turn]; ok && hold.ctx != nil {
		return hold.ctx
	}
	return fallback
}

func (m *openAIWSTurnInflightManager) releaseHold(turn int) {
	m.mu.Lock()
	hold, ok := m.holds[turn]
	if ok {
		delete(m.holds, turn)
	}
	m.mu.Unlock()
	if ok && hold.done != nil {
		hold.done()
	}
}

func (m *openAIWSTurnInflightManager) releaseAll() {
	m.mu.Lock()
	holds := m.holds
	m.holds = nil
	m.estimates = nil
	m.mu.Unlock()
	for _, hold := range holds {
		if hold.done != nil {
			hold.done()
		}
	}
}

func (m *openAIWSTurnInflightManager) setEstimate(turn int, req service.InflightEstimateRequest) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.estimates == nil {
		m.estimates = make(map[int]service.InflightEstimateRequest, 2)
	}
	for t := range m.estimates {
		if t < turn-1 {
			delete(m.estimates, t)
		}
	}
	m.estimates[turn] = req
}

func (m *openAIWSTurnInflightManager) takeEstimate(turn int, fallbackModel string) service.InflightEstimateRequest {
	m.mu.Lock()
	defer m.mu.Unlock()
	if req, ok := m.estimates[turn]; ok {
		delete(m.estimates, turn)
		return req
	}
	return tokenInflightEstimate(fallbackModel, nil)
}

func openAIWSBillingCloseError(err error) error {
	if err == nil {
		return nil
	}
	switch {
	case errors.Is(err, service.ErrInsufficientBalance):
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "insufficient balance", err)
	case errors.Is(err, service.ErrAPIKeyQuotaExhausted):
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key quota exhausted", err)
	case errors.Is(err, service.ErrAPIKeyExpired):
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key expired", err)
	case errors.Is(err, service.ErrSubscriptionInvalid):
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "subscription is invalid or expired", err)
	case errors.Is(err, service.ErrDailyLimitExceeded),
		errors.Is(err, service.ErrWeeklyLimitExceeded),
		errors.Is(err, service.ErrMonthlyLimitExceeded),
		errors.Is(err, service.ErrAPIKeyRateLimit5hExceeded),
		errors.Is(err, service.ErrAPIKeyRateLimit1dExceeded),
		errors.Is(err, service.ErrAPIKeyRateLimit7dExceeded),
		errors.Is(err, service.ErrUserPlatformDailyQuotaExhausted),
		errors.Is(err, service.ErrUserPlatformWeeklyQuotaExhausted),
		errors.Is(err, service.ErrUserPlatformMonthlyQuotaExhausted):
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "usage quota exceeded", err)
	case errors.Is(err, service.ErrGroupRPMExceeded), errors.Is(err, service.ErrUserRPMExceeded):
		return service.NewOpenAIWSClientCloseError(coderws.StatusTryAgainLater, "rate limit exceeded, please retry later", err)
	default:
		return service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "billing check failed", err)
	}
}

func validateOpenAIWSTurnAuthorization(ctx context.Context, apiKeyService *service.APIKeyService, connKey, latestKey *service.APIKey, lookupErr error) (*service.APIKey, error) {
	if errors.Is(lookupErr, service.ErrAPIKeyNotFound) {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key is no longer valid", lookupErr)
	}
	checkKey := connKey
	if lookupErr == nil && latestKey != nil {
		checkKey = latestKey
	}
	if checkKey == nil {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key is no longer valid", nil)
	}
	if checkKey.Status == service.StatusAPIKeyQuotaExhausted || checkKey.IsQuotaExhausted() {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key quota exhausted", service.ErrAPIKeyQuotaExhausted)
	}
	if checkKey.Status == service.StatusAPIKeyExpired || checkKey.IsExpired() {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key expired", service.ErrAPIKeyExpired)
	}
	if !checkKey.IsActive() {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key is disabled", nil)
	}
	if checkKey.User == nil || !checkKey.User.IsActive() {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "user account is not active", nil)
	}
	if checkKey.GroupID == nil || checkKey.Group == nil || strings.EqualFold(checkKey.Group.Status, "deleted") || !checkKey.Group.IsActive() {
		return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key group is unavailable", nil)
	}
	// Align BeforeTurn eligibility/reservation group with the connection's billing group
	// (matching adoptOpenAIWSTurnBillingGroup used by AfterTurn) so moving a key mid-connection
	// cannot create a BeforeTurn/AfterTurn split-brain (e.g. bonus_only bypass), while preserving
	// upstream's connection-scoped group contract and inheriting connKey.Membership.
	effectiveKey := checkKey
	groupSwitched := connKey != nil && connKey.GroupID != nil && connKey.Group != nil &&
		(checkKey.GroupID == nil || *checkKey.GroupID != *connKey.GroupID)
	needMembership := checkKey.Membership == nil && connKey != nil && connKey.Membership != nil
	if groupSwitched || needMembership {
		keyCopy := *checkKey
		if groupSwitched {
			keyCopy.GroupID = connKey.GroupID
			keyCopy.Group = connKey.Group
		}
		if needMembership {
			keyCopy.Membership = connKey.Membership
		}
		effectiveKey = &keyCopy
	}
	if apiKeyService != nil {
		if allowed, subsiteUnavailable := apiKeyService.ValidateAPIKeyGroupAllowedRuntime(ctx, checkKey); !allowed {
			if subsiteUnavailable {
				return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "subsite group is no longer available", nil)
			}
			return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key group is not allowed for this user", nil)
		}
		if groupSwitched {
			if allowed, subsiteUnavailable := apiKeyService.ValidateAPIKeyGroupAllowedRuntime(ctx, effectiveKey); !allowed {
				if subsiteUnavailable {
					return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "subsite group is no longer available", nil)
				}
				return nil, service.NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation, "api key group is not allowed for this user", nil)
			}
		}
	}
	return effectiveKey, nil
}

func (h *OpenAIGatewayHandler) checkOpenAIWSTurnBillingAndInflight(
	wsAttemptCtx context.Context,
	turnBillingCtx context.Context,
	checkKey *service.APIKey,
	subscription *service.UserSubscription,
	reqModel string,
	turn int,
	turnInflight *openAIWSTurnInflightManager,
	releaseTurnSlots func(),
	checkSimpleModeTurnBilling func(context.Context) error,
) error {
	if h.cfg != nil && h.cfg.RunMode == config.RunModeSimple {
		if checkSimpleModeTurnBilling != nil {
			if err := checkSimpleModeTurnBilling(wsAttemptCtx); err != nil {
				releaseTurnSlots()
				return err
			}
		}
	} else if h.billingCacheService != nil {
		if err := h.billingCacheService.CheckBillingEligibility(turnBillingCtx, checkKey.User, checkKey, checkKey.Group, subscription, service.QuotaPlatform(wsAttemptCtx, checkKey)); err != nil {
			releaseTurnSlots()
			return openAIWSBillingCloseError(err)
		}
	}
	turnInflight.releaseHold(turn)
	estReq := turnInflight.takeEstimate(turn, reqModel)
	turnInflightCtx, turnInflightDone, inflightErr := reserveInflightBalanceCtx(turnBillingCtx, h.billingCacheService, h.gatewayService, checkKey, subscription, estReq)
	if inflightErr != nil {
		releaseTurnSlots()
		return openAIWSBillingCloseError(inflightErr)
	}
	turnInflight.setHold(turn, turnInflightCtx, turnInflightDone)
	return nil
}

func (h *OpenAIGatewayHandler) handleOpenAISensitivePassthroughError(
	c *gin.Context,
	statusCode int,
	responseBody []byte,
	msg string,
	streamStarted bool,
) bool {
	if !service.IsSensitiveUpstreamFinancialOrCredentialError(statusCode, responseBody, msg) {
		return false
	}
	service.SetOpsUpstreamError(c, statusCode, msg, "")
	status, errType, errMsg := h.mapUpstreamError(statusCode)
	h.handleStreamingAwareError(c, status, errType, errMsg, streamStarted)
	return true
}

// observeOpenAIFailoverOnClientGone ensures that an upstream failure ALREADY
// returned before client disconnect (499) is still reported to the circuit
// breaker, health breaker, group fallback, and scheduler before aborting failover.
func (h *OpenAIGatewayHandler) observeOpenAIFailoverOnClientGone(
	c *gin.Context,
	account *service.Account,
	model string,
	requireCompact bool,
	err error,
) {
	if h == nil || h.gatewayService == nil || account == nil || err == nil {
		return
	}
	var failoverErr *service.UpstreamFailoverError
	if !errors.As(err, &failoverErr) {
		return
	}
	ctx := context.Background()
	if c != nil && c.Request != nil {
		ctx = c.Request.Context()
	}
	observeGroupFallbackError(ctx, failoverErr)
	if failoverErr.Reason != service.OpenAIRequestFilteredReason {
		h.gatewayService.ObserveOpenAIAccountHealthFailure(ctx, account, err)
		h.gatewayService.ObserveOpenAIAccountCircuitFailure(ctx, account, err)
	}
	if failoverErr.ShouldReportAccountScheduleFailure() {
		h.gatewayService.ReportOpenAIAccountScheduleResult(account, openAIAccountScheduleModel(c, account, model, requireCompact, nil), false, nil, err)
	}
}

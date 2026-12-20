package service

import (
	"context"
	"sync/atomic"
	"time"
)

type requestGroupPricingKey struct{}
type groupFallbackUnknownKey struct{}
type groupFallbackUserRPMKey struct{}

// WithGroupFallbackRequest shares request-wide accounting across group attempts.
// Group-specific admission still runs for every candidate; one incoming request
// consumes the user's global RPM counter only once.
func WithGroupFallbackRequest(ctx context.Context) context.Context {
	return context.WithValue(ctx, groupFallbackUserRPMKey{}, &atomic.Bool{})
}

func countGroupFallbackUserRPM(ctx context.Context) bool {
	if ctx == nil {
		return true
	}
	counted, _ := ctx.Value(groupFallbackUserRPMKey{}).(*atomic.Bool)
	return counted == nil || counted.CompareAndSwap(false, true)
}

// WithGroupFallbackSafety starts one group's acceptance-evidence scope. Values
// survive detached upstream contexts and internal provider retries.
func WithGroupFallbackSafety(ctx context.Context) context.Context {
	return context.WithValue(ctx, groupFallbackUnknownKey{}, &atomic.Bool{})
}

func MarkGroupFallbackAcceptanceUnknown(ctx context.Context) {
	if ctx == nil {
		return
	}
	if unknown, ok := ctx.Value(groupFallbackUnknownKey{}).(*atomic.Bool); ok {
		unknown.Store(true)
	}
}

func GroupFallbackAcceptanceUnknown(ctx context.Context) bool {
	if ctx == nil {
		return false
	}
	unknown, _ := ctx.Value(groupFallbackUnknownKey{}).(*atomic.Bool)
	return unknown != nil && unknown.Load()
}

// RequestGroupPricing is immutable request-local pricing evidence. It is copied
// into asynchronous billing contexts, so sorting, reservations and settlement
// cannot read different versions of a customer's group override.
type RequestGroupPricing struct {
	UserID, GroupID int64
	BaseMultiplier  float64
	PricingAt       time.Time
	SubsiteBilling  *SubsiteBillingResolution
}

func WithRequestGroupPricing(ctx context.Context, pricing RequestGroupPricing) context.Context {
	return context.WithValue(ctx, requestGroupPricingKey{}, pricing)
}

func RequestGroupPricingFromContext(ctx context.Context) (RequestGroupPricing, bool) {
	if ctx == nil {
		return RequestGroupPricing{}, false
	}
	pricing, ok := ctx.Value(requestGroupPricingKey{}).(RequestGroupPricing)
	return pricing, ok
}

func requestGroupPricingFor(ctx context.Context, userID, groupID int64) (RequestGroupPricing, bool) {
	pricing, ok := RequestGroupPricingFromContext(ctx)
	if !ok || pricing.UserID != userID || pricing.GroupID != groupID {
		return RequestGroupPricing{}, false
	}
	return pricing, true
}

func requestGroupRate(ctx context.Context, userID, groupID int64) (float64, bool) {
	pricing, ok := requestGroupPricingFor(ctx, userID, groupID)
	return pricing.BaseMultiplier, ok
}

func requestGroupPricingAt(ctx context.Context, fallback time.Time) time.Time {
	if pricing, ok := RequestGroupPricingFromContext(ctx); ok && !pricing.PricingAt.IsZero() {
		return pricing.PricingAt
	}
	return fallback
}

// AllowsGroupFallback is deliberately stricter than account failover. Unknown
// acceptance, live/cache ownership and timeout-generated errors cannot move a
// request to another billing group.
func (e *UpstreamFailoverError) AllowsGroupFallback() bool {
	if e == nil || !e.RejectedBeforeProcessing || !e.ShouldRetryNextAccount() || e.BoundUpstreamPassthrough || e.SafeToFailoverAfterWrite {
		return false
	}
	if e.StatusCode == 408 || e.StatusCode == 504 {
		return false
	}
	return e.IsCredentialFailure() || e.StatusCode == 401 || e.StatusCode == 403 ||
		e.StatusCode == 404 || e.StatusCode == 429 || e.StatusCode >= 500
}

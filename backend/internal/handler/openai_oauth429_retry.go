package handler

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// prepareOpenAISameAccountRetry samples one wait and checks it against both
// deadline budgets before any timer starts. The caller must honor a resulting
// NextAccountStop before considering a different account.
func (h *OpenAIGatewayHandler) prepareOpenAISameAccountRetry(ctx context.Context, account *service.Account, failoverErr *service.UpstreamFailoverError, retryCount, retryLimit int) (time.Duration, bool) {
	allowed := sameAccountRetryAllowed(failoverErr, retryCount, retryLimit)
	delay := sameAccountRetryDelayFor(failoverErr, retryCount+1)
	if !h.gatewayService.PrepareOpenAIOAuth5xxRetry(ctx, account, failoverErr, delay, allowed) {
		return delay, false
	}
	if !h.gatewayService.PrepareOpenAIOAuth429Retry(ctx, account, failoverErr, delay, allowed) {
		return delay, false
	}
	return delay, allowed
}

// Recheck after the timer: a delayed wakeup must not start another upstream
// attempt after the request or same-account window has expired.
func (h *OpenAIGatewayHandler) waitOpenAISameAccountRetry(ctx context.Context, account *service.Account, failoverErr *service.UpstreamFailoverError, delay time.Duration) bool {
	if ctx.Err() != nil || !sleepWithContext(ctx, delay) || ctx.Err() != nil {
		return false
	}
	if failoverErr != nil && failoverErr.Reason == service.OpenAIOAuthTransient5xxReason {
		return h.gatewayService.PrepareOpenAIOAuth5xxRetry(ctx, account, failoverErr, 0, true)
	}
	return h.gatewayService.PrepareOpenAIOAuth429Retry(ctx, account, failoverErr, 0, true)
}

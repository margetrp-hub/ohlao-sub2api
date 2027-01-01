package handler

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	pkgerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"
)

// OHLAO-specific helpers extracted from gateway_handler.go to keep upstream
// merge conflict surfaces minimal. Keep only 1–3 line hook calls in
// gateway_handler.go.

func (h *GatewayHandler) validateFallbackGroupAccess(
	ctx context.Context,
	reqLog *zap.Logger,
	fallbackGroup *service.Group,
	apiKey *service.APIKey,
	userID int64,
	reqModel string,
) (*service.APIKey, bool) {
	if fallbackGroup.ModelAllowlistEnabled() && !fallbackGroup.ModelAllowlist.Allows(reqModel) {
		reqLog.Warn("gateway.fallback_group_model_not_allowed",
			zap.Int64("fallback_group_id", fallbackGroup.ID),
			zap.String("model", reqModel),
		)
		return nil, false
	}
	fallbackAPIKey := cloneAPIKeyWithGroup(apiKey, fallbackGroup)
	groupAllowed := true
	if h.apiKeyService != nil {
		groupAllowed, _ = h.apiKeyService.ValidateAPIKeyGroupAllowedRuntime(ctx, fallbackAPIKey)
	} else if fallbackAPIKey.User != nil {
		groupAllowed = fallbackAPIKey.User.CanBindGroup(fallbackGroup.ID, fallbackGroup.IsExclusive)
	}
	if !groupAllowed {
		reqLog.Warn("gateway.fallback_group_not_allowed",
			zap.Int64("fallback_group_id", fallbackGroup.ID),
			zap.Int64("user_id", userID),
		)
		return nil, false
	}
	return fallbackAPIKey, true
}

func (h *GatewayHandler) ensureFallbackInflightReservation(
	c *gin.Context,
	fallbackAPIKey *service.APIKey,
	reqModel string,
	body []byte,
	streamStarted bool,
	inflightRelease *func(),
) bool {
	if h.billingCacheService == nil || !h.billingCacheService.InflightReservationEnabled() {
		return true
	}
	estReq := tokenInflightEstimate(reqModel, body)
	existingHold := service.InflightReservationFromContext(c.Request.Context())
	needReReserve := existingHold == nil
	if !needReReserve && h.gatewayService != nil {
		if newEst, ok := h.gatewayService.EstimateInflightReservation(c.Request.Context(), fallbackAPIKey, estReq); ok && newEst > existingHold.Amount() {
			needReReserve = true
		}
	}
	if !needReReserve {
		return true
	}
	if inflightRelease != nil && *inflightRelease != nil {
		(*inflightRelease)()
		*inflightRelease = nil
	}
	newRelease, inflightErr := reserveInflightBalance(c, h.billingCacheService, h.gatewayService, fallbackAPIKey, nil, estReq)
	if inflightErr != nil {
		status, code, message, retryAfter := billingErrorDetails(inflightErr)
		if retryAfter > 0 {
			c.Header("Retry-After", strconv.Itoa(retryAfter))
		}
		h.handleStreamingAwareError(c, status, code, message, streamStarted)
		return false
	}
	if inflightRelease != nil {
		*inflightRelease = newRelease
	}
	return true
}

func (h *GatewayHandler) handleGatewaySensitivePassthroughError(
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

func (h *GatewayHandler) tryWriteSafeClientUpstreamError(
	c *gin.Context,
	statusCode int,
	responseBody []byte,
	upstreamMsg string,
	streamStarted bool,
) bool {
	if (statusCode == http.StatusBadRequest || statusCode == http.StatusNotFound || statusCode == http.StatusUnprocessableEntity) &&
		!service.IsSensitiveUpstreamFinancialOrCredentialError(statusCode, responseBody, upstreamMsg) {
		if safeMsg := service.FormatSafeClientUpstreamMessage(upstreamMsg); safeMsg != "" {
			h.handleStreamingAwareError(c, statusCode, "invalid_request_error", safeMsg, streamStarted)
			return true
		}
	}
	return false
}

func teamBillingErrorDetails(err error) (int, string, string, int, bool) {
	if errors.Is(err, service.ErrTeamMemberDailyQuotaExceeded) ||
		errors.Is(err, service.ErrTeamMemberMonthlyQuotaExceeded) {
		return http.StatusTooManyRequests, "rate_limit_exceeded", pkgerrors.Message(err), 0, true
	}
	if errors.Is(err, service.ErrTeamMemberDisabled) {
		return http.StatusForbidden, "team_member_disabled", pkgerrors.Message(err), 0, true
	}
	return 0, "", "", 0, false
}

package service

import "context"

// OHLAO-specific scheduler observers extracted from openai_account_scheduler.go
// to keep upstream merge conflict surfaces minimal.

// ObserveOpenAIAccountCircuitSuccess records a successful forward sample for
// the platform-wide account error-rate circuit breaker.
func (s *OpenAIGatewayService) ObserveOpenAIAccountCircuitSuccess(account *Account) {
	if s == nil || s.rateLimitService == nil || account == nil {
		return
	}
	s.rateLimitService.ObserveAccountCircuitSuccess(account)
}

// ObserveOpenAIAccountCircuitFailure records a failed forward sample for the
// platform-wide account error-rate circuit breaker.
func (s *OpenAIGatewayService) ObserveOpenAIAccountCircuitFailure(ctx context.Context, account *Account, observedErr error) bool {
	if s == nil || s.rateLimitService == nil || account == nil || observedErr == nil {
		return false
	}
	return s.rateLimitService.ObserveAccountCircuitFailure(ctx, account, observedErr)
}

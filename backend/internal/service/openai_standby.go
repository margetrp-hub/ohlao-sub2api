package service

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
)

// Standby capacity is an operator assignment, separate from client-configured
// group fallback. A reserve never joins the normal pool or owns the session.
func (s *OpenAIGatewayService) OpenAIStandbyConfigured(key *APIKey) bool {
	if s == nil || s.cfg == nil || key == nil || key.GroupID == nil || key.Group == nil || key.GroupFallbackEnabled ||
		key.Group.ID != *key.GroupID || key.EffectiveStickyMode() != StickyModeSession {
		return false
	}
	cfg := s.cfg.Gateway.OpenAIScheduler
	return cfg.StandbyGroupID > 0 && *key.GroupID == cfg.StandbyGroupID && cfg.StandbyPrimaryAccountID > 0 &&
		cfg.StandbyPoolGroupID > 0 && cfg.StandbyPoolGroupID != cfg.StandbyGroupID && len(cfg.StandbyAccountIDs) > 0 &&
		len(cfg.StandbyAccountIDs) <= 4 && key.Group.Platform == PlatformOpenAI && key.Group.ForceOpenAIFast &&
		!key.Group.ForceOpenAIUltrafast
}

func standbyFastGroup(g *Group, model string) bool {
	return g != nil && g.IsActive() && g.Platform == PlatformOpenAI && g.SubscriptionType == SubscriptionTypeStandard &&
		!g.IsSelfOperated() && !g.IsExclusive && !g.RequireOAuthOnly && !g.ProfitControlEnabled && !g.ModelRoutingEnabled &&
		g.ForceOpenAIFast && !g.ForceOpenAIUltrafast && g.MaxReasoningEffort == "" && len(g.ReasoningEffortMappings) == 0 &&
		g.ModelAllowlist.Allows(model)
}

func standbyRelay(a *Account, groupID int64) bool {
	return a != nil && a.IsActive() && a.Schedulable && a.IsOpenAIApiKey() && !a.IsShadow() && a.SubsiteID == nil &&
		a.matchesSchedulingGroup(&groupID) && !a.UsesOpenAICodexProtocol() &&
		openai_compat.ResolveResponsesSupport(a.Extra) == openai_compat.ResponsesSupportYes && supportsSub2APICacheKey(a)
}

// SelectOpenAIStandby is called only after normal scheduling is exhausted.
// Require positive evidence of failure. A full queue, policy denial, slow first
// token, generic 502 or ambiguous transport outcome cannot activate a reserve.
func (s *OpenAIGatewayService) SelectOpenAIStandby(ctx context.Context, keys *APIKeyService, key *APIKey, model string, failed map[int64]struct{}, last *UpstreamFailoverError) (*AccountSelectionResult, OpenAIAccountScheduleDecision) {
	var none OpenAIAccountScheduleDecision
	if !s.OpenAIStandbyConfigured(key) || keys == nil || keys.groupRepo == nil || keys.userRepo == nil ||
		s.accountRepo == nil || s.schedulerSnapshot == nil || s.concurrencyService == nil || ctx.Err() != nil ||
		GroupFallbackAcceptanceUnknown(ctx) || openAICompositePoolActive(ctx) ||
		!shouldAutoInjectPromptCacheKeyForCompat(model) || gatewayProfitControlGateActive(ctx) {
		return nil, none
	}
	cfg := s.cfg.Gateway.OpenAIScheduler
	_, primaryFailed := failed[cfg.StandbyPrimaryAccountID]
	if (last != nil || len(failed) > 0) && (len(failed) != 1 || !primaryFailed || !last.AllowsGroupFallback()) {
		return nil, none
	}
	start := time.Now()
	ctx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	primary, err := s.accountRepo.GetByID(ctx, cfg.StandbyPrimaryAccountID)
	if err != nil || !standbyRelay(primary, cfg.StandbyGroupID) ||
		!openAISchedulingModelSupported(ctx, primary, model, false) {
		return nil, none
	}
	if !primaryFailed && !accountPersistedSchedulingCooldownActive(primary) &&
		!s.isOpenAIAccountModelRuntimeBlocked(primary, model) && !primary.isModelRateLimitedWithContext(ctx, model) &&
		!s.isOpenAIProxyStreamQuarantined(ctx, primary) {
		return nil, none
	}
	// Fail closed on revoked permissions or any change in the two FAST policies.
	user, err := keys.userRepo.GetByID(ctx, key.UserID)
	if err != nil || user == nil || user.ID != key.UserID || !user.IsActive() || user.SubsiteID != nil {
		return nil, none
	}
	privacy := key.Group.RequirePrivacySet
	for _, id := range []int64{cfg.StandbyGroupID, cfg.StandbyPoolGroupID} {
		group, err := keys.groupRepo.GetByIDLite(ctx, id)
		if err != nil || !standbyFastGroup(group, model) || group.ID != id || group.RPMLimit != 0 ||
			s.checkChannelPricingRestriction(ctx, &id, model) {
			return nil, none
		}
		if _, ok := keys.groupFallbackSubscription(ctx, user, group); !ok {
			return nil, none
		}
		privacy = privacy || group.RequirePrivacySet
	}
	scheduler, ok := s.getOpenAIAccountScheduler(ctx).(*defaultOpenAIAccountScheduler)
	if !ok {
		return nil, none
	}
	ctx = s.withOpenAIQuotaAutoPauseContext(ctx)
	// Only account membership/slot acquisition uses the standby pool. Admission,
	// model policy, outbound identity, quota and usage retain the authenticated key.
	req := OpenAIAccountScheduleRequest{
		Platform: PlatformOpenAI, GroupID: &cfg.StandbyPoolGroupID, RequestedModel: model,
		RequiredCapability: OpenAIEndpointCapabilityResponses, RequiredTransport: OpenAIUpstreamTransportHTTPSSE,
		RequirePrivacySet: privacy, PreserveStickyBinding: true,
	}
	sourceReq := req
	sourceReq.GroupID = key.GroupID
	mapped := canonicalOpenAIAccountSchedulingModel(primary, model)
	for _, id := range cfg.StandbyAccountIDs {
		if id <= 0 || id == primary.ID || ctx.Err() != nil {
			continue
		}
		candidate, err := s.getSchedulableAccount(ctx, id)
		if err != nil || candidate == nil || candidate.ID != id || !candidate.IsSchedulable() ||
			!candidate.matchesSchedulingGroup(req.GroupID) {
			continue
		}
		selection, _, err := scheduler.tryAcquireOpenAISelectionOrder(ctx, req, []openAIAccountCandidateScore{{account: candidate}})
		if err != nil {
			return nil, none
		}
		if selection == nil {
			continue
		}
		a := selection.Account
		if ctx.Err() == nil && standbyRelay(a, cfg.StandbyPoolGroupID) && a.ID == id &&
			canonicalOpenAIAccountSchedulingModel(a, model) == mapped &&
			scheduler.isAccountRequestCompatible(ctx, a, sourceReq) {
			return selection, OpenAIAccountScheduleDecision{
				Layer: "standby", PreserveBinding: true, StickyReason: "unavailable",
				SelectedAccountID: id, SelectedAccountType: a.Type, LatencyMs: time.Since(start).Milliseconds(),
			}
		}
		if selection.ReleaseFunc != nil {
			selection.ReleaseFunc()
		}
	}
	return nil, none
}

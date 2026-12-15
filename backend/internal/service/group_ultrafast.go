package service

import (
	"context"
	"math"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

func normalizeGroupOpenAIUltrafast(platform string, config GroupOpenAIUltrafastConfig) (GroupOpenAIUltrafastConfig, error) {
	if !groupSupportsOpenAIFast(platform) || !config.Enabled {
		return GroupOpenAIUltrafastConfig{}, nil
	}
	if config.Multiplier <= 0 || math.IsNaN(config.Multiplier) || math.IsInf(config.Multiplier, 0) {
		return GroupOpenAIUltrafastConfig{}, infraerrors.BadRequest("INVALID_ULTRAFAST_MULTIPLIER", "UltraFast multiplier must be a positive number")
	}
	if len(config.Models) == 0 {
		return GroupOpenAIUltrafastConfig{}, infraerrors.BadRequest("INVALID_ULTRAFAST_MODELS", "UltraFast requires at least one exact model name")
	}
	for _, model := range config.Models {
		if model == "" || strings.ContainsAny(model, " \t\r\n*") {
			return GroupOpenAIUltrafastConfig{}, infraerrors.BadRequest("INVALID_ULTRAFAST_MODELS", "UltraFast models must be non-empty exact model names")
		}
	}
	return config, nil
}

type openAIUltrafastContractContextKey struct{}

type openAIUltrafastContract struct {
	multiplier    float64
	noLongContext bool
}

// withOpenAIUltrafastContract binds the group's authenticated UltraFast pricing
// contract onto ctx when the billed tier is "ultrafast". Both OpenAIGatewayService
// and GatewayService share this helper so token pricing honors the exact same contract.
func withOpenAIUltrafastContract(ctx context.Context, group *Group, serviceTier *string, upstreamModel, model string) context.Context {
	if ctx == nil || group == nil || serviceTier == nil {
		return ctx
	}
	if normalizeBillingServiceTier(*serviceTier) != OpenAIFastTierUltrafast {
		return ctx
	}
	if policy := group.openAIUltrafastForModel(firstNonEmptyString(upstreamModel, model)); policy != nil {
		return context.WithValue(ctx, openAIUltrafastContractContextKey{}, openAIUltrafastContract{policy.Multiplier, policy.NoLongContext})
	}
	return ctx
}

// Reuse the token pricing engine for both retail and upstream accounting. The
// request-scoped value is set only from the authenticated group's policy;
// client fields and response declarations cannot supply this price override.
func applyOpenAIUltrafastContract(ctx context.Context, pricing *ModelPricing, tier string) *ModelPricing {
	if ctx == nil || normalizeBillingServiceTier(tier) != OpenAIFastTierUltrafast {
		return pricing
	}
	contract, ok := ctx.Value(openAIUltrafastContractContextKey{}).(openAIUltrafastContract)
	if !ok {
		return pricing
	}
	cloned := *pricing
	if contract.multiplier > 0 {
		cloned.UltrafastMultiplier = contract.multiplier
	}
	if contract.noLongContext {
		cloned.LongContextInputThreshold = 0
	}
	return &cloned
}

func (g *Group) openAIUltrafastForModel(model string) *GroupOpenAIUltrafastConfig {
	if g == nil || !groupSupportsOpenAIFast(g.Platform) || !g.OpenAIUltrafast.Enabled {
		return nil
	}
	for _, configured := range g.OpenAIUltrafast.Models {
		if configured == model {
			return &g.OpenAIUltrafast
		}
	}
	return nil
}

type openAIUltrafastRouteKey struct{}

// A forced UltraFast model with an exact account route must use the same
// providers as its Codex manifest. Wildcards remain ordinary preferences.
func withOpenAIUltrafastRoute(ctx context.Context, groupID *int64, model string) context.Context {
	if groupID == nil || model == "" {
		return ctx
	}
	group, _ := ctx.Value(ctxkey.Group).(*Group)
	if !IsGroupContextValid(group) || group.ID != *groupID || group.Platform != PlatformOpenAI || !group.ModelRoutingEnabled {
		return ctx
	}
	model = strings.TrimSpace(model)
	ids := group.ModelRouting[model]
	if len(ids) == 0 || group.openAIUltrafastForModel(model) == nil {
		return ctx
	}
	return context.WithValue(ctx, openAIUltrafastRouteKey{}, ids)
}

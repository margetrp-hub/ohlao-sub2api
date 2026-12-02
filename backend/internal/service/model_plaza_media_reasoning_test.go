//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestModelPlazaMediaReasoningMatchesSettlement(t *testing.T) {
	for _, media := range []struct {
		model, platform string
		mode            BillingMode
		labels          []string
	}{
		{"gpt-image-2", PlatformOpenAI, BillingModeImage, []string{"1K", "2K", "4K"}},
		{"grok-imagine-video-1.5", PlatformGrok, BillingModeVideo, []string{"480p", "720p", "1080p"}},
	} {
		for _, policy := range []string{"channel", "group-card", "legacy-all", "legacy-partial"} {
			t.Run(media.model+"/"+policy, func(t *testing.T) {
				card := ChannelModelPricing{Platform: media.platform, Models: []string{media.model}, BillingMode: media.mode,
					PerRequestPrice: testPtrFloat64(.25), ReasoningEffortMultipliers: map[string]float64{"high": 2, "low": .5}}
				bs, resolver := newTokenCostTestEnv(t, media.platform, []ChannelModelPricing{card}, nil)
				group := &Group{ID: 100, Platform: media.platform, Hydrated: true}
				if policy == "group-card" {
					owned := card.Clone()
					owned.ReasoningEffortMultipliers = map[string]float64{"high": 3}
					group.ModelPricing = []ChannelModelPricing{owned}
				}
				if policy == "legacy-all" || policy == "legacy-partial" {
					if media.mode == BillingModeImage {
						group.ImagePrice1K = testPtrFloat64(.1)
						if policy == "legacy-all" {
							group.ImagePrice2K = testPtrFloat64(.2)
							group.ImagePrice4K = testPtrFloat64(.3)
						}
					} else {
						group.VideoPrice480P = testPtrFloat64(.1)
						if policy == "legacy-all" {
							group.VideoPrice720P = testPtrFloat64(.2)
							group.VideoPrice1080P = testPtrFloat64(.3)
						}
					}
				}
				svc := &ModelPlazaService{billingService: bs, resolver: resolver}
				model := PlazaModel{Name: media.model, Platform: media.platform, Pricing: &card}
				svc.fillDisplayPricing(context.Background(), &model, group)
				if policy == "legacy-partial" {
					require.Len(t, model.ReasoningEffortMultipliersByTier, 3)
					require.NotNil(t, model.ReasoningEffortMultipliersByTier[media.labels[0]])
					require.Empty(t, model.ReasoningEffortMultipliersByTier[media.labels[0]])
					require.Equal(t, card.ReasoningEffortMultipliers, model.ReasoningEffortMultipliersByTier[media.labels[1]])
					require.Empty(t, model.Pricing.ReasoningEffortMultipliers, "mixed policy must not become a global multiplier")
				} else {
					require.Nil(t, model.ReasoningEffortMultipliersByTier)
				}
				gateway := &OpenAIGatewayService{billingService: bs, resolver: resolver}
				for _, label := range media.labels {
					for _, effort := range []string{"high", "low", ""} {
						result := &OpenAIForwardResult{ImageCount: 1, ImageSize: label, VideoCount: 1, VideoDurationSeconds: 1, VideoResolution: label, ReasoningEffort: &effort}
						var cost *CostBreakdown
						if media.mode == BillingModeImage {
							cost = gateway.calculateOpenAIImageCost(context.Background(), media.model, &APIKey{Group: group}, result, 1)
						} else {
							cost = gateway.calculateOpenAIVideoCost(context.Background(), media.model, &APIKey{Group: group}, result, 1)
						}
						price := *model.Pricing.PerRequestPrice
						for _, tier := range model.Pricing.Intervals {
							if tier.TierLabel == label {
								price = *tier.PerRequestPrice
							}
						}
						multipliers := model.Pricing.ReasoningEffortMultipliers
						if model.ReasoningEffortMultipliersByTier != nil {
							multipliers = model.ReasoningEffortMultipliersByTier[label]
						}
						require.InDelta(t, cost.ActualCost, price*reasoningEffortBillingMultiplier(effort, multipliers), 1e-12, "tier=%s effort=%s", label, effort)
					}
				}
				if model.ReasoningEffortMultipliersByTier != nil {
					model.ReasoningEffortMultipliersByTier[media.labels[1]]["new"] = 9
				} else if model.Pricing.ReasoningEffortMultipliers != nil {
					model.Pricing.ReasoningEffortMultipliers["new"] = 9
				}
				require.NotContains(t, card.ReasoningEffortMultipliers, "new", "display must not mutate channel cache")
			})
		}
	}
}

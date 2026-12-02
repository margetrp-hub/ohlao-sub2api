//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestGroupTimePricingSettlementAndPlaza(t *testing.T) {
	loc, err := time.LoadLocation("Asia/Shanghai")
	require.NoError(t, err)
	for _, platform := range []string{PlatformOpenAI, PlatformAnthropic} {
		t.Run(platform, func(t *testing.T) {
			card := ChannelModelPricing{Platform: platform, Models: []string{"deepseek-v4-pro-0813"}, BillingMode: BillingModeToken,
				InputPrice: testPtrFloat64(4.5e-6), OutputPrice: testPtrFloat64(13.5e-6), CacheReadPrice: testPtrFloat64(.15e-6), CacheWritePrice: testPtrFloat64(0),
				TimePricing: &ChannelTimePricing{Timezone: "Asia/Shanghai", WeekdaysOnly: true, Periods: []ChannelTimePricingPeriod{
					{StartTime: "09:00", EndTime: "12:00", Multiplier: 2}, {StartTime: "14:00", EndTime: "18:00", Multiplier: 2},
				}}}
			group := Group{ID: 100, Platform: platform, RateMultiplier: .5, LongContextPricingEnabled: true, ModelPricing: []ChannelModelPricing{card}}
			bs, resolver := newTokenCostTestEnv(t, platform, nil, nil)
			for _, probe := range []struct {
				day, hour, minute, second int
				factor                    float64
			}{
				{9, 8, 59, 59, 1}, {9, 9, 0, 0, 2}, {9, 11, 59, 59, 2}, {9, 12, 0, 0, 1},
				{9, 13, 59, 59, 1}, {9, 14, 0, 0, 2}, {9, 17, 59, 59, 2}, {9, 18, 0, 0, 1}, {12, 10, 0, 0, 1}, {13, 15, 0, 0, 1},
			} {
				at := time.Date(2026, 9, probe.day, probe.hour, probe.minute, probe.second, 0, loc)
				cost, err := bs.CalculateTokenCostForRequest(TokenCostRequest{Ctx: context.Background(), Model: card.Models[0], Group: &group,
					Tokens: UsageTokens{InputTokens: 1000, OutputTokens: 2000, CacheReadTokens: 3000}, RateMultiplier: .5, PricingAt: at, Resolver: resolver})
				require.NoError(t, err)
				// Supplier base rates, exactly one peak factor, then the group sale multiplier.
				require.InDelta(t, (.0045+.027+.00045)*probe.factor*.5, cost.ActualCost, 1e-12, at.String())
			}
			svc := newPlazaServiceWithBilling(nil, []Group{group}, map[int64]string{100: platform}, nil)
			plaza, err := svc.ListGroups(context.Background())
			require.NoError(t, err)
			require.Len(t, plaza, 1)
			require.Len(t, plaza[0].Models, 1)
			model := plaza[0].Models[0]
			require.InDelta(t, 4.5e-6, *model.Pricing.InputPrice, 1e-12)
			require.NotNil(t, model.TimePricing)
			require.True(t, model.TimePricing.WeekdaysOnly)
			require.Len(t, model.TimePricing.Periods, 2)
			require.Equal(t, float64(2), model.TimePricing.Periods[0].Multiplier)
		})
	}
}

func TestNormalizeGroupModelPricingRejectsInvalidTimePricing(t *testing.T) {
	for _, mode := range []BillingMode{BillingModeToken, BillingModeImage} {
		_, err := normalizeGroupModelPricing(PlatformOpenAI, []ChannelModelPricing{{Models: []string{"test"}, BillingMode: mode,
			TimePricing: &ChannelTimePricing{Timezone: "Asia/Shanghai", Periods: []ChannelTimePricingPeriod{{StartTime: "09:00", EndTime: "08:00", Multiplier: 2}}}}})
		require.Error(t, err)
	}
}

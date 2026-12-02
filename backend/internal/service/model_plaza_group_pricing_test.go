//go:build unit

package service

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestModelPlazaGroupOnlyMediaPricingAndAllowlist(t *testing.T) {
	channel := plazaPricedChannel(1, "shared", []int64{16}, PlatformOpenAI, "gpt-5.6-sol", "gpt-image-2")
	group := Group{ID: 16, Name: "images", Platform: PlatformOpenAI, RateMultiplier: 1,
		ImageRateIndependent: true, ImageRateMultiplier: 1,
		ImagePrice1K:   testPtrFloat64(9),
		ModelAllowlist: GroupModelAllowlist{Enabled: true, Models: []string{"gpt-image-2", "gpt-image-2.5"}},
		ModelPricing: []ChannelModelPricing{
			{Models: []string{"gpt-image-2"}, BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(.12),
				Intervals: []PricingInterval{{TierLabel: "1K", PerRequestPrice: testPtrFloat64(.08)}}},
			{Models: []string{"gpt-image-2.5"}, BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(.21)},
			{Models: []string{"gpt-image-*"}, BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(.3)},
		}}
	svc := newPlazaServiceWithBilling([]Channel{channel}, []Group{group}, map[int64]string{16: PlatformOpenAI}, nil)
	result, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, result, 1)
	models := plazaModelsByName(result[0].Models)
	require.Len(t, models, 2)
	require.Equal(t, BillingModeImage, models["gpt-image-2"].Pricing.BillingMode)
	require.InDelta(t, .08, *models["gpt-image-2"].Pricing.Intervals[0].PerRequestPrice, 1e-12)
	require.InDelta(t, .21, *models["gpt-image-2.5"].Pricing.PerRequestPrice, 1e-12)
	models["gpt-image-2"].Pricing.Intervals[0].PerRequestPrice = testPtrFloat64(99)
	require.InDelta(t, .08, *group.ModelPricing[0].Intervals[0].PerRequestPrice, 1e-12)
}

func TestModelPlazaGroupPricingWithoutChannel(t *testing.T) {
	group := Group{ID: 141, Name: "national", Platform: PlatformAnthropic, RateMultiplier: .5,
		ModelPricing: []ChannelModelPricing{{Models: []string{"qwen3.8-max"}, BillingMode: BillingModeToken,
			InputPrice: testPtrFloat64(12e-6), OutputPrice: testPtrFloat64(36e-6)}}}
	svc := newPlazaServiceWithBilling(nil, []Group{group}, nil, nil)
	result, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, result, 1)
	require.Len(t, result[0].Models, 1)
	require.Equal(t, "qwen3.8-max", result[0].Models[0].Name)
	require.InDelta(t, 12e-6, *result[0].Models[0].Pricing.InputPrice, 1e-12)
	require.InDelta(t, 36e-6, *result[0].Models[0].Pricing.OutputPrice, 1e-12)
}

type plazaAccountsStub struct {
	AccountRepository
	accounts []Account
	err      error
}

func (s *plazaAccountsStub) ListActive(context.Context) ([]Account, error) { return s.accounts, s.err }

func TestModelPlazaAccountModelsSupplementUnboundGroups(t *testing.T) {
	groups := []Group{{ID: 10, Platform: PlatformOpenAI}, {ID: 11, Platform: PlatformGemini}}
	svc := newPlazaServiceWithBilling(nil, groups, nil, nil)
	svc.accountRepo = &plazaAccountsStub{accounts: []Account{
		{Platform: PlatformOpenAI, GroupIDs: []int64{10, 11}, Schedulable: true,
			Credentials: map[string]any{"model_mapping": map[string]any{"gpt-5.6-sol": "gpt-5.6-sol", "gpt-*": "gpt-5.6-sol"}}},
		{Platform: PlatformOpenAI, GroupIDs: []int64{10}, Schedulable: false,
			Credentials: map[string]any{"model_mapping": map[string]any{"paused-only": "paused-only"}}},
	}}
	result, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, result, 1)
	require.Equal(t, int64(10), result[0].ID)
	require.Len(t, result[0].Models, 1)
	require.Equal(t, "gpt-5.6-sol", result[0].Models[0].Name)
	require.NotNil(t, result[0].Models[0].Pricing)
	svc.accountRepo = &plazaAccountsStub{err: errors.New("repository unavailable")}
	_, err = svc.ListGroups(context.Background())
	require.ErrorContains(t, err, "list model accounts")
}

func TestModelPlazaAccountMediaUsesSettlementPrices(t *testing.T) {
	groups := []Group{{ID: 10, Platform: PlatformOpenAI, ImagePrice1K: testPtrFloat64(.08), ImagePrice2K: testPtrFloat64(.12), ImagePrice4K: testPtrFloat64(.2)},
		{ID: 95, Platform: PlatformGrok, VideoRateIndependent: true, VideoRateMultiplier: 1.25}}
	svc := newPlazaServiceWithBilling(nil, groups, nil, nil)
	svc.accountRepo = &plazaAccountsStub{accounts: []Account{
		{Platform: PlatformOpenAI, GroupIDs: []int64{10}, Schedulable: true, Credentials: map[string]any{"model_mapping": map[string]any{"gpt-image-2": "gpt-image-2"}}},
		{Platform: PlatformGrok, GroupIDs: []int64{95}, Schedulable: true, Credentials: map[string]any{"model_mapping": map[string]any{"grok-imagine-video-1.5": "grok-imagine-video-1.5"}}},
	}}
	result, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, result, 2)
	for _, g := range result {
		p := g.Models[0].Pricing
		require.NotNil(t, p)
		require.Len(t, p.Intervals, 3)
		if g.ID == 10 {
			require.Equal(t, BillingModeImage, p.BillingMode)
			require.InDelta(t, .12, *p.Intervals[1].PerRequestPrice, 1e-12)
		} else {
			require.Equal(t, BillingModeVideo, p.BillingMode)
			require.Equal(t, "1080p", p.Intervals[2].TierLabel)
			require.InDelta(t, .25, *p.Intervals[2].PerRequestPrice, 1e-12)
			require.True(t, g.VideoRateIndependent)
			require.Equal(t, 1.25, g.VideoRateMultiplier)
		}
	}
}

func TestGroupMediaCardMigrationPreservesSettlement(t *testing.T) {
	for _, platform := range []string{PlatformOpenAI, PlatformGemini, PlatformGrok} {
		card := ChannelModelPricing{Platform: platform, Models: []string{"test-image"}, BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(.12),
			Intervals: []PricingInterval{{TierLabel: "1K", PerRequestPrice: testPtrFloat64(.08)}, {TierLabel: "2K", PerRequestPrice: testPtrFloat64(.12)}, {TierLabel: "4K", PerRequestPrice: testPtrFloat64(.2)}}}
		bs, resolver := newTokenCostTestEnv(t, platform, []ChannelModelPricing{card}, nil)
		before := Group{ID: 100, Platform: platform}
		after := before
		after.ModelPricing = []ChannelModelPricing{card}
		gateway := &GatewayService{billingService: bs, resolver: resolver}
		openai := &OpenAIGatewayService{billingService: bs, resolver: resolver}
		for _, size := range []string{"1K", "2K", "4K", "invalid"} {
			for _, count := range []int{1, 3} {
				want := gateway.calculateImageCost(context.Background(), &ForwardResult{ImageSize: size, ImageCount: count}, &APIKey{Group: &before}, "test-image", 1.25)
				got := gateway.calculateImageCost(context.Background(), &ForwardResult{ImageSize: size, ImageCount: count}, &APIKey{Group: &after}, "test-image", 1.25)
				require.InDelta(t, want.ActualCost, got.ActualCost, 1e-12)
				gotOpenAI := openai.calculateOpenAIImageCost(context.Background(), "test-image", &APIKey{Group: &after}, &OpenAIForwardResult{ImageSize: size, ImageCount: count}, 1.25)
				require.InDelta(t, want.ActualCost, gotOpenAI.ActualCost, 1e-12)
			}
		}
	}
}

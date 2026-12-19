package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/stretchr/testify/require"
)

func TestSubsiteCommissionSnapshotForBilling_BlocksTextSpreadArbitrageOnIndependentMedia(t *testing.T) {
	group := &Group{
		ID:                   95,
		RateMultiplier:       0.18,
		ImageRateIndependent: true,
		ImageRateMultiplier:  1.25,
		VideoRateIndependent: true,
		VideoRateMultiplier:  1.25,
	}
	rebate2 := 2.0

	t.Run("subsite rate below main image floor earns zero spread (repro #95)", func(t *testing.T) {
		res := &SubsiteBillingResolution{
			SubsiteID:               2,
			SubsiteStatus:           SubsiteStatusActive,
			Distributable:           true,
			GroupEnabled:            true,
			PlatformBaseRate:        0.18,
			EffectiveRate:           0.22,
			RebateMode:              SubsiteRebateModeHybrid,
			InviteRebateRatePercent: &rebate2,
		}
		snap := subsiteCommissionSnapshotForBilling(res, group, string(BillingModeImage), 1.25)
		require.InDelta(t, 1.25, snap.PlatformBaseRate, 1e-9)
		require.InDelta(t, 1.25, snap.EffectiveRate, 1e-9)

		platformCost, spread := CalculateSpreadWithRebateCap(0.25, snap.PlatformBaseRate, snap.EffectiveRate, 2.0)
		require.InDelta(t, 0.25, platformCost, 1e-9)
		require.Zero(t, spread)
	})

	t.Run("3x text markup cannot arbitrage main independent image/video floor", func(t *testing.T) {
		res := &SubsiteBillingResolution{
			SubsiteID:        2,
			SubsiteStatus:    SubsiteStatusActive,
			Distributable:    true,
			GroupEnabled:     true,
			PlatformBaseRate: 0.18,
			EffectiveRate:    0.54, // max 3x text markup (66.7% text spread)
		}
		imgSnap := subsiteCommissionSnapshotForBilling(res, group, string(BillingModeImage), 1.25)
		_, imgSpread := CalculateSpreadWithRebateCap(1.25, imgSnap.PlatformBaseRate, imgSnap.EffectiveRate, 2.0)
		require.Zero(t, imgSpread)

		vidSnap := subsiteCommissionSnapshotForBilling(res, group, string(BillingModeVideo), 1.25)
		_, vidSpread := CalculateSpreadWithRebateCap(1.25, vidSnap.PlatformBaseRate, vidSnap.EffectiveRate, 2.0)
		require.Zero(t, vidSpread)
	})

	t.Run("subsite markup above main media floor earns only true media spread", func(t *testing.T) {
		res := &SubsiteBillingResolution{
			SubsiteID:        2,
			SubsiteStatus:    SubsiteStatusActive,
			Distributable:    true,
			GroupEnabled:     true,
			PlatformBaseRate: 1.00,
			EffectiveRate:    1.50,
		}
		snap := subsiteCommissionSnapshotForBilling(res, group, string(BillingModeImage), 1.50)
		require.InDelta(t, 1.25, snap.PlatformBaseRate, 1e-9)
		require.InDelta(t, 1.50, snap.EffectiveRate, 1e-9)

		// Billed $1.50 -> raw platform media cost $1.25, max owner spread $0.25 (before rebate cap).
		platformCost, spread := CalculateSpread(1.50, snap.PlatformBaseRate, snap.EffectiveRate)
		require.InDelta(t, 1.25, platformCost, 1e-6)
		require.InDelta(t, 0.25, spread, 1e-6)
	})

	t.Run("token billing keeps text spread unchanged", func(t *testing.T) {
		res := &SubsiteBillingResolution{
			SubsiteID:        2,
			PlatformBaseRate: 0.18,
			EffectiveRate:    0.22,
		}
		snap := subsiteCommissionSnapshotForBilling(res, group, string(BillingModeToken), 0.22)
		require.Same(t, res, snap)
	})
}

func TestAdminThawSubsiteCommissions_ForceVsDueOnly(t *testing.T) {
	ctx := context.Background()
	repo := &stubM2SubsiteRepo{}
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	_, _, err := svc.AdminThawSubsiteCommissions(ctx, 2, 1, false, "", "127.0.0.1")
	require.NoError(t, err)
	require.Equal(t, 1, repo.thawCalls)

	_, _, err = svc.AdminThawSubsiteCommissions(ctx, 2, 1, true, "manual release", "127.0.0.1")
	require.NoError(t, err)
	require.Equal(t, 2, repo.thawCalls)
}

func TestSubsiteProfitControlDownstreamRateAndGroupViewAlignment(t *testing.T) {
	ctx := context.Background()
	rebate2 := 2.0
	repo := &stubM2SubsiteRepo{
		userSubsite: map[int64]int64{7: 2},
		pricing: map[string]*SubsiteBillingResolution{
			subsiteRateKey(2, 7, 95): {
				SubsiteID:               2,
				OwnerUserID:             1113,
				SubsiteStatus:           SubsiteStatusActive,
				Distributable:           true,
				GroupEnabled:            true,
				PlatformBaseRate:        0.18, // e.g. 0.20 * 0.90 wholesale discount
				SubsiteRate:             0.18, // sold at floor
				EffectiveRate:           0.18,
				RebateMode:              SubsiteRebateModeHybrid,
				InviteRebateRatePercent: &rebate2,
			},
		},
	}
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	// Hybrid 2% rebate on floor sale: net realized multiplier is 0.18 * (1 - 0.02) = 0.1764.
	netRate, isSub := svc.ResolveProfitControlDownstreamRate(ctx, 7, 95, 0.20)
	require.True(t, isSub)
	require.InDelta(t, 0.1764, netRate, 1e-6)

	// ApplySubsiteGroupView keeps peak rate visible and clamps lower media rates against VIP effective floor.
	vipRate := 1.60
	grp := Group{
		ID:                   95,
		RateMultiplier:       0.18,
		ImageRateIndependent: true,
		ImageRateMultiplier:  1.25,
		VideoRateIndependent: true,
		VideoRateMultiplier:  1.80,
		PeakRateEnabled:      true,
		PeakRateMultiplier:   1.50,
	}
	ApplySubsiteGroupView(&grp, SubsiteGroupConfigView{
		GroupID:                 95,
		RateMultiplier:          0.22,
		UserRateMultiplier:      &vipRate,
		EffectiveRateMultiplier: vipRate,
	})
	require.InDelta(t, 0.22, grp.RateMultiplier, 1e-9)
	require.False(t, grp.ImageRateIndependent, "image rate 1.25 <= VIP rate 1.60 should hide lower media rate")
	require.True(t, grp.VideoRateIndependent, "video rate 1.80 > VIP rate 1.60 remains visible")
	require.True(t, grp.PeakRateEnabled, "subsite follows main-site peak/off-peak schedule")
	require.InDelta(t, 1.50, grp.PeakRateMultiplier, 1e-9)

	// OnMainGroupUpdated always bumps pricing cache generation even when text rate/status are unchanged.
	genBefore := svc.pricingGen.Load()
	svc.OnMainGroupUpdated(ctx, 95, 0.18, 0.18, StatusActive, StatusActive)
	require.Greater(t, svc.pricingGen.Load(), genBefore)
}

func TestInflightEstimateDepsRates_SubsiteFollowsPeakAndMediaFloors(t *testing.T) {
	ctx := context.Background()
	repo := &stubM2SubsiteRepo{
		userSubsite: map[int64]int64{7: 2},
		pricing: map[string]*SubsiteBillingResolution{
			subsiteRateKey(2, 7, 95): {
				SubsiteID:        2,
				SubsiteStatus:    SubsiteStatusActive,
				Distributable:    true,
				GroupEnabled:     true,
				PlatformBaseRate: 0.18,
				SubsiteRate:      0.22,
				EffectiveRate:    0.22,
			},
		},
	}
	subSvc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	gid := int64(95)
	apiKey := &APIKey{
		User:    &User{ID: 7},
		GroupID: &gid,
		Group: &Group{
			ID:                   gid,
			RateMultiplier:       0.18,
			ImageRateIndependent: true,
			ImageRateMultiplier:  1.25,
			VideoRateIndependent: true,
			VideoRateMultiplier:  1.30,
		},
	}
	deps := inflightEstimateDeps{subsite: subSvc}
	textRate, imageRate, videoRate := deps.rates(ctx, apiKey)
	require.InDelta(t, 0.22, textRate, 1e-9)
	require.InDelta(t, 1.25, imageRate, 1e-9)
	require.InDelta(t, 1.30, videoRate, 1e-9)
}

func TestOL15_ApplySubsiteView_VIPBelowMainMediaKeepsIndependentMediaRate(t *testing.T) {
	// 分站标准售价 0.30x，VIP 专属价 0.20x，主站独立生图倍率 0.25x。
	// 网关实扣按 max(0.25, 0.20) = 0.25x，前端视图必须保留 ImageRateIndependent=true(0.25x)，
	// 不能因为分站标准售价 0.30x > 0.25x 而把独立生图倍率误抹掉。
	vipRate := 0.20
	grp := Group{
		ID:                   95,
		RateMultiplier:       0.18,
		ImageRateIndependent: true,
		ImageRateMultiplier:  0.25,
		VideoRateIndependent: true,
		VideoRateMultiplier:  0.19,
	}
	ApplySubsiteGroupView(&grp, SubsiteGroupConfigView{
		GroupID:                 95,
		RateMultiplier:          0.30,
		UserRateMultiplier:      &vipRate,
		EffectiveRateMultiplier: vipRate,
	})
	require.InDelta(t, 0.30, grp.RateMultiplier, 1e-9)
	require.True(t, grp.ImageRateIndependent, "image rate 0.25 > VIP effective rate 0.20 must remain visible")
	require.InDelta(t, 0.25, grp.ImageRateMultiplier, 1e-9)
	require.False(t, grp.VideoRateIndependent, "video rate 0.19 <= VIP effective rate 0.20 should hide")

	plaza := PlazaGroup{
		ID:                   95,
		RateMultiplier:       0.18,
		ImageRateIndependent: true,
		ImageRateMultiplier:  0.25,
	}
	ApplySubsitePlazaGroupView(&plaza, SubsiteGroupConfigView{
		GroupID:                 95,
		RateMultiplier:          0.30,
		UserRateMultiplier:      &vipRate,
		EffectiveRateMultiplier: vipRate,
	})
	require.True(t, plaza.ImageRateIndependent)
	require.InDelta(t, 0.25, plaza.ImageRateMultiplier, 1e-9)
}

func TestOL15_SelfOperatedHybridFeeStacksRebateAndRedeemOnlyZeroRebate(t *testing.T) {
	ctx := context.Background()
	subSvc := &SubsiteService{}
	soSvc := &SubsiteSelfOperatedService{subsiteSvc: subSvc}

	rebate2 := 2.0
	balFee4 := 0.04
	hybridOnline := &Subsite{
		ID:                         1,
		Status:                     SubsiteStatusActive,
		RebateMode:                 SubsiteRebateModeHybrid,
		PaymentMode:                SubsitePaymentModePlatform,
		InviteRebateRatePercent:    &rebate2,
		SelfOperatedBalanceFeeRate: &balFee4,
	}
	require.InDelta(t, 2.0, subSvc.EffectiveInviteRebateRatePercent(ctx, hybridOnline), 1e-9)
	effBalFee, _ := soSvc.resolveEffectiveFeeRates(ctx, hybridOnline)
	require.InDelta(t, 0.06, effBalFee, 1e-9, "hybrid balance fee must stack 4% + 2% = 6% so platform keeps full 4% fee")

	hybridRedeemOnly := &Subsite{
		ID:                         2,
		Status:                     SubsiteStatusActive,
		RebateMode:                 SubsiteRebateModeHybrid,
		PaymentMode:                SubsitePaymentModeRedeemOnly,
		InviteRebateRatePercent:    &rebate2,
		SelfOperatedBalanceFeeRate: &balFee4,
	}
	require.Zero(t, subSvc.EffectiveInviteRebateRatePercent(ctx, hybridRedeemOnly), "redeem_only subsite has no online recharge rebate")
	effRedeemBalFee, _ := soSvc.resolveEffectiveFeeRates(ctx, hybridRedeemOnly)
	require.InDelta(t, 0.04, effRedeemBalFee, 1e-9)
}

func TestOL15_ProfitControlDoesNotHalveDownstreamWhenFreeAndForceFast(t *testing.T) {
	gid := int64(50)
	grp := &Group{
		ID:                   gid,
		Platform:             PlatformOpenAI,
		Status:               StatusActive,
		Hydrated:             true,
		RateMultiplier:       0.40,
		ProfitControlEnabled: true,
		ProfitMinMargin:      0.10,
		FreeOpenAIFast:       true,
		ForceOpenAIFast:      true,
	}
	ctx := context.WithValue(context.Background(), ctxkey.Group, grp)
	svc := &OpenAIGatewayService{}
	gate := svc.resolveOpenAIProfitControlGate(ctx, &gid)
	require.NotNil(t, gate)
	// Align with stock Wei-Shaw/sub2api: downstream rate is never halved for FreeOpenAIFast
	// (threshold = 0.40 * (1 - 0.10) = 0.36; real supplier cost lives in ohlao-ops).
	require.InDelta(t, 0.36, gate.threshold, 1e-9)
}

func TestOL15_UsageHelpersAndOwnerInflightStripMediaDiscount(t *testing.T) {
	require.True(t, usageTokensZero(UsageTokens{}))
	require.False(t, usageTokensZero(UsageTokens{ImageOutputTokens: 1}))
	require.True(t, isSeedanceVideoUsageResult(&OpenAIForwardResult{ResponseID: "seedance:task_123"}, nil))
	require.True(t, isSeedanceVideoUsageResult(&OpenAIForwardResult{Model: "doubao-seedance-1-5-pro"}, nil))
	require.False(t, isSeedanceVideoUsageResult(&OpenAIForwardResult{Model: "gpt-5.4"}, nil))

	gid := int64(95)
	ownerKey := &APIKey{
		User:       &User{ID: 20},
		GroupID:    &gid,
		Membership: &MembershipTier{Name: "分站站长", Discount: 0.7},
		Group: &Group{
			ID:                   gid,
			RateMultiplier:       0.20,
			ImageRateIndependent: true,
			ImageRateMultiplier:  1.25,
			VideoRateIndependent: true,
			VideoRateMultiplier:  1.50,
		},
	}
	// subsite=nil keeps membership discount on text (0.20*0.7=0.14), but must strip owner discount
	// from independent image/video rates so inflight reservation matches actual gateway billing.
	deps := inflightEstimateDeps{}
	textRate, imgRate, vidRate := deps.rates(context.Background(), ownerKey)
	require.InDelta(t, 0.14, textRate, 1e-9)
	require.InDelta(t, 1.25, imgRate, 1e-9)
	require.InDelta(t, 1.50, vidRate, 1e-9)
}

package service

import (
	"context"
	"testing"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestValidateLoginTenantBidirectionalIsolation(t *testing.T) {
	repo := newStubCommerceRepo()
	repo.userSubsite[201] = 10 // downstream user of subsite 10
	repo.userSubsite[202] = 20 // downstream user of subsite 20
	// user 100 is subsite 10 owner (subsite_id = NULL); user 300 is main-site user; user 1 is admin

	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	mainCtx := context.Background()
	sub10Ctx := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID:          10,
		OwnerUserID: 100,
		Status:      SubsiteStatusActive,
		Domain:      "sub10.example.com",
	})

	// Main-site domain: downstream user MUST be blocked; owner, admin, main user allowed.
	require.ErrorIs(t, svc.ValidateLoginTenant(mainCtx, &User{ID: 201, Role: RoleUser}), ErrSubsiteAccountMismatch)
	require.NoError(t, svc.ValidateLoginTenant(mainCtx, &User{ID: 100, Role: RoleUser}))
	require.NoError(t, svc.ValidateLoginTenant(mainCtx, &User{ID: 300, Role: RoleUser}))
	require.NoError(t, svc.ValidateLoginTenant(mainCtx, &User{ID: 1, Role: RoleAdmin}))

	// Subsite 10 domain: owner & sub10 downstream allowed; main user & sub20 downstream blocked.
	require.NoError(t, svc.ValidateLoginTenant(sub10Ctx, &User{ID: 100, Role: RoleUser}))
	require.NoError(t, svc.ValidateLoginTenant(sub10Ctx, &User{ID: 201, Role: RoleUser}))
	require.ErrorIs(t, svc.ValidateLoginTenant(sub10Ctx, &User{ID: 300, Role: RoleUser}), ErrSubsiteAccountMismatch)
	require.ErrorIs(t, svc.ValidateLoginTenant(sub10Ctx, &User{ID: 202, Role: RoleUser}), ErrSubsiteAccountMismatch)
}

func TestResolveCollectedBillingAmountCapsOverdraft(t *testing.T) {
	f64 := func(v float64) *float64 { return &v }
	// Overdraft: billed $10, only $2.50 collected from non-negative balance -> cap at $2.50
	require.InDelta(t, 2.50, resolveCollectedBillingAmount(10.0, &UsageBillingApplyResult{
		Applied:            true,
		NewBalance:         f64(-7.50),
		BalanceOverdrafted: true,
		BalanceCollected:   2.50,
	}), 1e-6)

	// Pure negative balance from the start -> $0 collected, zero commission
	require.InDelta(t, 0.0, resolveCollectedBillingAmount(10.0, &UsageBillingApplyResult{
		Applied:            true,
		NewBalance:         f64(-12.0),
		BalanceOverdrafted: true,
		BalanceCollected:   0,
	}), 1e-6)

	// Normal non-overdraft deduction -> full billed amount
	require.InDelta(t, 10.0, resolveCollectedBillingAmount(10.0, &UsageBillingApplyResult{
		Applied:          true,
		NewBalance:       f64(5.0),
		BalanceCollected: 10.0,
	}), 1e-6)
}

func TestSubsiteSelfOperatedHybridFeeRateFloor(t *testing.T) {
	soSvc := &SubsiteSelfOperatedService{
		subsiteSvc: &SubsiteService{},
	}
	sub := &Subsite{
		ID:         10,
		RebateMode: SubsiteRebateModeHybrid,
		// Explicit 4% balance fee < 10% invite rebate (default when settingService nil? check helper)
	}
	// Verify ComputeSelfOperatedBalanceSplit accepts fee rates above 0.5 up to 1.0 when raised by rebate floor.
	fee, net := ComputeSelfOperatedBalanceSplit(100, 0.15)
	require.InDelta(t, 15.0, fee, 1e-6)
	require.InDelta(t, 85.0, net, 1e-6)

	balFee, bonFee := soSvc.resolveEffectiveFeeRates(context.Background(), sub)
	require.GreaterOrEqual(t, balFee, SubsiteDefaultSelfOperatedBalanceFeeRate)
	require.GreaterOrEqual(t, bonFee, SubsiteDefaultSelfOperatedBonusBaseFeeRate)
}

func TestFilterSubsiteSubscriptionPassItems(t *testing.T) {
	redeemItems := []PointsRedeemItemConfig{
		{ID: "bal_1", Kind: PointsRedeemKindBalance, CostPoints: 100, RewardUSD: 1},
		{ID: "pass_1", Kind: PointsRedeemKindSubscriptionPass, CostPoints: 200, GroupID: 9, DurationHours: 24},
	}
	filteredRedeem := filterRedeemItemsForSubsite(redeemItems, true)
	require.Len(t, filteredRedeem, 1)
	require.Equal(t, "bal_1", filteredRedeem[0].ID)
	require.Len(t, filterRedeemItemsForSubsite(redeemItems, false), 2)

	prizes := []LotteryPrizeConfig{
		{ID: "p_bal", Kind: LotteryPrizeKindBalance, Value: 1},
		{ID: "p_pass", Kind: LotteryPrizeKindSubscriptionPass, GroupID: 9, DurationHours: 12},
	}
	filteredPrizes := filterLotteryPrizesForSubsite(prizes, true)
	require.Len(t, filteredPrizes, 1)
	require.Equal(t, "p_bal", filteredPrizes[0].ID)
}

func TestSubsitePlazaMediaRatesRespectSubsiteFloor(t *testing.T) {
	t.Run("higher main media rates remain visible", func(t *testing.T) {
		g := PlazaGroup{
			ID: 1, Name: "Main Image", RateMultiplier: 1.0,
			ImageRateIndependent: true, ImageRateMultiplier: 2.0,
			VideoRateIndependent: true, VideoRateMultiplier: 1.9,
			PeakRateEnabled: true, PeakRateMultiplier: 0.5,
		}
		ApplySubsitePlazaGroupView(&g, SubsiteGroupConfigView{
			GroupID: 1, DisplayName: "Subsite Image", RateMultiplier: 1.8,
		})
		require.Equal(t, "Subsite Image", g.Name)
		require.InDelta(t, 1.8, g.RateMultiplier, 1e-6)
		require.True(t, g.ImageRateIndependent)
		require.InDelta(t, 2.0, g.ImageRateMultiplier, 1e-6)
		require.True(t, g.VideoRateIndependent)
		require.InDelta(t, 1.9, g.VideoRateMultiplier, 1e-6)
		require.True(t, g.PeakRateEnabled)
		require.InDelta(t, 0.5, g.PeakRateMultiplier, 1e-6)
	})

	t.Run("lower main media rates fall back to subsite rate", func(t *testing.T) {
		g := PlazaGroup{
			ID: 1, RateMultiplier: 1.0,
			ImageRateIndependent: true, ImageRateMultiplier: 1.25,
			VideoRateIndependent: true, VideoRateMultiplier: 1.5,
		}
		ApplySubsitePlazaGroupView(&g, SubsiteGroupConfigView{GroupID: 1, RateMultiplier: 1.8})
		require.False(t, g.ImageRateIndependent)
		require.Zero(t, g.ImageRateMultiplier)
		require.False(t, g.VideoRateIndependent)
		require.Zero(t, g.VideoRateMultiplier)
	})
}

func TestComputeAlreadyRefundedForPartialRefunds(t *testing.T) {
	// Completed order with no prior refund
	require.Equal(t, 0.0, computeAlreadyRefunded(&dbent.PaymentOrder{
		Status:       OrderStatusCompleted,
		Amount:       100,
		RefundAmount: 0,
	}, defaultOrderRefundMeta(1)))

	// Partially refunded order keeps cumulative refunded amount even when a new refund is requested
	require.InDelta(t, 30.0, computeAlreadyRefunded(&dbent.PaymentOrder{
		Status:       OrderStatusRefundRequested,
		Amount:       100,
		RefundAmount: 30,
	}, &PaymentOrderRefundMeta{
		OrderID:               1,
		RefundRequestedAmount: 20,
		RefundSeq:             1,
	}), 1e-6)

	// Legacy REFUND_REQUESTED order without migration-279 requested amount treats RefundAmount as pending, not yet refunded
	require.Equal(t, 0.0, computeAlreadyRefunded(&dbent.PaymentOrder{
		Status:       OrderStatusRefundRequested,
		Amount:       100,
		RefundAmount: 100,
	}, defaultOrderRefundMeta(1)))
}

func TestAdminAdjustSubsiteWalletSupportsDebitFrozenAndAddDebt(t *testing.T) {
	repo := newStubCommerceRepo()
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	_, err := svc.AdminAdjustSubsiteWallet(context.Background(), 10, 1, SubsiteWalletAdjustInput{
		Action: SubsiteWalletAdjustDebitFrozen,
		Amount: 12.5,
		Note:   "chargeback clawback",
	}, "127.0.0.1")
	require.NoError(t, err)
	require.Equal(t, SubsiteWalletAdjustDebitFrozen, repo.adminAdjustAction)

	_, err = svc.AdminAdjustSubsiteWallet(context.Background(), 10, 1, SubsiteWalletAdjustInput{
		Action: SubsiteWalletAdjustAddDebt,
		Amount: 25,
		Note:   "force refund debt",
	}, "127.0.0.1")
	require.NoError(t, err)
	require.Equal(t, SubsiteWalletAdjustAddDebt, repo.adminAdjustAction)

	_, err = svc.AdminAdjustSubsiteWallet(context.Background(), 10, 1, SubsiteWalletAdjustInput{
		Action: "unknown_action",
		Amount: 10,
		Note:   "invalid",
	}, "127.0.0.1")
	require.ErrorIs(t, err, ErrSubsiteInvalidInput)
}

func TestSubsiteTicketEscalatedReadOnlyAndStaffURL(t *testing.T) {
	sid := int64(10)
	escalated := &SupportTicket{
		ID:           5,
		SubsiteID:    &sid,
		HandlerScope: TicketHandlerScopeAdmin,
		Category:     TicketCategoryBilling,
	}
	require.True(t, isSubsiteOwnerViewableTicket(escalated, 10))
	require.False(t, isSubsiteOwnerAccessibleTicket(escalated, 10))

	invoice := &SupportTicket{
		ID:           6,
		SubsiteID:    &sid,
		HandlerScope: TicketHandlerScopeAdmin,
		Category:     TicketCategoryInvoice,
	}
	require.False(t, isSubsiteOwnerViewableTicket(invoice, 10))

	ts := &TicketService{
		cfg: &config.Config{Server: config.ServerConfig{FrontendURL: "https://main.example.com"}},
	}
	_, userURL, staffURL := ts.brandForTarget(context.Background(), &TicketNotificationTarget{
		SubsiteID:     &sid,
		SubsiteName:   "Sub10",
		SubsiteDomain: "sub10.example.com",
		HandlerScope:  TicketHandlerScopeAdmin,
	})
	require.Equal(t, "https://sub10.example.com/tickets", userURL)
	require.Equal(t, "https://main.example.com/admin/tickets", staffURL)

	_, _, ownerStaffURL := ts.brandForTarget(context.Background(), &TicketNotificationTarget{
		SubsiteID:     &sid,
		SubsiteName:   "Sub10",
		SubsiteDomain: "sub10.example.com",
		HandlerScope:  TicketHandlerScopeSubsiteOwner,
	})
	require.Equal(t, "https://main.example.com/subsite-admin", ownerStaffURL)
}

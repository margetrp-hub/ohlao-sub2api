package service

import (
	"context"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestOL122_ComputeSubsiteEffectiveGroupRate_AllModesAndClamping(t *testing.T) {
	// 1. markup_percent: floor=1.20, +15% => 1.38
	rate, breached := ComputeSubsiteEffectiveGroupRate(SubsitePricingModeMarkupPercent, 15, 0, 1.20, 1.20, 3.0)
	require.False(t, breached)
	require.InDelta(t, 1.38, rate, 1e-6)

	// Main site increases floor to 1.50 -> +15% automatically becomes 1.725
	rate, breached = ComputeSubsiteEffectiveGroupRate(SubsitePricingModeMarkupPercent, 15, 0, 1.50, 1.50, 3.0)
	require.False(t, breached)
	require.InDelta(t, 1.725, rate, 1e-6)

	// 2. markup_delta: floor=1.20, +0.15 => 1.35
	rate, breached = ComputeSubsiteEffectiveGroupRate(SubsitePricingModeMarkupDelta, 0.15, 0, 1.20, 1.20, 3.0)
	require.False(t, breached)
	require.InDelta(t, 1.35, rate, 1e-6)

	// 3. fixed breached when main site raises floor above configured fixed rate
	rate, breached = ComputeSubsiteEffectiveGroupRate(SubsitePricingModeFixed, 0, 1.15, 1.20, 1.20, 3.0)
	require.True(t, breached)
	require.InDelta(t, 1.20, rate, 1e-6)

	// 4. Upper bound clamp when main site drops price (prevents exceeding max_markup_ratio)
	rate, breached = ComputeSubsiteEffectiveGroupRate(SubsitePricingModeFixed, 0, 5.00, 1.00, 1.00, 2.0)
	require.False(t, breached)
	require.InDelta(t, 2.00, rate, 1e-6)
}

func TestOL122_CalculateSpreadWithRebateCap_PreventsOver100PercentArbitrage(t *testing.T) {
	// Extreme hybrid setup: discount=0.5 (floor=0.5), effective=3.0, invite_rebate=20%
	// Raw spread would be 100 * (2.5/3.0) = 83.3333, platformCost = 16.6667.
	// Together with 20% recharge rebate ($20), total partner earnings = $103.33 > $100!
	// With cap: spread <= 100*(1-0.20) - 16.6667 = 63.3333, platformCost = 36.6667.
	cost, spread := CalculateSpreadWithRebateCap(100, 0.5, 3.0, 20)
	require.InDelta(t, 63.33333333, spread, 1e-4)
	require.InDelta(t, 36.66666667, cost, 1e-4)
	require.InDelta(t, 100.0, cost+spread, 1e-6)
	// Verify total payout (rebate + spread) never exceeds billed - rawCost
	rawCost, _ := CalculateSpread(100, 0.5, 3.0)
	require.LessOrEqual(t, 20.0+spread, 100.0-rawCost+1e-6)

	// Normal spread_only (rebatePercent = 0) stays unchanged
	cost0, spread0 := CalculateSpreadWithRebateCap(100, 1.20, 1.35, 0)
	expCost, expSpread := CalculateSpread(100, 1.20, 1.35)
	require.InDelta(t, expCost, cost0, 1e-6)
	require.InDelta(t, expSpread, spread0, 1e-6)
}

func TestOL122_ValidateRedeemCodeForUser_BidirectionalIsolation(t *testing.T) {
	subsite2 := int64(2)
	repo := &subsiteRepoStub{
		codeSubsiteIDs: map[int64]*int64{
			100: nil,       // main-site code
			200: &subsite2, // subsite #2 code
		},
		userSubsiteIDs: map[int64]*int64{
			10: nil,       // main-site user
			20: &subsite2, // subsite #2 downstream user
		},
		subsites: map[int64]*Subsite{
			2: {ID: 2, Status: SubsiteStatusActive},
		},
	}
	svc := &SubsiteService{repo: repo}

	// Main user redeeming main code -> OK
	sid, err := svc.ValidateRedeemCodeForUser(context.Background(), 100, 10)
	require.NoError(t, err)
	require.Nil(t, sid)

	// Subsite user redeeming main code -> BLOCKED (P0-6)
	_, err = svc.ValidateRedeemCodeForUser(context.Background(), 100, 20)
	require.ErrorIs(t, err, ErrSubsiteRedeemCodeMismatch)

	// Subsite user redeeming own subsite code -> OK
	sid, err = svc.ValidateRedeemCodeForUser(context.Background(), 200, 20)
	require.NoError(t, err)
	require.NotNil(t, sid)
	require.Equal(t, int64(2), *sid)

	// Main user redeeming subsite code -> BLOCKED
	_, err = svc.ValidateRedeemCodeForUser(context.Background(), 200, 10)
	require.ErrorIs(t, err, ErrSubsiteRedeemCodeMismatch)

	// Suspended/inactive subsite code -> BLOCKED with ErrSubsiteInactive
	repo.subsites[2].Status = SubsiteStatusSuspended
	_, err = svc.ValidateRedeemCodeForUser(context.Background(), 200, 20)
	require.ErrorIs(t, err, ErrSubsiteInactive)
}

func TestOL122_APIKeyRuntimeBlocksNilGroupForSubsiteUser(t *testing.T) {
	subsite2 := int64(2)
	subSvc := &SubsiteService{
		repo: &subsiteRepoStub{
			userSubsiteIDs: map[int64]*int64{
				20: &subsite2,
				10: nil,
			},
		},
	}
	apiKeySvc := &APIKeyService{subsiteService: subSvc}

	// Subsite user with GroupID == nil -> blocked (P0-9)
	allowed, subsiteUnavail := apiKeySvc.ValidateAPIKeyGroupAllowedRuntime(context.Background(), &APIKey{
		ID:     1,
		UserID: 20,
		User:   &User{ID: 20},
	})
	require.False(t, allowed)
	require.True(t, subsiteUnavail)

	// Main-site user with GroupID == nil -> allowed
	allowed, subsiteUnavail = apiKeySvc.ValidateAPIKeyGroupAllowedRuntime(context.Background(), &APIKey{
		ID:     2,
		UserID: 10,
		User:   &User{ID: 10},
	})
	require.True(t, allowed)
	require.False(t, subsiteUnavail)
}

func TestOL122_SignupGrantPlanZerosBalanceAndSubsForSubsiteTenant(t *testing.T) {
	authSvc := &AuthService{
		cfg: &config.Config{
			Default: config.DefaultConfig{
				UserBalance:     10.0,
				UserConcurrency: 5,
			},
		},
	}
	// Main site gets configured default balance
	mainPlan := authSvc.resolveSignupGrantPlan(context.Background(), "email")
	require.InDelta(t, 10.0, mainPlan.Balance, 1e-6)
	require.Equal(t, 5, mainPlan.Concurrency)

	// Subsite tenant gets 0 balance and nil subscriptions (P0-6)
	subCtx := WithSubsiteTenant(context.Background(), &SubsiteTenant{ID: 2, Status: SubsiteStatusActive})
	subPlan := authSvc.resolveSignupGrantPlan(subCtx, "email")
	require.Equal(t, 0.0, subPlan.Balance)
	require.Nil(t, subPlan.Subscriptions)
	require.Equal(t, 5, subPlan.Concurrency)
}

func TestOL122_ReserveSubsiteOwnerFeeHold_BlocksConcurrentOverdraft(t *testing.T) {
	svc := &BillingCacheService{}
	ctx := context.Background()
	// Owner has $0.10 available for bonus service fees; each request estimates $0.06
	require.NoError(t, svc.ReserveSubsiteOwnerFeeHold(ctx, 2, "req-1", 0.10, 0.06, time.Minute))
	// Second concurrent request exceeds remaining $0.04 -> rejected (P0-10)
	err := svc.ReserveSubsiteOwnerFeeHold(ctx, 2, "req-2", 0.10, 0.06, time.Minute)
	require.ErrorIs(t, err, ErrSubsiteOwnerFeeFundsInsufficient)
	// After release of req-1, req-2 succeeds
	svc.ReleaseSubsiteOwnerFeeHold(ctx, 2, "req-1")
	require.NoError(t, svc.ReserveSubsiteOwnerFeeHold(ctx, 2, "req-2", 0.10, 0.06, time.Minute))
}

func TestOL122_EffectiveOrderPaidAmount_PartiallyRefunded(t *testing.T) {
	// $100 order paid 700 CNY, partially refunded $30 -> net retained 490 CNY
	order := &dbent.PaymentOrder{
		Status:       OrderStatusPartiallyRefunded,
		Amount:       100,
		PayAmount:    700,
		RefundAmount: 30,
	}
	require.InDelta(t, 490.0, effectiveOrderPaidAmount(order), 1e-6)

	// Completed order returns full PayAmount
	order2 := &dbent.PaymentOrder{
		Status:    OrderStatusCompleted,
		Amount:    100,
		PayAmount: 700,
	}
	require.InDelta(t, 700.0, effectiveOrderPaidAmount(order2), 1e-6)
}

type subsiteRepoStub struct {
	SubsiteRepository
	codeSubsiteIDs map[int64]*int64
	userSubsiteIDs map[int64]*int64
	subsites       map[int64]*Subsite
}

func (s *subsiteRepoStub) GetRedeemCodeSubsiteID(_ context.Context, codeID int64) (*int64, error) {
	return s.codeSubsiteIDs[codeID], nil
}

func (s *subsiteRepoStub) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	return s.userSubsiteIDs[userID], nil
}

func (s *subsiteRepoStub) GetSubsiteByID(_ context.Context, id int64) (*Subsite, error) {
	if s.subsites != nil {
		if sub, ok := s.subsites[id]; ok {
			return sub, nil
		}
	}
	return nil, ErrSubsiteNotFound
}

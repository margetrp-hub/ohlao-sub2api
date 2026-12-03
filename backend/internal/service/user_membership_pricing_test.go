package service

import (
	"context"
	"github.com/stretchr/testify/require"
	"math"
	"testing"
	"time"
)

func TestMembershipSettingsValidationAndDiscount(t *testing.T) {
	tiers := defaultMembershipTiers()
	require.NoError(t, validateMembershipTiers(tiers))
	for _, tier := range tiers {
		require.Equal(t, 1.0, tier.Discount)
	}
	tiers[2].Discount = .9
	tiers[3].Discount = .85
	tiers[4].Discount = .8
	tiers[5].Discount = .75
	tiers[2].Name = "自定义等级"
	require.NoError(t, validateMembershipTiers(tiers))
	require.Equal(t, "自定义等级", membershipForTiers(500, tiers).Tier.Name)
	for _, bad := range []float64{0, 1.01, .999, math.NaN(), math.Inf(1)} {
		copy := append([]MembershipTier(nil), tiers...)
		copy[2].Discount = bad
		require.Error(t, validateMembershipTiers(copy))
	}
	key := &APIKey{Group: &Group{RateMultiplier: 3, ImageRateIndependent: true, ImageRateMultiplier: 4}, Membership: &tiers[2]}
	text, image := computePeakAwareMultipliers(key, 3, time.Now())
	require.InDelta(t, 2.7, text, 1e-10)
	require.InDelta(t, 3.6, image, 1e-10)
	// Pricing does not modify the cached group/key or supplier rate.
	require.Equal(t, 3.0, key.Group.RateMultiplier)
	require.Equal(t, 4.0, key.Group.ImageRateMultiplier)
	ctx := WithMembershipPricing(context.Background(), tiers[2])
	require.Equal(t, .9, requestMembershipDiscount(ctx))
	d, level := usageMembershipSnapshot(key)
	require.Equal(t, .9, *d)
	require.Equal(t, 2, *level)
	key.Membership = &tiers[3]
	require.Equal(t, .9, *d)
	require.Equal(t, 2, *level)
}

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestGroupFallbackPricingSnapshot(t *testing.T) {
	at := time.Date(2026, 11, 10, 8, 0, 0, 0, time.UTC)
	ctx := WithRequestGroupPricing(context.Background(), RequestGroupPricing{UserID: 1, GroupID: 2, BaseMultiplier: 0, PricingAt: at})
	require.Zero(t, (&GatewayService{}).ResolveUserGroupRateMultiplier(ctx, 1, 2, 9))
	require.Zero(t, (&OpenAIGatewayService{}).ResolveUserGroupRateMultiplier(ctx, 1, 2, 9))
	require.Equal(t, float64(9), (&GatewayService{}).ResolveUserGroupRateMultiplier(ctx, 1, 3, 9))
	require.Equal(t, float64(9), (&OpenAIGatewayService{}).ResolveUserGroupRateMultiplier(ctx, 5, 2, 9))
	_, gatewayAt := WithGatewayTokenRequestPricing(ctx)
	require.Equal(t, at, gatewayAt)
	_, openAIAt := (&OpenAIGatewayService{}).WithOpenAIRequestPricingContext(ctx, nil)
	require.Equal(t, at, openAIAt)
}

type fallbackRPMCache struct {
	UserRPMCache
	user, group int
}

func (c *fallbackRPMCache) IncrementUserRPM(context.Context, int64) (int, error) {
	c.user++
	return c.user, nil
}
func (c *fallbackRPMCache) IncrementUserGroupRPM(context.Context, int64, int64) (int, error) {
	c.group++
	return 1, nil
}

func TestGroupFallbackGlobalRPMCountsIncomingRequestOnce(t *testing.T) {
	cache := &fallbackRPMCache{}
	billing := &BillingCacheService{userRPMCache: cache}
	user := &User{ID: 1, RPMLimit: 1}
	ctx := WithGroupFallbackRequest(context.Background())
	for _, id := range []int64{1, 2, 3} {
		require.NoError(t, billing.checkRPM(ctx, user, &Group{ID: id, RPMLimit: 10}))
	}
	require.Equal(t, 1, cache.user)
	require.Equal(t, 3, cache.group)
	require.ErrorIs(t, billing.checkRPM(WithGroupFallbackRequest(context.Background()), user, &Group{ID: 1, RPMLimit: 10}), ErrUserRPMExceeded)
}

func TestGroupFallbackSafetyEvidenceIsStickyThroughDetachedContext(t *testing.T) {
	ctx := WithGroupFallbackSafety(context.Background())
	require.False(t, GroupFallbackAcceptanceUnknown(ctx))
	MarkGroupFallbackAcceptanceUnknown(context.WithoutCancel(ctx))
	require.True(t, GroupFallbackAcceptanceUnknown(ctx))
	require.False(t, GroupFallbackAcceptanceUnknown(WithGroupFallbackSafety(ctx)))
}

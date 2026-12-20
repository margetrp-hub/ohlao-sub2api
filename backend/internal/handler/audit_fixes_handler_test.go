//go:build unit

package handler

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestValidateOpenAIWSTurnAuthorization_AlignsBillingGroupAndInheritsMembership(t *testing.T) {
	ctx := context.Background()
	gid1 := int64(10)
	gid2 := int64(20)
	connMembership := &service.MembershipTier{Level: 3, Name: "VIP3", Discount: 0.85}

	connKey := &service.APIKey{
		ID:         1,
		UserID:     100,
		Status:     service.StatusActive,
		GroupID:    &gid1,
		Group:      &service.Group{ID: gid1, Status: service.StatusActive, SelfOperatedFundingMode: service.SubsiteFundingModeBalanceOnly},
		User:       &service.User{ID: 100, Status: service.StatusActive},
		Membership: connMembership,
	}

	t.Run("mid-connection group switch pins BeforeTurn to connection billing group without mutating latestKey", func(t *testing.T) {
		latestSwitched := &service.APIKey{
			ID:      1,
			UserID:  100,
			Status:  service.StatusActive,
			GroupID: &gid2,
			Group:   &service.Group{ID: gid2, Status: service.StatusActive, SelfOperatedFundingMode: service.SubsiteFundingModeBonusOnly},
			User:    &service.User{ID: 100, Status: service.StatusActive},
		}
		got, err := validateOpenAIWSTurnAuthorization(ctx, nil, connKey, latestSwitched, nil)
		require.NoError(t, err)
		require.NotNil(t, got)
		require.NotNil(t, got.GroupID)
		require.Equal(t, gid1, *got.GroupID, "BeforeTurn must use connection's billing group to prevent bonus_only split-brain")
		require.Equal(t, service.SubsiteFundingModeBalanceOnly, got.Group.SelfOperatedFundingMode)
		require.Equal(t, connMembership, got.Membership)
		require.Equal(t, gid2, *latestSwitched.GroupID, "must not mutate cached latestKey")
		require.Nil(t, latestSwitched.Membership, "must not mutate cached latestKey")
	})

	t.Run("same group inherits connKey.Membership without mutating cached latestKey", func(t *testing.T) {
		latestSame := &service.APIKey{
			ID:      1,
			UserID:  100,
			Status:  service.StatusActive,
			GroupID: &gid1,
			Group:   &service.Group{ID: gid1, Status: service.StatusActive},
			User:    &service.User{ID: 100, Status: service.StatusActive},
		}
		got, err := validateOpenAIWSTurnAuthorization(ctx, nil, connKey, latestSame, nil)
		require.NoError(t, err)
		require.NotNil(t, got)
		require.Equal(t, connMembership, got.Membership)
		require.Nil(t, latestSame.Membership, "must not mutate shared cached latestKey in place")
	})
}

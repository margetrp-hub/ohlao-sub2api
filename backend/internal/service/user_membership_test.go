package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMembershipConsumptionThresholds(t *testing.T) {
	for _, tc := range []struct {
		total     float64
		level     int
		remaining float64
	}{
		{0, 0, 100}, {99.99999999, 0, .00000001}, {100, 1, 400}, {499.99, 1, .01},
		{500, 2, 1500}, {1999.99, 2, .01}, {2000, 3, 3000}, {4999.99, 3, .01},
		{5000, 4, 5000}, {9999.99, 4, .01}, {10000, 5, 0}, {100000, 5, 0},
	} {
		m := membershipForTiers(tc.total, defaultMembershipTiers())
		require.Equal(t, tc.level, m.Tier.Level)
		require.InDelta(t, tc.remaining, m.Remaining, 1e-9)
		require.GreaterOrEqual(t, m.Progress, 0.0)
		require.LessOrEqual(t, m.Progress, 1.0)
		if tc.level == 5 {
			require.Nil(t, m.NextTier)
		}
	}
}

package service

import (
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestValidateAndNormalizeSubsiteSearchPrice(t *testing.T) {
	// nil stays nil
	got, err := validateAndNormalizeSubsiteSearchPrice(nil)
	require.NoError(t, err)
	require.Nil(t, got)

	// positive preserved
	pos := 8.5
	got, err = validateAndNormalizeSubsiteSearchPrice(&pos)
	require.NoError(t, err)
	require.NotNil(t, got)
	require.InDelta(t, 8.5, *got, 1e-9)

	// -0.0 normalized to +0.0 non-nil (explicit free)
	negZero := math.Copysign(0, -1)
	got, err = validateAndNormalizeSubsiteSearchPrice(&negZero)
	require.NoError(t, err)
	require.NotNil(t, got)
	require.Equal(t, 0.0, *got)
	require.False(t, math.Signbit(*got))

	// negative clears to nil (default pricing)
	neg := -2.0
	got, err = validateAndNormalizeSubsiteSearchPrice(&neg)
	require.NoError(t, err)
	require.Nil(t, got)

	// invalid values rejected
	for _, bad := range []float64{math.NaN(), math.Inf(1), math.Inf(-1), 1000000} {
		v := bad
		_, err = validateAndNormalizeSubsiteSearchPrice(&v)
		require.Error(t, err)
	}
}

func TestAggregateSubsiteSelfOperatedUpstreamBalance(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	fresh := now.Add(30 * time.Minute).Format(time.RFC3339)

	makeProbe := func(remaining float64, unit, receivedAt string) map[string]any {
		return map[string]any{
			UpstreamBillingProbeExtraKey: map[string]any{
				"status": "ok",
				"balance": map[string]any{
					"status":      "ok",
					"received_at": receivedAt,
					"fresh_until": fresh,
					"data": map[string]any{
						"remaining": remaining,
						"unit":      unit,
					},
				},
			},
		}
	}

	accounts := []Account{
		{
			ID: 1, Credentials: map[string]any{"base_url": "https://api.vendor-a.test/v1"},
			Extra: makeProbe(12.5, "USD", now.Add(-5*time.Minute).Format(time.RFC3339)),
		},
		{
			ID: 2, Credentials: map[string]any{"base_url": "https://api.vendor-a.test/v1"},
			Extra: makeProbe(7.5, "USD", now.Add(-2*time.Minute).Format(time.RFC3339)),
		},
		{
			ID: 3, Credentials: map[string]any{"base_url": "https://api.vendor-b.test"},
			Extra: makeProbe(200.0, "CNY", now.Add(-1*time.Minute).Format(time.RFC3339)),
		},
		// Shared wallet deduplication: only newest (88.0) counts once for 2 accounts.
		{
			ID: 4, Credentials: map[string]any{"base_url": "https://api.shared.test"},
			Extra: map[string]any{
				"upstream_billing_user_id": "u-1",
				UpstreamBillingProbeExtraKey: map[string]any{
					"status": "ok",
					"balance": map[string]any{
						"status":      "ok",
						"received_at": now.Add(-20 * time.Minute).Format(time.RFC3339),
						"fresh_until": fresh,
						"data": map[string]any{
							"mode": "unrestricted", "remaining": 100.0, "wallet_balance": 100.0, "unit": "USD",
						},
					},
				},
			},
		},
		{
			ID: 5, Credentials: map[string]any{"base_url": "https://api.shared.test"},
			Extra: map[string]any{
				"upstream_billing_user_id": "u-1",
				UpstreamBillingProbeExtraKey: map[string]any{
					"status": "ok",
					"balance": map[string]any{
						"status":      "ok",
						"received_at": now.Add(-2 * time.Minute).Format(time.RFC3339),
						"fresh_until": fresh,
						"data": map[string]any{
							"mode": "unrestricted", "remaining": 88.0, "wallet_balance": 88.0, "unit": "USD",
						},
					},
				},
			},
		},
		// Failed probe counted separately.
		{
			ID: 6, Credentials: map[string]any{"base_url": "https://api.vendor-a.test"},
			Extra: map[string]any{
				UpstreamBillingProbeExtraKey: map[string]any{
					"status":  "failed",
					"balance": map[string]any{"status": "failed"},
				},
			},
		},
	}

	got := aggregateSubsiteSelfOperatedUpstreamBalance(accounts, now)
	require.NotNil(t, got)
	require.Equal(t, 5, got.ProbedAccounts)
	require.Equal(t, 1, got.ProbeFailed)
	require.Len(t, got.Currencies, 2)
	require.Len(t, got.Upstreams, 3)

	byKey := make(map[string]SubsiteUpstreamHostBalance, len(got.Upstreams))
	for _, u := range got.Upstreams {
		byKey[u.UpstreamHost+"|"+u.Currency] = u
	}
	require.InDelta(t, 20.0, byKey["api.vendor-a.test|USD"].Total, 1e-6)
	require.Equal(t, 2, byKey["api.vendor-a.test|USD"].Accounts)
	require.InDelta(t, 200.0, byKey["api.vendor-b.test|CNY"].Total, 1e-6)
	require.InDelta(t, 88.0, byKey["api.shared.test|USD"].Total, 1e-6)
	require.Equal(t, 2, byKey["api.shared.test|USD"].Accounts)
}

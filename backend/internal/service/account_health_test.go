package service

import (
	"database/sql"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func testHealthCfg() AccountHealthSettings { return DefaultAccountHealthSettings() }
func healthyAccountRow() accountHealthRow {
	return accountHealthRow{id: 1, name: "a", platform: "openai", status: StatusActive, schedulable: true}
}

func TestAccountHealthObservationDoesNotInventAvailability(t *testing.T) {
	now, cfg := time.Now(), testHealthCfg()
	r := healthyAccountRow()
	snap := decideAccountHealth(r, cfg, now)
	require.Equal(t, "unknown", snap.State)
	require.Nil(t, snap.Score)
	require.Nil(t, snap.ErrRate)
	r.ok, r.err = 3, 3
	snap = decideAccountHealth(r, cfg, now)
	require.Equal(t, "unknown", snap.State)
	require.Nil(t, snap.Score)
	require.Equal(t, .5, *snap.ErrRate)
	r.ok, r.err = 4, 6
	snap = decideAccountHealth(r, cfg, now)
	require.Equal(t, "unhealthy", snap.State)
	require.Equal(t, 40, *snap.Score)
	require.False(t, snap.Isolated, "a high error rate is not an actual isolation")
	r.ok, r.err = 10, 0
	r.until = sql.NullTime{Time: now.Add(time.Hour), Valid: true}
	r.reason = sql.NullString{String: "health:manual", Valid: true}
	snap = decideAccountHealth(r, cfg, now)
	require.Equal(t, "healthy", snap.Observation)
	require.Equal(t, "isolated", snap.State)
	require.True(t, snap.Isolated)
	r.ok = 0
	snap = decideAccountHealth(r, cfg, now)
	require.Equal(t, "unknown", snap.Observation)
	require.Equal(t, "isolated", snap.State, "expired observations cannot turn isolation green")
	require.Nil(t, snap.Score)
}

func TestAccountHealthReportsOtherSchedulerRestrictions(t *testing.T) {
	now := time.Now()
	r := healthyAccountRow()
	r.ok = 100
	r.reason = sql.NullString{String: "refresh:failed", Valid: true}
	r.until = sql.NullTime{Time: now.Add(time.Minute), Valid: true}
	r.rateLimit, r.overload = r.until, r.until
	r.expires = sql.NullTime{Time: now.Add(-time.Minute), Valid: true}
	r.autoPause, r.schedulable = true, false
	snap := decideAccountHealth(r, testHealthCfg(), now)
	require.Equal(t, "restricted", snap.State)
	require.Equal(t, "healthy", snap.Observation)
	require.False(t, snap.Isolated)
	require.ElementsMatch(t, []string{"scheduling_disabled", "expired", "rate_limit", "overload", "cooldown"}, snap.BlockedReasons)
}

func TestAccountHealthNormalizationAndDefaults(t *testing.T) {
	d := DefaultAccountHealthSettings()
	require.True(t, d.Enabled)
	require.False(t, d.AutoIsolate)
	for _, threshold := range []float64{.01, .1, .5, 1} {
		got := normalizeAccountHealthSettings(AccountHealthSettings{IsolateErrRate: threshold, RecoverErrRate: 1})
		require.Less(t, got.RecoverErrRate, got.IsolateErrRate)
	}
	got := normalizeAccountHealthSettings(AccountHealthSettings{WindowMinutes: 999999, IntervalSeconds: 999999, CooldownMinutes: 999999})
	require.Equal(t, 1440, got.WindowMinutes)
	require.Equal(t, 3600, got.IntervalSeconds)
	require.Equal(t, 1440, got.CooldownMinutes)
	require.Equal(t, "50.0%", formatRate(.5))
}

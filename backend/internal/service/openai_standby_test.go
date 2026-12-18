//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestOpenAIStandbyOnlyAfterProvenFailure(t *testing.T) {
	resetOpenAIAdvancedSchedulerSettingCacheForTest()
	t.Cleanup(resetOpenAIAdvancedSchedulerSettingCacheForTest)
	keys, repo, groups := fallbackFixture()
	key := repo.key
	for _, g := range groups.groups {
		g.ForceOpenAIFast = true
		g.SubscriptionType = SubscriptionTypeStandard
	}
	cfg := &config.Config{}
	opts := &cfg.Gateway.OpenAIScheduler
	opts.StandbyGroupID = 1
	opts.StandbyPrimaryAccountID = 21
	opts.StandbyPoolGroupID = 2
	opts.StandbyAccountIDs = []int64{22, 23}
	accounts := []Account{*affinityRelayAccount(21), *affinityRelayAccount(22), *affinityRelayAccount(23)}
	snapshot := &openAISnapshotCacheStub{accountsByID: map[int64]*Account{}}
	for i := range accounts {
		a := &accounts[i]
		a.Status = StatusActive
		a.Schedulable = true
		a.Concurrency = 1
		a.GroupIDs = []int64{2}
		snapshot.accountsByID[a.ID] = a
	}
	p := &accounts[0]
	p.GroupIDs = []int64{1}
	snapshot.snapshotAccounts = []*Account{p}
	var acquired, released []int64
	slots := schedulerTestConcurrencyCache{acquiredIDs: &acquired, releasedIDs: &released, acquireResults: map[int64]bool{}}
	cache := &affinityTestCache{}
	cache.sessionBindings = map[string]int64{"openai:warm": 21}
	svc := &OpenAIGatewayService{cfg: cfg, accountRepo: schedulerTestOpenAIAccountRepo{accounts: accounts}, schedulerSnapshot: &SchedulerSnapshotService{cache: snapshot, groupRepo: groups}, cache: cache, concurrencyService: NewConcurrencyService(slots), rateLimitService: newOpenAIAdvancedSchedulerRateLimitService("true")}
	ctx := svc.WithDeferredOpenAIBinding(WithGroupFallbackSafety(context.Background()), "warm")
	const model = "gpt-6.3-astra"
	normal := func(want bool) {
		t.Helper()
		sel, _, err := svc.SelectAccountWithSchedulerForCapability(ctx, key.GroupID, "", "warm", model, nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, true, PlatformOpenAI)
		if !want {
			require.ErrorIs(t, err, ErrNoAvailableAccounts)
			require.Nil(t, sel)
			return
		}
		require.NoError(t, err)
		require.EqualValues(t, 21, sel.Account.ID)
		sel.ReleaseFunc()
	}
	choose := func(want int64, fail *UpstreamFailoverError) {
		t.Helper()
		var failed map[int64]struct{}
		if fail != nil {
			failed = map[int64]struct{}{21: {}}
		}
		sel, d := svc.SelectOpenAIStandby(ctx, keys, key, model, failed, fail)
		if want == 0 {
			require.Nil(t, sel)
			return
		}
		require.NotNil(t, sel)
		require.True(t, sel.Acquired)
		require.Equal(t, want, sel.Account.ID)
		require.True(t, d.PreserveBinding)
		require.Equal(t, "standby", d.Layer)
		require.NoError(t, svc.CommitOpenAIBinding(ctx, key.GroupID, "warm", want, d, failed))
		sel.ReleaseFunc()
		require.EqualValues(t, 21, cache.sessionBindings["openai:warm"])
		require.EqualValues(t, 1, *key.GroupID)
		require.Equal(t, 4.0, key.Group.RateMultiplier)
		require.False(t, key.GroupFallbackEnabled)
	}
	normal(true)
	choose(0, nil)
	require.Equal(t, []int64{21}, acquired)
	choose(0, &UpstreamFailoverError{StatusCode: 502})
	choose(0, &UpstreamFailoverError{StatusCode: 504, RejectedBeforeProcessing: true})
	choose(0, &UpstreamFailoverError{StatusCode: 503, RejectedBeforeProcessing: true, SafeToFailoverAfterWrite: true})
	choose(0, &UpstreamFailoverError{StatusCode: 429, RejectedBeforeProcessing: true, BoundUpstreamPassthrough: true})
	choose(22, &UpstreamFailoverError{StatusCode: 429, RejectedBeforeProcessing: true})
	now := time.Now()
	svc.recordOpenAIAccountModelTransientFailure(p, model, now)
	choose(0, nil)
	svc.recordOpenAIAccountModelTransientFailure(p, model, now)
	normal(false)
	choose(22, nil)
	svc.recordOpenAIAccountModelTransientFailure(p, model, now)
	choose(22, nil)
	slots.acquireResults[22] = false
	choose(23, nil)
	slots.acquireResults[23] = false
	choose(0, nil)
	delete(slots.acquireResults, 22)
	delete(slots.acquireResults, 23)
	svc.clearOpenAIAccountModelTransientState(21, model)
	choose(0, nil)
	normal(true)
	until := now.Add(time.Minute)
	p.TempUnschedulableUntil = &until
	choose(22, nil)
	require.Equal(t, int64(22), released[len(released)-1])
	p.Schedulable = false
	choose(0, nil)
	p.Schedulable = true
	groups.groups[2].ForceOpenAIFast = false
	choose(0, nil)
	groups.groups[2].ForceOpenAIFast = true
	groups.groups[2].MaxReasoningEffort = "low"
	choose(0, nil)
	groups.groups[2].MaxReasoningEffort = ""
	key.User.RestrictPublicGroups = true
	choose(0, nil)
	key.User.RestrictPublicGroups = false
	accounts[1].Credentials = map[string]any{"model_mapping": map[string]any{model: "gpt-5.4"}}
	choose(23, nil)
	require.Equal(t, []int64{22, 23}, released[len(released)-2:])
	accounts[1].Credentials = nil
	accounts[1].GroupIDs = nil
	accounts[2].GroupIDs = nil
	choose(0, nil)
	accounts[1].GroupIDs = []int64{2}
	key.GroupFallbackEnabled = true
	choose(0, nil)
	key.GroupFallbackEnabled = false
	MarkGroupFallbackAcceptanceUnknown(ctx)
	choose(0, nil)
}

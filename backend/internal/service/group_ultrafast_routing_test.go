//go:build unit

package service

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAIUltrafastExactRoute(t *testing.T) {
	const sol, astra, other = "gpt-6.2-sol", "gpt-6.2-astra", "gpt-6.3-astra"
	group := &Group{ID: 91, Platform: PlatformOpenAI, Hydrated: true, Status: StatusActive,
		OpenAIUltrafast:     GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{sol, astra}, Multiplier: 1},
		ModelRoutingEnabled: true, ModelRouting: map[string][]int64{sol: {2}, astra: {2}},
	}
	ctx := context.WithValue(context.Background(), ctxkey.Group, group)
	ordinary := Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
		Status: StatusActive, Schedulable: true, Concurrency: 1, GroupIDs: []int64{group.ID, 92},
		Extra:       map[string]any{"openai_responses_supported": true},
		Credentials: map[string]any{"base_url": "https://ordinary.example/v1", "model_mapping": map[string]any{sol: sol, astra: astra, other: other}}}
	dedicated := Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Priority: 20,
		Status: StatusActive, Schedulable: true, Concurrency: 1, GroupIDs: []int64{group.ID},
		Extra:       map[string]any{"openai_responses_supported": true},
		Credentials: map[string]any{"base_url": "https://dedicated.example/v1", "model_mapping": map[string]any{sol: sol, astra: astra}}}
	metadata := map[string]UpstreamModelMetadata{}
	for _, model := range []string{sol, astra} {
		metadata[model] = UpstreamModelMetadata{ID: model, CodexToolCapabilities: map[string]json.RawMessage{
			"service_tiers": json.RawMessage(`[{"id":"priority","name":"Fast"},{"id":"ultrafast","name":"Ultrafast"}]`),
		}}
	}
	dedicated.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: metadata})
	accounts := []Account{ordinary, dedicated}
	t.Run("catalog", func(t *testing.T) {
		for _, model := range []string{sol, astra, other} {
			manifest, err := buildCodexModelsManifestForAccounts(PlatformOpenAI, []string{model}, accounts, group, nil, false)
			require.NoError(t, err)
			require.Equal(t, model, gjson.GetBytes(manifest, "models.0.slug").String())
			require.Equal(t, model != other, gjson.GetBytes(manifest, `models.0.service_tiers.#(id=="ultrafast")`).Exists(), model)
		}
	})
	for _, mode := range []string{"legacy", "batch", "advanced"} {
		t.Run(mode, func(t *testing.T) {
			resetOpenAIAdvancedSchedulerSettingCacheForTest()
			t.Cleanup(resetOpenAIAdvancedSchedulerSettingCacheForTest)
			svc := newOpenAICompactionSchedulerTestService(accounts, mode == "advanced")
			svc.cfg.Gateway.Scheduling.LoadBatchEnabled = mode == "batch"
			svc.cache = &schedulerTestGatewayCache{sessionBindings: map[string]int64{"openai:existing": ordinary.ID}}
			require.NoError(t, svc.getOpenAIWSStateStore().BindResponseAccount(ctx, group.ID, "resp_old", ordinary.ID, time.Hour))
			for _, tc := range []struct {
				name, model, session, previous string
				excluded                       map[int64]struct{}
				want                           int64
			}{
				{"fresh", sol, "", "", nil, dedicated.ID},
				{"sticky", astra, "existing", "", nil, dedicated.ID},
				{"previous", sol, "", "resp_old", nil, dedicated.ID},
				{"retry", astra, "", "", map[int64]struct{}{dedicated.ID: {}}, 0},
				{"other model", other, "", "", nil, ordinary.ID},
			} {
				t.Run(tc.name, func(t *testing.T) {
					got, _, err := svc.SelectAccountWithSchedulerForCapability(ctx, &group.ID, tc.previous, tc.session,
						tc.model, tc.excluded, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false)
					if got != nil && got.ReleaseFunc != nil {
						defer got.ReleaseFunc()
					}
					if tc.want == 0 {
						require.ErrorIs(t, err, ErrNoAvailableAccounts)
						require.Nil(t, got)
						return
					}
					require.NoError(t, err)
					require.NotNil(t, got)
					require.Equal(t, tc.want, got.Account.ID)
				})
			}
		})
	}
	t.Run("only matching explicit policy and group", func(t *testing.T) {
		svc := newOpenAICompactionSchedulerTestService([]Account{ordinary}, false)
		for _, change := range []func(*Group){
			func(g *Group) { g.ModelRoutingEnabled = false },
			func(g *Group) { g.ModelRouting = map[string][]int64{"gpt-*": {2}} },
			func(g *Group) { g.OpenAIUltrafast.Enabled = false },
			func(g *Group) { g.OpenAIUltrafast.Models = []string{astra} },
			func(g *Group) { g.Hydrated = false },
			func(g *Group) { g.ID = 92 },
		} {
			copy := *group
			change(&copy)
			got, err := svc.SelectAccountForModel(context.WithValue(ctx, ctxkey.Group, &copy), &group.ID, "", sol)
			require.NoError(t, err)
			require.Equal(t, ordinary.ID, got.ID)
		}
		_, err := svc.SelectAccountForModel(ctx, &group.ID, "", sol)
		require.ErrorIs(t, err, ErrNoAvailableAccounts)
		_, err = svc.SelectAccountWithLoadAwareness(ctx, &group.ID, "", sol, nil)
		require.ErrorIs(t, err, ErrNoAvailableAccounts)
		require.NoError(t, svc.getOpenAIWSStateStore().BindResponseAccount(ctx, group.ID, "resp_old", ordinary.ID, time.Hour))
		previous, err := svc.SelectAccountByPreviousResponseID(ctx, &group.ID, "resp_old", sol, nil, false)
		require.NoError(t, err)
		require.Nil(t, previous)
	})
	t.Run("mapped away from policy model", func(t *testing.T) {
		changed := dedicated
		changed.Credentials = map[string]any{"model_mapping": map[string]any{sol: other}}
		svc := newOpenAICompactionSchedulerTestService([]Account{ordinary, changed}, false)
		_, err := svc.SelectAccountForModel(ctx, &group.ID, "", sol)
		require.ErrorIs(t, err, ErrNoAvailableAccounts)
	})
}

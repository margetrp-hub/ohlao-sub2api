package service

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestOpenAIResponsesToolRouting_AccountMappingAndToolHistory(t *testing.T) {
	for _, body := range []string{
		`{"tools":[{"type":"namespace","name":"functions","tools":[{"type":"custom","name":"exec"}]}]}`,
		`{"input":[{"type":"additional_tools","tools":[{"type":"function","name":"exec"}]}]}`,
		`{"input":[{"type":"tool_search_output","tools":[{"type":"function","name":"exec"}]}]}`,
		`{"input":[{"type":"custom_tool_call_output","call_id":"call_1","output":"ok"}]}`,
		`{"input":[{"type":"function_call_output","call_id":"call_1","output":"ok"}]}`,
	} {
		for _, model := range []string{"gpt-6.1-sol", "gpt-6.1-terra", "gpt-6.3-astra", "gpt-6.3-astra-2026-12-11"} {
			t.Run(model+body, func(t *testing.T) {
				ctx := WithOpenAIResponsesToolRequirements(context.Background(), []byte(body))
				account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
					Credentials: map[string]any{"model_mapping": map[string]any{"customer-alias": model}},
					Extra:       map[string]any{"openai_responses_supported": false}}
				require.False(t, openAIAccountSupportsResponsesTools(ctx, account, "customer-alias", false))
				account.Extra["openai_responses_mode"] = "force_responses"
				require.True(t, openAIAccountSupportsResponsesTools(ctx, account, "customer-alias", false))
				account.Extra = map[string]any{"openai_responses_supported": true, "openai_responses_mode": "force_chat_completions"}
				require.False(t, openAIAccountSupportsResponsesTools(ctx, account, "customer-alias", false))
				account.Extra = nil // Unknown support retains the existing native path.
				require.True(t, openAIAccountSupportsResponsesTools(ctx, account, "customer-alias", false))
			})
		}
	}
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Extra: map[string]any{"openai_responses_supported": false}}
	ctx := WithOpenAIResponsesToolRequirements(context.Background(), []byte(`{"tools":[{"type":"function","name":"exec"}]}`))
	require.True(t, openAIAccountSupportsResponsesTools(ctx, account, "gpt-5.4", false))
	ctx = WithOpenAIResponsesToolRequirements(ctx, []byte(`{"input":[{"role":"user","content":"hello"}],"tools":[]}`))
	require.True(t, openAIAccountSupportsResponsesTools(ctx, account, "gpt-6.1-sol", false))
	require.True(t, openAIAccountSupportsResponsesTools(ctx, account, "gpt-6.3-astra", false))
}

func TestOpenAIResponsesToolRouting_SelectionStickyFailoverAndRecheck(t *testing.T) {
	for _, model := range []string{"gpt-6.1-sol", "gpt-6.3-astra"} {
		t.Run(model, func(t *testing.T) { checkResponsesToolSelection(t, model) })
	}
}

func checkResponsesToolSelection(t *testing.T, model string) {
	t.Helper()
	for _, advanced := range []string{"false", "true"} {
		for _, previous := range []string{"", "resp_tools_stale"} {
			t.Run(fmt.Sprintf("advanced=%s/previous=%s", advanced, previous), func(t *testing.T) {
				resetOpenAIAdvancedSchedulerSettingCacheForTest()
				ctx := WithOpenAIResponsesToolRequirements(context.Background(), []byte(`{"tools":[{"type":"function","name":"exec"}]}`))
				groupID := int64(10112)
				accounts := []Account{
					{ID: 6063, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
						Schedulable: true, Concurrency: 1, Priority: 0, GroupIDs: []int64{groupID},
						Extra: map[string]any{"openai_responses_supported": false, "openai_apikey_responses_websockets_v2_enabled": true}},
					{ID: 6056, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
						Schedulable: true, Concurrency: 1, Priority: 5, GroupIDs: []int64{groupID},
						Extra: map[string]any{"openai_responses_mode": "force_responses", "openai_apikey_responses_websockets_v2_enabled": true}},
				}
				cfg := newSchedulerTestOpenAIWSV2Config()
				cfg.Gateway.Scheduling.LoadBatchEnabled = false
				cache := &schedulerTestGatewayCache{sessionBindings: map[string]int64{"openai:tools-session": 6063}}
				var acquired []int64
				svc := &OpenAIGatewayService{accountRepo: schedulerTestOpenAIAccountRepo{accounts: accounts},
					cache: cache, cfg: cfg, rateLimitService: newOpenAIAdvancedSchedulerRateLimitService(advanced),
					concurrencyService: NewConcurrencyService(schedulerTestConcurrencyCache{acquiredIDs: &acquired})}
				if previous != "" {
					require.NoError(t, svc.getOpenAIWSStateStore().BindResponseAccount(ctx, groupID, previous, 6063, time.Hour))
				}
				selectAccount := func(excluded map[int64]struct{}) (*AccountSelectionResult, OpenAIAccountScheduleDecision, error) {
					return svc.SelectAccountWithSchedulerForCapability(ctx, &groupID, previous, "tools-session", model, excluded,
						OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityChatCompletions, false, false, false)
				}
				selection, decision, err := selectAccount(nil)
				require.NoError(t, err)
				require.Equal(t, int64(6056), selection.Account.ID)
				require.False(t, decision.StickyPreviousHit)
				require.False(t, decision.StickySessionHit)
				require.Equal(t, int64(6056), cache.sessionBindings["openai:tools-session"])
				selection.ReleaseFunc()
				require.NotContains(t, acquired, int64(6063))
				// Retry must not fall back to the incompatible account once native capacity is exhausted.
				selection, _, err = selectAccount(map[int64]struct{}{6056: {}})
				require.Error(t, err)
				require.Nil(t, selection)
				// A formerly native sticky account is rejected on the final database check after a settings change.
				accounts[1].Extra = map[string]any{"openai_responses_supported": false}
				require.Nil(t, svc.recheckSelectedOpenAIAccountFromDB(ctx, &accounts[1], &groupID, PlatformOpenAI,
					model, false, OpenAIEndpointCapabilityChatCompletions))
			})
		}
	}
}

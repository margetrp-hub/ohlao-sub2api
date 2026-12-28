package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func newNativeCompactionSchedulerModes(t *testing.T, accounts []Account, cache GatewayCache) []struct {
	name string
	svc  *OpenAIGatewayService
} {
	t.Helper()
	makeSvc := func(loadBatch, advanced bool) *OpenAIGatewayService {
		cfg := &config.Config{}
		cfg.Gateway.Scheduling.LoadBatchEnabled = loadBatch
		svc := &OpenAIGatewayService{
			accountRepo:        schedulerTestOpenAIAccountRepo{accounts: accounts},
			cache:              cache,
			cfg:                cfg,
			concurrencyService: NewConcurrencyService(schedulerTestConcurrencyCache{}),
		}
		if advanced {
			svc.rateLimitService = newOpenAIAdvancedSchedulerRateLimitService("true")
		}
		return svc
	}
	return []struct {
		name string
		svc  *OpenAIGatewayService
	}{
		{name: "legacy_no_load_batch", svc: makeSvc(false, false)},
		{name: "legacy_load_batch", svc: makeSvc(true, false)},
		{name: "advanced_scheduler", svc: makeSvc(true, true)},
	}
}

func TestOpenAIGatewayService_NativeCompactionV2ExcludesUnsupportedAndPrefersSupported(t *testing.T) {
	groupID := int64(109)
	accounts := []Account{
		{
			ID: 35078, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 0, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_supported": false, "openai_responses_supported": true},
		},
		{
			ID: 34763, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 0, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_responses_supported": true},
		},
		{
			ID: 35073, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 1, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_supported": true, "openai_responses_supported": true},
		},
	}

	for _, mode := range newNativeCompactionSchedulerModes(t, accounts, &schedulerTestGatewayCache{}) {
		t.Run(mode.name, func(t *testing.T) {
			resetOpenAIAdvancedSchedulerSettingCacheForTest()

			normalSel, _, err := mode.svc.SelectAccountWithSchedulerForCapability(
				context.Background(), &groupID, "", "", "gpt-5.4",
				map[int64]struct{}{34763: {}, 35073: {}},
				OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false,
			)
			require.NoError(t, err)
			require.NotNil(t, normalSel)
			require.Equal(t, int64(35078), normalSel.Account.ID)

			compactSel, _, err := mode.svc.SelectAccountWithSchedulerForCapability(
				WithOpenAINativeCompactionRequired(context.Background()), &groupID, "", "", "gpt-5.4",
				nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false,
			)
			require.NoError(t, err)
			require.NotNil(t, compactSel)
			require.Equal(t, int64(35073), compactSel.Account.ID)
		})
	}
}

func TestOpenAIGatewayService_NativeCompactionV2EvictsStickyAndAllUnsupportedReturnsCompactError(t *testing.T) {
	groupID := int64(109)
	const sessionHash = "codex-session-sticky-35078"
	const stickyKey = "openai:" + sessionHash

	accounts := []Account{
		{
			ID: 35078, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 0, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_supported": false, "openai_responses_supported": true},
		},
		{
			ID: 35073, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 1, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_supported": true, "openai_responses_supported": true},
		},
	}

	for _, mode := range []struct {
		name      string
		loadBatch bool
		advanced  bool
	}{
		{name: "legacy_no_load_batch", loadBatch: false, advanced: false},
		{name: "legacy_load_batch", loadBatch: true, advanced: false},
		{name: "advanced_scheduler", loadBatch: true, advanced: true},
	} {
		t.Run("evict_sticky_"+mode.name, func(t *testing.T) {
			resetOpenAIAdvancedSchedulerSettingCacheForTest()
			cache := &schedulerTestGatewayCache{sessionBindings: map[string]int64{stickyKey: 35078}}
			cfg := &config.Config{}
			cfg.Gateway.Scheduling.LoadBatchEnabled = mode.loadBatch
			svc := &OpenAIGatewayService{
				accountRepo:        schedulerTestOpenAIAccountRepo{accounts: accounts},
				cache:              cache,
				cfg:                cfg,
				concurrencyService: NewConcurrencyService(schedulerTestConcurrencyCache{}),
			}
			if mode.advanced {
				svc.rateLimitService = newOpenAIAdvancedSchedulerRateLimitService("true")
			}

			sel, dec, err := svc.SelectAccountWithSchedulerForCapability(
				WithOpenAINativeCompactionRequired(context.Background()), &groupID, "", sessionHash, "gpt-5.4",
				nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false,
			)
			require.NoError(t, err)
			require.NotNil(t, sel)
			require.Equal(t, int64(35073), sel.Account.ID)
			require.False(t, dec.StickySessionHit)
			require.Equal(t, int64(35073), cache.sessionBindings[stickyKey])
		})
	}

	onlyUnsupported := []Account{
		{
			ID: 72001, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 10, Priority: 0, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_supported": false, "openai_responses_supported": true},
		},
		{
			ID: 72002, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 10, Priority: 1, GroupIDs: []int64{groupID},
			Extra: map[string]any{"openai_compact_mode": OpenAICompactModeForceOff, "openai_responses_supported": true},
		},
	}
	for _, mode := range newNativeCompactionSchedulerModes(t, onlyUnsupported, &schedulerTestGatewayCache{}) {
		t.Run("all_unsupported_"+mode.name, func(t *testing.T) {
			resetOpenAIAdvancedSchedulerSettingCacheForTest()
			sel, _, err := mode.svc.SelectAccountWithSchedulerForCapability(
				WithOpenAINativeCompactionRequired(context.Background()), &groupID, "", "", "gpt-5.4",
				nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false,
			)
			require.ErrorIs(t, err, ErrNoAvailableCompactAccounts)
			require.Nil(t, sel)
		})
	}

	t.Run("bypasses_unsupported_previous_response_id_without_deleting_binding", func(t *testing.T) {
		resetOpenAIAdvancedSchedulerSettingCacheForTest()
		ctx := context.Background()
		cfg := &config.Config{}
		cfg.Gateway.Scheduling.LoadBatchEnabled = true
		svc := &OpenAIGatewayService{
			accountRepo:        schedulerTestOpenAIAccountRepo{accounts: accounts},
			cache:              &schedulerTestGatewayCache{},
			cfg:                cfg,
			concurrencyService: NewConcurrencyService(schedulerTestConcurrencyCache{}),
			rateLimitService:   newOpenAIAdvancedSchedulerRateLimitService("true"),
		}
		store := svc.getOpenAIWSStateStore()
		require.NoError(t, store.BindResponseAccount(ctx, groupID, "resp_native_v2_prev", 35078, time.Hour))

		sel, dec, err := svc.SelectAccountWithSchedulerForCapability(
			WithOpenAINativeCompactionRequired(ctx), &groupID, "resp_native_v2_prev", "", "gpt-5.4",
			nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityResponses, false, false, false,
		)
		require.NoError(t, err)
		require.NotNil(t, sel)
		require.Equal(t, int64(35073), sel.Account.ID)
		require.False(t, dec.StickyPreviousHit)
		boundID, err := store.GetResponseAccount(ctx, groupID, "resp_native_v2_prev")
		require.NoError(t, err)
		require.Equal(t, int64(35078), boundID)
	})

	t.Run("does_not_filter_non_openai_platform", func(t *testing.T) {
		dsGroup := int64(99)
		dsAccounts := []Account{{
			ID: 35071, Platform: PlatformDeepseek, Type: AccountTypeAPIKey, Status: StatusActive,
			Schedulable: true, Concurrency: 100, Priority: 0, GroupIDs: []int64{dsGroup},
			Credentials: map[string]any{
				"model_mapping": map[string]any{"deepseek-chat": "deepseek-chat"},
			},
		}}
		for _, mode := range newNativeCompactionSchedulerModes(t, dsAccounts, &schedulerTestGatewayCache{}) {
			resetOpenAIAdvancedSchedulerSettingCacheForTest()
			sel, _, err := mode.svc.SelectAccountWithSchedulerForCapability(
				WithOpenAINativeCompactionRequired(context.Background()), &dsGroup, "", "sess-ds-1", "deepseek-chat",
				nil, OpenAIUpstreamTransportAny, OpenAIEndpointCapabilityChatCompletions, false, false, false, PlatformDeepseek,
			)
			require.NoError(t, err)
			require.NotNil(t, sel)
			require.Equal(t, int64(35071), sel.Account.ID)
		}
	})
}

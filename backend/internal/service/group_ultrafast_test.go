//go:build unit

package service

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestForcedUltrafastRequestsAndSettlement(t *testing.T) {
	account := &Account{ID: 3018, Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
		RateMultiplier: f64p(0.10)}
	group := &Group{ID: 10, Platform: PlatformOpenAI, Hydrated: true, Status: StatusActive, RateMultiplier: 0.12, ForceOpenAIFast: true,
		OpenAIUltrafast: GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6-astra", "gpt-6.1-sol"}, Multiplier: 6}}
	ctx := context.WithValue(context.Background(), ctxkey.Group, group)
	svc := newOpenAIGatewayServiceWithSettings(t, DefaultOpenAIFastPolicySettings())
	for _, model := range []string{"gpt-6-astra", "gpt-6.1-sol"} {
		for _, body := range []string{`{"input":"ok"}`, `{"input":"ok","service_tier":"priority"}`, `{"input":"ok","service_tier":"flex"}`} {
			updated, err := svc.applyOpenAIFastPolicyToBody(ctx, account, model, []byte(body))
			require.NoError(t, err)
			tier := gjson.GetBytes(updated, "service_tier").String()
			require.Equal(t, "ultrafast", tier)
			require.Equal(t, "ok", gjson.GetBytes(updated, "input").String())

			frame, blocked, err := svc.applyOpenAIFastPolicyToWSResponseCreate(ctx, account, model, []byte(`{"type":"response.create","service_tier":"priority"}`))
			require.NoError(t, err)
			require.Nil(t, blocked)
			require.Equal(t, tier, gjson.GetBytes(frame, "service_tier").String())

			usage := &openAIRecordUsageLogRepoStub{inserted: true}
			billing := newOpenAIRecordUsageServiceForTest(usage, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{}, nil)
			billing.channelService = newTestChannelServiceForStats(t, &Channel{ID: 1, Status: StatusActive}, group.ID, PlatformOpenAI)
			billing.resolver = NewModelPricingResolver(billing.channelService, billing.billingService)
			err = billing.RecordUsage(ctx, &OpenAIRecordUsageInput{
				Result: &OpenAIForwardResult{RequestID: "forced-ultrafast", Model: model, ServiceTier: &tier, UpstreamResponseServiceTier: "ultrafast",
					Usage: OpenAIUsage{InputTokens: 100, OutputTokens: 20}, Duration: time.Second},
				Account: account, APIKey: &APIKey{ID: 1018, GroupID: &group.ID, Group: group}, User: &User{ID: 2018},
			})
			require.NoError(t, err)
			standard, err := billing.billingService.CalculateCost(model, UsageTokens{InputTokens: 100, OutputTokens: 20}, 1)
			require.NoError(t, err)
			require.Equal(t, "ultrafast", *usage.lastLog.ServiceTier)
			require.InDelta(t, standard.TotalCost*6, usage.lastLog.TotalCost, 1e-10)
			require.InDelta(t, standard.TotalCost*6*0.12, usage.lastLog.ActualCost, 1e-10)
			require.NotNil(t, usage.lastLog.AccountStatsCost)
			require.InDelta(t, standard.TotalCost*6*0.10, *usage.lastLog.AccountStatsCost**usage.lastLog.AccountRateMultiplier, 1e-10)
		}
	}
	// Outside the configured group the same account must not force UltraFast.
	updated, err := svc.applyOpenAIFastPolicyToBody(context.Background(), account, "gpt-6.1-terra", []byte(`{"input":"ok"}`))
	require.NoError(t, err)
	require.False(t, gjson.GetBytes(updated, "service_tier").Exists())
	account.Type = AccountTypeOAuth
	updated, err = svc.applyOpenAIFastPolicyToBody(ctx, account, "gpt-6.1-sol", []byte(`{"input":"ok"}`))
	require.NoError(t, err)
	require.Equal(t, "ultrafast", gjson.GetBytes(updated, "service_tier").String())
	frame, blocked, err := svc.applyOpenAIFastPolicyToWSResponseCreate(ctx, account, "gpt-6.1-sol", []byte(`{"type":"response.create"}`))
	require.NoError(t, err)
	require.Nil(t, blocked)
	require.Equal(t, "ultrafast", gjson.GetBytes(frame, "service_tier").String())
}

func TestForcedUltrafastForwardEntry(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, accountType := range []string{AccountTypeAPIKey, AccountTypeOAuth} {
		for _, stream := range []bool{false, true} {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			body := []byte(`{"model":"gpt-6.1-sol","input":"hello","stream":false}`)
			response := `{"id":"resp-forced","model":"gpt-6.1-sol","service_tier":"ultrafast","output":[],"usage":{"input_tokens":100,"output_tokens":20}}`
			contentType := "application/json"
			if stream {
				body = []byte(`{"model":"gpt-6.1-sol","input":"hello","stream":true}`)
				response = "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":" + response + "}\n\n"
				contentType = "text/event-stream"
			}
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", bytes.NewReader(body))
			upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: 200,
				Header: http.Header{"Content-Type": []string{contentType}}, Body: io.NopCloser(strings.NewReader(response))}}
			svc := newOpenAIGatewayServiceWithSettings(t, DefaultOpenAIFastPolicySettings())
			svc.cfg = &config.Config{Gateway: config.GatewayConfig{ForceCodexCLI: false}}
			svc.httpUpstream = upstream
			account := &Account{ID: 1, Platform: PlatformOpenAI, Type: accountType, Concurrency: 1,
				Credentials: map[string]any{"api_key": "test", "access_token": "test", "chatgpt_account_id": "test"},
				Extra:       map[string]any{"openai_responses_supported": true, "openai_oauth_responses_websockets_v2_mode": OpenAIWSIngressModeOff}}
			group := &Group{ID: 10, Platform: PlatformOpenAI, Hydrated: true, Status: StatusActive,
				OpenAIUltrafast: GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: 6}}
			ctx := context.WithValue(context.Background(), ctxkey.Group, group)
			result, err := svc.Forward(ctx, c, account, body)
			require.NoError(t, err)
			require.Equal(t, "ultrafast", gjson.GetBytes(upstream.lastBody, "service_tier").String())
			require.NotNil(t, result.ServiceTier)
			require.Equal(t, "ultrafast", *result.ServiceTier)
			require.Equal(t, "ultrafast", result.UpstreamResponseServiceTier)
			require.Equal(t, 100, result.Usage.InputTokens)
		}
	}
}

func TestForcedUltrafastValidationAndBlock(t *testing.T) {
	for _, policy := range []GroupOpenAIUltrafastConfig{
		{Enabled: true, Multiplier: 6},
		{Enabled: true, Models: []string{"gpt-*"}, Multiplier: 6},
		{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: -6},
		{Enabled: true, Models: []string{""}, Multiplier: 6},
	} {
		_, err := normalizeGroupOpenAIUltrafast(PlatformOpenAI, policy)
		require.Error(t, err)
	}
	policy := GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: 6}
	_, err := normalizeGroupOpenAIUltrafast(PlatformOpenAI, policy)
	require.NoError(t, err)
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeOAuth}
	group := &Group{ID: 10, Platform: PlatformOpenAI, Hydrated: true, Status: StatusActive, OpenAIUltrafast: policy}
	ctx := context.WithValue(context.Background(), ctxkey.Group, group)
	svc := newOpenAIGatewayServiceWithSettings(t, &OpenAIFastPolicySettings{Rules: []OpenAIFastPolicyRule{
		{ServiceTier: "ultrafast", Scope: BetaPolicyScopeAll, Action: BetaPolicyActionBlock},
	}})
	_, err = svc.applyOpenAIFastPolicyToBody(ctx, account, "gpt-6.1-sol", []byte(`{"input":"hello"}`))
	var blocked *OpenAIFastBlockedError
	require.ErrorAs(t, err, &blocked)
	_, wsBlocked, err := svc.applyOpenAIFastPolicyToWSResponseCreate(ctx, account, "gpt-6.1-sol", []byte(`{"type":"response.create"}`))
	require.NoError(t, err)
	require.NotNil(t, wsBlocked)
	group.OpenAIUltrafast.Enabled = false
	cleared, err := normalizeGroupOpenAIUltrafast(PlatformOpenAI, group.OpenAIUltrafast)
	require.NoError(t, err)
	require.Empty(t, cleared.Models)
	require.Nil(t, group.openAIUltrafastForModel("gpt-6.1-sol"))
}

func TestForcedUltrafastSettlementBoundaries(t *testing.T) {
	for _, accountType := range []string{AccountTypeAPIKey, AccountTypeOAuth} {
		for _, tc := range []struct {
			name, observed       string
			configured, resolver bool
			input                int
			want                 float64
		}{
			{"contract", "ultrafast", true, true, 100, 6},
			{"long-context-exemption", "ultrafast", true, true, 300000, 6},
			{"legacy-billing-entry", "ultrafast", true, false, 300000, 6},
			{"response-downgrade", "default", true, true, 100, 1},
			{"unconfigured-group", "ultrafast", false, true, 100, 2},
		} {
			t.Run(tc.name, func(t *testing.T) {
				account := &Account{ID: 3018, Platform: PlatformOpenAI, Type: accountType, RateMultiplier: f64p(0.10),
					Credentials: map[string]any{}, Extra: map[string]any{"openai_long_context_billing_enabled": true}}
				group := &Group{ID: 10, Platform: PlatformOpenAI, Hydrated: true, Status: StatusActive, RateMultiplier: 0.12, LongContextPricingEnabled: true}
				if tc.configured {
					group.OpenAIUltrafast = GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: 6, NoLongContext: true}
				}
				usage := &openAIRecordUsageLogRepoStub{inserted: true}
				users := &openAIRecordUsageUserRepoStub{}
				billing := newOpenAIRecordUsageServiceForTest(usage, users, &openAIRecordUsageSubRepoStub{}, nil)
				billing.channelService = newTestChannelServiceForStats(t, &Channel{ID: 1, Status: StatusActive}, group.ID, PlatformOpenAI)
				if tc.resolver {
					billing.resolver = NewModelPricingResolver(billing.channelService, billing.billingService)
				}
				tier := "ultrafast"
				input := &OpenAIRecordUsageInput{
					Result: &OpenAIForwardResult{RequestID: tc.name, Model: "gpt-6.1-sol", ServiceTier: &tier, UpstreamResponseServiceTier: tc.observed,
						Usage: OpenAIUsage{InputTokens: tc.input, OutputTokens: 20}, Duration: time.Second},
					Account: account, APIKey: &APIKey{ID: 1018, GroupID: &group.ID, Group: group}, User: &User{ID: 2018},
				}
				require.NoError(t, billing.RecordUsage(context.Background(), input))
				pricing, err := billing.billingService.GetModelPricing("gpt-6.1-sol")
				require.NoError(t, err)
				base := float64(tc.input)*pricing.InputPricePerToken + 20*pricing.OutputPricePerToken
				require.InDelta(t, base*tc.want*0.12, usage.lastLog.ActualCost, 1e-10)
				require.NotNil(t, usage.lastLog.AccountStatsCost)
				require.InDelta(t, base*tc.want*0.10, *usage.lastLog.AccountStatsCost**usage.lastLog.AccountRateMultiplier, 1e-10)
				// Production uses the atomic billing repository, whose duplicate receipt
				// must not fall back to a second wallet deduction.
				usage.inserted = false
				billing.usageBillingRepo = &openAIRecordUsageBillingRepoStub{result: &UsageBillingApplyResult{Applied: false}}
				require.NoError(t, billing.RecordUsage(context.Background(), input))
				require.Equal(t, 1, users.deductCalls)
				// Request-scoped overrides never mutate the shared model price card.
				ordinary, err := billing.billingService.CalculateCostWithServiceTier("gpt-6.1-sol", UsageTokens{InputTokens: 100, OutputTokens: 20}, 1, "ultrafast")
				require.NoError(t, err)
				require.InDelta(t, (100*pricing.InputPricePerToken+20*pricing.OutputPricePerToken)*2, ordinary.TotalCost, 1e-10)
			})
		}
	}
}

func TestGroupUltrafastUpdateAndDisable(t *testing.T) {
	group := &Group{ID: 168, Platform: PlatformOpenAI, Status: StatusActive}
	repo := &groupRepoStubForAdmin{getByID: group}
	invalidator := &authCacheInvalidatorStub{}
	svc := &adminServiceImpl{groupRepo: repo, authCacheInvalidator: invalidator}
	policy := GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: 6, NoLongContext: true}
	updated, err := svc.UpdateGroup(context.Background(), group.ID, &UpdateGroupInput{OpenAIUltrafast: &policy})
	require.NoError(t, err)
	require.Equal(t, policy, updated.OpenAIUltrafast)
	require.Equal(t, []int64{group.ID}, invalidator.groupIDs)
	policy.Enabled = false
	updated, err = svc.UpdateGroup(context.Background(), group.ID, &UpdateGroupInput{OpenAIUltrafast: &policy})
	require.NoError(t, err)
	require.Equal(t, GroupOpenAIUltrafastConfig{}, updated.OpenAIUltrafast)
	cleared, err := normalizeGroupOpenAIUltrafast(PlatformAnthropic, policy)
	require.NoError(t, err)
	require.Equal(t, GroupOpenAIUltrafastConfig{}, cleared)
}

func TestGroupUltrafastPlazaScheduleMatchesSettlement(t *testing.T) {
	billing := newOpenAIRecordUsageServiceForTest(&openAIRecordUsageLogRepoStub{}, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{}, nil)
	group := &Group{ID: 168, Platform: PlatformOpenAI, LongContextPricingEnabled: true,
		OpenAIUltrafast: GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{"gpt-6.1-sol"}, Multiplier: 6, NoLongContext: true}}
	billing.channelService = newTestChannelServiceForStats(t, &Channel{ID: 1, Status: StatusActive}, group.ID, PlatformOpenAI)
	resolver := NewModelPricingResolver(billing.channelService, billing.billingService)
	schedule, err := billing.billingService.ResolveContextPricingSchedule(context.Background(), resolver, ContextPricingScheduleInput{Model: "gpt-6.1-sol", Group: group, Platform: PlatformOpenAI})
	require.NoError(t, err)
	require.Len(t, schedule.Tiers, 1)
	require.Equal(t, 6.0, schedule.IncludedUltrafastMultiplier)
	price, err := billing.billingService.GetModelPricing("gpt-6.1-sol")
	require.NoError(t, err)
	require.InDelta(t, price.InputPricePerToken*6, *schedule.Tiers[0].Input, 1e-12)
	require.InDelta(t, price.OutputPricePerToken*6, *schedule.Tiers[0].Output, 1e-12)
	require.InDelta(t, price.CacheReadPricePerToken*6, *schedule.Tiers[0].CacheRead, 1e-12)
	group.OpenAIUltrafast.Enabled = false
	ordinary, err := billing.billingService.ResolveContextPricingSchedule(context.Background(), resolver, ContextPricingScheduleInput{Model: "gpt-6.1-sol", Group: group, Platform: PlatformOpenAI})
	require.NoError(t, err)
	require.InDelta(t, price.InputPricePerToken, *ordinary.Tiers[0].Input, 1e-12)
	require.Zero(t, ordinary.IncludedUltrafastMultiplier)
}

func TestGroupUltrafastInflightReservation(t *testing.T) {
	svc := newInflightEstimateGateway(t, nil)
	group := &Group{ID: 168, Platform: PlatformOpenAI, RateMultiplier: 0.12}
	key := &APIKey{User: &User{ID: 1}, GroupID: &group.ID, Group: group}
	req := InflightEstimateRequest{Model: "gpt-6.1-sol", BodyBytes: 4000, MaxTokens: 1000}
	standard, ok := svc.EstimateInflightReservation(context.Background(), key, req)
	require.True(t, ok)
	group.OpenAIUltrafast = GroupOpenAIUltrafastConfig{Enabled: true, Models: []string{req.Model}, Multiplier: 6}
	ultrafast, ok := svc.EstimateInflightReservation(context.Background(), key, req)
	require.True(t, ok)
	require.InDelta(t, standard*6, ultrafast, 1e-12)
	group.OpenAIUltrafast.Enabled = false
	again, ok := svc.EstimateInflightReservation(context.Background(), key, req)
	require.True(t, ok)
	require.InDelta(t, standard, again, 1e-12)
}

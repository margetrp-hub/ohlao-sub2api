package service

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/stretchr/testify/require"
)

func TestOpenAIUpstreamCorrelation_PartialUsagePersistsSeparateBillingAndSupplierIDs(t *testing.T) {
	usageRepo := &openAIRecordUsageLogRepoStub{inserted: true}
	billingRepo := &openAIRecordUsageBillingRepoStub{}
	svc := newOpenAIRecordUsageServiceWithBillingRepoForTest(usageRepo, billingRepo, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{}, nil)
	ctx := context.WithValue(context.Background(), ctxkey.ClientRequestID, "local-interrupted-request")
	ctx, cancel := context.WithCancel(ctx)
	cancel()
	result, streamErr := openAIResultWithPartialUsage(&OpenAIForwardResult{
		UpstreamHeaders: http.Header{"X-Client-Request-Id": {"web_search:supplier-attempt"}},
		Usage:           OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40},
		Model:           "gpt-5.1", Stream: true, Duration: time.Second,
	}, context.Canceled)
	require.ErrorIs(t, streamErr, context.Canceled)
	require.NoError(t, svc.RecordUsage(ctx, &OpenAIRecordUsageInput{
		Result: result, APIKey: &APIKey{ID: 1}, User: &User{ID: 2},
		Account: &Account{ID: 3, Platform: PlatformOpenAI, Type: AccountTypeAPIKey},
	}))
	require.Equal(t, 1, billingRepo.calls)
	require.Nil(t, billingRepo.lastCtxErr, "client cancellation must not cancel settlement")
	require.Equal(t, "client:local-interrupted-request", billingRepo.lastCmd.RequestID)
	require.Equal(t, "client:local-interrupted-request", usageRepo.lastLog.RequestID)
	require.NotNil(t, usageRepo.lastLog.UpstreamRequestID)
	require.Equal(t, "web_search:supplier-attempt", *usageRepo.lastLog.UpstreamRequestID)
	require.Equal(t, 8, usageRepo.lastLog.OutputTokens)
	require.Greater(t, usageRepo.lastLog.ActualCost, 0.0)
}

func TestOpenAIUpstreamCorrelation_ResponseIDDoesNotChangeBillingIdentity(t *testing.T) {
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	ctx := context.WithValue(context.Background(), ctxkey.ClientRequestID, "local-logical-request")
	for _, attemptID := range []string{"supplier-attempt-1", "supplier-attempt-2", "web_search:shared", "grok-video:shared", "grok_audio:shared", "grok_realtime:shared"} {
		headers := http.Header{}
		headers.Set("X-Client-Request-ID", attemptID)
		got := openAIUpstreamRequestID(account, headers)
		require.Equal(t, attemptID, got)
		stored := usageUpstreamRequestIDPtr(account, headers, false)
		require.NotNil(t, stored)
		require.Equal(t, attemptID, *stored)
		require.Equal(t, "client:local-logical-request", resolveUsageBillingRequestID(ctx, headers.Get("X-Request-ID")),
			"upstream attempt correlation must not change the logical request's billing dedup key")
	}
}

func TestOpenAIUpstreamCorrelation_PreservesExplicitHeaderAndProviderScope(t *testing.T) {
	headers := http.Header{}
	headers.Set("X-Client-Request-ID", "supplier-client-id")
	apiKey := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	require.Equal(t, "supplier-client-id", openAIUpstreamRequestID(apiKey, headers))
	for _, account := range []*Account{nil, {}, {Platform: PlatformOpenAI, Type: AccountTypeOAuth}, {Platform: PlatformAnthropic, Type: AccountTypeAPIKey}} {
		require.Empty(t, openAIUpstreamRequestID(account, headers))
		require.Nil(t, usageUpstreamRequestIDPtr(account, headers, false))
	}
	headers.Set("X-Request-ID", "provider-request-id")
	require.Equal(t, "provider-request-id", openAIUpstreamRequestID(apiKey, headers))
	apiKey.Extra = map[string]any{AccountExtraUpstreamRequestIDHeader: "X-Supplier-Trace"}
	require.Empty(t, openAIUpstreamRequestID(apiKey, headers), "do not replace a missing explicitly configured ID with a different identity")
	require.Nil(t, usageUpstreamRequestIDPtr(apiKey, headers, false))
	headers.Set("X-Supplier-Trace", " chosen-id ")
	require.Equal(t, "chosen-id", openAIUpstreamRequestID(apiKey, headers))
	apiKey.Extra[AccountExtraUpstreamRequestIDHeader] = "X-Client-Request-ID"
	require.Equal(t, "supplier-client-id", openAIUpstreamRequestID(apiKey, headers))
}

func TestOpenAIUpstreamCorrelation_AbsentAndOversizeIDsNeverBreakUsage(t *testing.T) {
	account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
	require.Empty(t, openAIUpstreamRequestID(account, nil))
	require.Nil(t, usageUpstreamRequestIDPtr(account, nil, false))
	headers := http.Header{}
	headers.Set("X-Client-Request-ID", strings.Repeat("界", 80))
	require.Nil(t, usageUpstreamRequestIDPtr(account, headers, true), "HTTP IDs must not be reused as per-turn WebSocket IDs")
	id := usageUpstreamRequestIDPtr(account, headers, false)
	require.NotNil(t, id)
	require.LessOrEqual(t, len(*id), maxUsageUpstreamRequestIDLen)
	require.True(t, utf8.ValidString(*id))
}

package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

// Use the real handler, WS adapter, RecordUsage and atomic billing dispatch.
// The local repository captures every Apply call, so duplicate submissions are
// visible instead of being hidden by a mock that returns an existing receipt.
type openAIWSPartialBillingRepo struct {
	service.UsageBillingRepository
	mu       sync.Mutex
	commands []service.UsageBillingCommand
}

func (r *openAIWSPartialBillingRepo) Apply(_ context.Context, command *service.UsageBillingCommand) (*service.UsageBillingApplyResult, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.commands = append(r.commands, *command)
	return &service.UsageBillingApplyResult{Applied: true}, nil
}

func (r *openAIWSPartialBillingRepo) snapshot() []service.UsageBillingCommand {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]service.UsageBillingCommand(nil), r.commands...)
}

type openAIWSPartialUserRepo struct {
	service.UserRepository
	user *service.User
}

func (r *openAIWSPartialUserRepo) GetByID(context.Context, int64) (*service.User, error) {
	return r.user, nil
}

type openAIWSPartialSettlementResult struct {
	commands     []service.UsageBillingCommand
	logs         []*service.UsageLog
	events       [][]byte
	upstreamHits []int
}

func runOpenAIWSPartialSettlement(t *testing.T, upstreamFrames ...[]string) openAIWSPartialSettlementResult {
	t.Helper()
	gin.SetMode(gin.TestMode)
	var hitsMu sync.Mutex
	var hits []int
	upstreamErrors := make(chan error, len(upstreamFrames))
	accounts := make([]service.Account, 0, len(upstreamFrames))
	for index, frames := range upstreamFrames {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			conn, err := coderws.Accept(w, r, &coderws.AcceptOptions{CompressionMode: coderws.CompressionContextTakeover})
			if err != nil {
				upstreamErrors <- err
				return
			}
			defer func() { _ = conn.CloseNow() }()
			ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
			defer cancel()
			_, _, err = conn.Read(ctx)
			if err != nil {
				upstreamErrors <- err
				return
			}
			hitsMu.Lock()
			hits = append(hits, index)
			hitsMu.Unlock()
			for _, frame := range frames {
				if err = conn.Write(ctx, coderws.MessageText, []byte(frame)); err != nil {
					upstreamErrors <- err
					return
				}
			}
			upstreamErrors <- nil
		}))
		t.Cleanup(upstream.Close)
		accounts = append(accounts, service.Account{
			ID: int64(9960 + index), Name: fmt.Sprintf("ws-partial-settlement-%d", index), Platform: service.PlatformOpenAI,
			Type: service.AccountTypeAPIKey, Status: service.StatusActive, Schedulable: true, Concurrency: 1, Priority: index + 1,
			Credentials: map[string]any{"api_key": "sk-test", "base_url": upstream.URL},
			Extra:       map[string]any{"openai_apikey_responses_websockets_v2_enabled": true, "openai_apikey_responses_websockets_v2_mode": service.OpenAIWSIngressModePassthrough},
		})
	}
	cfg := &config.Config{}
	cfg.RunMode = "standard"
	cfg.Default.RateMultiplier = 1
	cfg.Security.URLAllowlist.AllowInsecureHTTP = true
	cfg.Security.URLAllowlist.AllowPrivateHosts = true
	cfg.Gateway.OpenAIWS.Enabled = true
	cfg.Gateway.OpenAIWS.APIKeyEnabled = true
	cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2 = true
	cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
	cfg.Gateway.OpenAIWS.DialTimeoutSeconds = 3
	cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 3
	cfg.Gateway.OpenAIWS.WriteTimeoutSeconds = 3
	cfg.Gateway.MaxAccountSwitches = 3

	accountRepo := &openAIWSFailoverHandlerAccountRepoStub{accounts: accounts}
	usageRepo := &openAIWSUsageHandlerUsageLogRepoStub{created: make(chan *service.UsageLog, 8)}
	billingRepo := &openAIWSPartialBillingRepo{}
	user := &service.User{ID: 1760, Status: service.StatusActive, Balance: 1000}
	userRepo := &openAIWSPartialUserRepo{user: user}
	billingCache := service.NewBillingCacheService(nil, userRepo, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billingCache.Stop)
	rateLimits := service.NewRateLimitService(accountRepo, nil, cfg, nil, nil)
	gateway := service.NewOpenAIGatewayService(accountRepo, usageRepo, billingRepo, userRepo, nil, nil, nil, cfg,
		nil, nil, service.NewBillingService(cfg, nil), rateLimits, billingCache, nil, &service.DeferredService{},
		nil, nil, nil, nil, nil, nil, nil)
	cache := &concurrencyCacheMock{
		acquireUserSlotFn:    func(context.Context, int64, int, string) (bool, error) { return true, nil },
		acquireAccountSlotFn: func(context.Context, int64, int, string) (bool, error) { return true, nil },
	}
	h := &OpenAIGatewayHandler{gatewayService: gateway, billingCacheService: billingCache, apiKeyService: &service.APIKeyService{},
		concurrencyHelper: NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, time.Second), maxAccountSwitches: 3}
	groupID := int64(4260)
	apiKey := &service.APIKey{
		ID:      1860,
		Status:  service.StatusActive,
		GroupID: &groupID,
		User:    user,
		Group:   &service.Group{ID: groupID, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 1},
	}
	done := make(chan struct{})
	router := gin.New()
	router.Use(func(c *gin.Context) {
		defer close(done)
		c.Set(string(middleware.ContextKeyAPIKey), apiKey)
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: user.ID, Concurrency: 1})
		c.Next()
	})
	router.GET("/openai/v1/responses", h.ResponsesWebSocket)
	handlerServer := httptest.NewServer(router)
	t.Cleanup(handlerServer.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	client, _, err := coderws.Dial(ctx, "ws"+strings.TrimPrefix(handlerServer.URL, "http")+"/openai/v1/responses", nil)
	require.NoError(t, err)
	defer func() { _ = client.CloseNow() }()
	require.NoError(t, client.Write(ctx, coderws.MessageText, []byte(`{"type":"response.create","model":"gpt-5.4","stream":true}`)))
	var events [][]byte
	for {
		_, event, err := client.Read(ctx)
		if err != nil {
			break
		}
		events = append(events, append([]byte(nil), event...))
	}
	select {
	case <-done:
	case <-ctx.Done():
		t.Fatal("handler did not finish partial settlement")
	}
	for range upstreamFrames {
		select {
		case err := <-upstreamErrors:
			require.NoError(t, err)
		case <-ctx.Done():
			t.Fatal("upstream did not finish")
		}
	}
	var logs []*service.UsageLog
	for len(usageRepo.created) > 0 {
		logs = append(logs, <-usageRepo.created)
	}
	hitsMu.Lock()
	defer hitsMu.Unlock()
	return openAIWSPartialSettlementResult{commands: billingRepo.snapshot(), logs: logs, events: events, upstreamHits: append([]int(nil), hits...)}
}

func TestOpenAIResponsesWebSocket_PartialFailureSubmitsExactlyOneTokenBill(t *testing.T) {
	got := runOpenAIWSPartialSettlement(t, []string{
		`{"type":"response.created","response":{"id":"resp_partial_bill","model":"gpt-5.4"}}`,
		`{"type":"response.output_text.delta","response_id":"resp_partial_bill","delta":"partial answer"}`,
		`{"type":"response.in_progress","response":{"id":"resp_partial_bill","model":"gpt-5.4","usage":{"input_tokens":1200,"output_tokens":37,"input_tokens_details":{"cached_tokens":200}}}}`,
	})
	require.Equal(t, []int{0}, got.upstreamHits)
	require.Len(t, got.commands, 1, "a failed turn with observed usage must reach atomic billing exactly once")
	require.Len(t, got.logs, 1)
	bill := got.commands[0]
	require.Equal(t, "resp_partial_bill", bill.RequestID)
	require.Equal(t, 1000, bill.InputTokens)
	require.Equal(t, 200, bill.CacheReadTokens)
	require.Equal(t, 37, bill.OutputTokens)
	require.Greater(t, bill.BalanceCost, 0.0)
	require.Equal(t, bill.RequestID, got.logs[0].RequestID)
	require.InDelta(t, bill.BalanceCost, got.logs[0].ActualCost, 1e-8)
	require.True(t, got.logs[0].OpenAIWSMode)
	require.NotEmpty(t, got.events)
	for _, event := range got.events {
		require.NotEqual(t, "response.completed", gjson.GetBytes(event, "type").String(), "settling partial usage must not invent successful completion")
	}
}

func TestOpenAIResponsesWebSocket_PartialFailureWithoutUsageDoesNotBill(t *testing.T) {
	got := runOpenAIWSPartialSettlement(t, []string{
		`{"type":"response.output_text.delta","response_id":"resp_no_usage","delta":"partial answer"}`,
	})
	require.Empty(t, got.commands, "text output alone must not invent metered usage")
	require.Empty(t, got.logs)
}

func TestOpenAIResponsesWebSocket_FailoverAttemptDoesNotSubmitDuplicateTokenBill(t *testing.T) {
	got := runOpenAIWSPartialSettlement(t,
		[]string{`{"type":"error","error":{"code":"rate_limit_exceeded","type":"usage_limit_reached","message":"The usage limit has been reached"}}`},
		[]string{`{"type":"response.completed","response":{"id":"resp_final_bill","model":"gpt-5.4","status":"completed","usage":{"input_tokens":2300,"output_tokens":53}}}`},
	)
	require.Equal(t, []int{0, 1}, got.upstreamHits)
	require.Len(t, got.commands, 1, "a replayable failover sentinel must not submit an intermediate bill")
	require.Len(t, got.logs, 1)
	require.Equal(t, "resp_final_bill", got.commands[0].RequestID)
	require.Equal(t, int64(9961), got.commands[0].AccountID)
	require.Equal(t, 2300, got.commands[0].InputTokens)
	require.Equal(t, 53, got.commands[0].OutputTokens)
	require.Equal(t, "resp_final_bill", got.logs[0].RequestID)
}

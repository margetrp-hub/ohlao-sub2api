package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type fallbackCandidatesFunc func(context.Context, *service.APIKey, time.Time) ([]service.APIKeyGroupFallbackCandidate, error)

func (f fallbackCandidatesFunc) ResolveGroupFallbackCandidates(ctx context.Context, key *service.APIKey, at time.Time) ([]service.APIKeyGroupFallbackCandidate, error) {
	return f(ctx, key, at)
}

func fallbackTestCandidates() []service.APIKeyGroupFallbackCandidate {
	user := &service.User{ID: 7, Balance: 100, Status: service.StatusActive}
	out := make([]service.APIKeyGroupFallbackCandidate, 3)
	for i, rate := range []float64{1, .3, .7} {
		group := &service.Group{ID: int64(i + 1), Platform: service.PlatformOpenAI, Status: service.StatusActive, Hydrated: true, RateMultiplier: rate}
		key := &service.APIKey{ID: 70, UserID: user.ID, User: user, GroupID: &group.ID, Group: group, GroupFallbackEnabled: true}
		out[i] = service.APIKeyGroupFallbackCandidate{APIKey: key, Group: group, BaseRateMultiplier: rate, EffectiveRateMultiplier: rate}
	}
	return out
}

func fallbackTestRouter(candidates []service.APIKeyGroupFallbackCandidate, prepare func(*gin.Context) bool, endpoint gin.HandlerFunc) *gin.Engine {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(string(middleware.ContextKeyAPIKey), candidates[0].APIKey)
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7})
		c.Next()
	})
	router.Use(APIKeyGroupFallback(fallbackCandidatesFunc(func(context.Context, *service.APIKey, time.Time) ([]service.APIKeyGroupFallbackCandidate, error) {
		return candidates, nil
	}), prepare))
	router.Use(middleware.GroupModelAllowlist())
	router.POST("/v1/embeddings", endpoint)
	return router
}

func fallbackTestRequest(router *gin.Engine) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/embeddings", strings.NewReader(`{"model":"text-embedding-3-small","input":"hello"}`))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestGroupFallback_RoutedAttemptLifecycleAndSingleUsage(t *testing.T) {
	candidates := fallbackTestCandidates()
	cache := newHandlerInflightCache(100)
	cfg := &config.Config{}
	cfg.Billing.InflightReservation = config.InflightReservationConfig{Enabled: true, TTLSeconds: 60}
	billing := service.NewBillingCacheService(cache, nil, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billing.Stop)
	var groups, prepared []int64
	var tasks []service.UsageRecordTask
	var pricingAt time.Time
	activeSlots := 0
	router := fallbackTestRouter(candidates, func(c *gin.Context) bool {
		key, _ := middleware.GetAPIKeyFromContext(c)
		prepared = append(prepared, key.Group.ID)
		_, stale := c.Get("previous-account")
		require.False(t, stale)
		require.Empty(t, c.Errors)
		require.Empty(t, c.Writer.Header().Get("Retry-After"))
		return true
	}, func(c *gin.Context) {
		key, _ := middleware.GetAPIKeyFromContext(c)
		groups = append(groups, key.Group.ID)
		require.Equal(t, 0, activeSlots)
		require.Equal(t, 0, cache.count(), "old group reservation must be released before the next attempt")
		activeSlots++
		defer func() { activeSlots-- }()
		body, err := httputil.ReadRequestBodyWithPrealloc(c.Request)
		require.NoError(t, err)
		require.Contains(t, string(body), `"input":"hello"`)
		p, ok := service.RequestGroupPricingFromContext(c.Request.Context())
		require.True(t, ok)
		if pricingAt.IsZero() {
			pricingAt = p.PricingAt
		} else {
			require.Equal(t, pricingAt, p.PricingAt)
		}
		require.Equal(t, key.Group, c.Request.Context().Value(ctxkey.Group))
		done, err := reserveInflightBalance(c, billing, &countingEstimator{cost: p.BaseMultiplier, priced: true}, key, nil, tokenInflightEstimate("text-embedding-3-small", body))
		require.NoError(t, err)
		defer done()
		if key.Group.ID < 3 {
			c.Set("previous-account", int64(42))
			_ = c.Error(errors.New("discarded attempt"))
			c.Header("Retry-After", "60")
			if key.Group.ID == 1 {
				markOpsRoutingCapacityLimited(c)
			} else {
				rejection := &service.UpstreamFailoverError{StatusCode: 429, RejectedBeforeProcessing: true}
				observeGroupFallbackError(c.Request.Context(), rejection)
				markGroupFallbackExhausted(c, rejection)
			}
			c.JSON(503, gin.H{"error": "no capacity"})
			return
		}
		task, _ := wrapUsageRecordTaskContext(c.Request.Context(), func(ctx context.Context) {
			p, ok := service.RequestGroupPricingFromContext(ctx)
			require.True(t, ok)
			require.Equal(t, int64(3), p.GroupID)
			require.Equal(t, .7, (&service.OpenAIGatewayService{}).ResolveUserGroupRateMultiplier(ctx, 7, 3, 99))
		})
		tasks = append(tasks, task)
		c.JSON(200, gin.H{"group": key.Group.ID})
	})
	result := fallbackTestRequest(router)
	require.Equal(t, 200, result.Code)
	require.Equal(t, `{"group":3}`, result.Body.String())
	require.Equal(t, []int64{1, 2, 3}, groups)
	require.Equal(t, []int64{2, 3}, prepared)
	require.Len(t, tasks, 1)
	require.Equal(t, 1, cache.count(), "the final reservation is retained by the pending billing task")
	tasks[0](context.Background())
	require.Equal(t, 0, cache.count())
	require.Equal(t, int64(1), candidates[0].APIKey.Group.ID, "persisted primary key was never mutated")
	groups, prepared, tasks, pricingAt = nil, nil, nil, time.Time{}
	result = fallbackTestRequest(router)
	require.Equal(t, 200, result.Code)
	require.Equal(t, []int64{1, 2, 3}, groups, "every new request starts from the primary again")
	tasks[0](context.Background())
}

func TestGroupFallback_NeverReplaysCommittedOrUnknownWork(t *testing.T) {
	for _, mode := range []string{"output", "headers", "unknown", "internal unknown", "usage", "canceled"} {
		t.Run(mode, func(t *testing.T) {
			calls := 0
			var abandon func()
			router := fallbackTestRouter(fallbackTestCandidates(), nil, func(c *gin.Context) {
				calls++
				switch mode {
				case "output":
					_, _ = c.Writer.WriteString("data: first\n\n")
					c.Writer.Flush()
				case "headers":
					c.Writer.WriteHeaderNow()
				case "unknown":
					observeGroupFallbackError(c.Request.Context(), &service.UpstreamFailoverError{StatusCode: 503})
				case "internal unknown":
					service.MarkGroupFallbackAcceptanceUnknown(c.Request.Context())
				case "usage":
					_, abandon = wrapUsageRecordTaskContext(c.Request.Context(), func(context.Context) {})
				case "canceled":
					ctx, cancel := context.WithCancel(c.Request.Context())
					cancel()
					c.Request = c.Request.WithContext(ctx)
				}
				markGroupFallbackExhausted(c, &service.UpstreamFailoverError{StatusCode: 429, RejectedBeforeProcessing: true})
				c.JSON(503, gin.H{"error": "final"})
			})
			_ = fallbackTestRequest(router)
			if abandon != nil {
				abandon()
			}
			require.Equal(t, 1, calls)
		})
	}
}

func TestGroupFallback_ExhaustionKeepsFinalError(t *testing.T) {
	calls := 0
	router := fallbackTestRouter(fallbackTestCandidates(), nil, func(c *gin.Context) {
		calls++
		markOpsRoutingCapacityLimited(c)
		c.Header("Retry-After", "17")
		c.AbortWithStatusJSON(503, gin.H{"error": "final"})
	})
	result := fallbackTestRequest(router)
	require.Equal(t, 3, calls)
	require.Equal(t, 503, result.Code)
	require.Equal(t, "17", result.Header().Get("Retry-After"))
	require.Equal(t, `{"error":"final"}`, result.Body.String())
}

func TestGroupFallback_PrimaryPolicyAndBackupAllowlist(t *testing.T) {
	for _, mode := range []string{"primary denied", "skip cheaper", "skip all"} {
		t.Run(mode, func(t *testing.T) {
			candidates := fallbackTestCandidates()
			denied := service.GroupModelAllowlist{Enabled: true, Models: []string{"different-model"}}
			if mode == "primary denied" {
				candidates[0].Group.ModelAllowlist = denied
			} else {
				candidates[1].Group.ModelAllowlist = denied
			}
			if mode == "skip all" {
				candidates[2].Group.ModelAllowlist = denied
			}
			var groups []int64
			router := fallbackTestRouter(candidates, nil, func(c *gin.Context) {
				key, _ := middleware.GetAPIKeyFromContext(c)
				groups = append(groups, key.Group.ID)
				if key.Group.ID == 1 {
					markGroupFallbackNoAccount(c)
					c.Header("Retry-After", "13")
					c.JSON(503, gin.H{"error": "primary no capacity"})
					return
				}
				c.JSON(200, gin.H{"group": key.Group.ID})
			})
			result := fallbackTestRequest(router)
			switch mode {
			case "primary denied":
				require.Equal(t, 404, result.Code)
				require.Empty(t, groups)
			case "skip cheaper":
				require.Equal(t, 200, result.Code)
				require.Equal(t, []int64{1, 3}, groups)
			case "skip all":
				require.Equal(t, 503, result.Code)
				require.Equal(t, "13", result.Header().Get("Retry-After"))
				require.Equal(t, []int64{1}, groups)
			}
		})
	}
}

func TestGroupFallback_PlanFailurePreservesPrimaryUnlessRevoked(t *testing.T) {
	for _, planningErr := range []error{errors.New("rate store unavailable"), service.ErrGroupNotAllowed} {
		gin.SetMode(gin.TestMode)
		router := gin.New()
		key := fallbackTestCandidates()[0].APIKey
		router.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyAPIKey), key); c.Next() })
		router.Use(APIKeyGroupFallback(fallbackCandidatesFunc(func(context.Context, *service.APIKey, time.Time) ([]service.APIKeyGroupFallbackCandidate, error) {
			return nil, planningErr
		}), nil))
		calls := 0
		router.POST("/v1/embeddings", func(c *gin.Context) { calls++; c.JSON(200, gin.H{"primary": true}) })
		result := fallbackTestRequest(router)
		if errors.Is(planningErr, service.ErrGroupNotAllowed) {
			require.Equal(t, 403, result.Code)
			require.Zero(t, calls)
		} else {
			require.Equal(t, 200, result.Code)
			require.Equal(t, 1, calls)
		}
	}
}

func TestGroupFallback_BoundResourceAndRoutePolicy(t *testing.T) {
	for _, body := range []string{
		`{"previous_response_id":"resp-1"}`, `{"previous_response_id":null,"Previous_Response_ID":"resp-2"}`,
		`{"cachedContent":"cachedContents/1"}`, `{"input":[{"type":"item_reference","id":"x"}]}`,
		`{"input":[{"file_id":"file-1"}]}`,
	} {
		require.True(t, groupFallbackHasBoundResource([]byte(body)), body)
	}
	require.False(t, groupFallbackHasBoundResource([]byte(`{"model":"x","input":"hello","previous_response_id":null}`)))
	for _, route := range []string{"/v1/live", "/v1/images/generations/async", "/v1/images/batches", "/v1/videos/generations", "/v1/contents/generations/tasks", "/v1/messages/count_tokens"} {
		gin.SetMode(gin.TestMode)
		router := gin.New()
		router.POST(route, func(c *gin.Context) { require.False(t, groupFallbackInferenceRoute(c), route) })
		router.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, route, nil))
	}
}

func TestReserveInflightBalance_ClearsPreviousAttemptHandle(t *testing.T) {
	old := &service.InflightReservation{}
	ctx := service.WithInflightReservation(context.Background(), old)
	ctx, done, err := reserveInflightBalanceCtx(ctx, nil, nil, nil, nil, service.InflightEstimateRequest{})
	require.NoError(t, err)
	done()
	require.Nil(t, service.InflightReservationFromContext(ctx))
}

type groupRuntimeAccounts struct {
	service.AccountRepository
	byGroup  map[int64][]service.Account
	selected []int64
}

func (r *groupRuntimeAccounts) ListSchedulableByGroupIDAndPlatform(_ context.Context, groupID int64, _ string) ([]service.Account, error) {
	r.selected = append(r.selected, groupID)
	return append([]service.Account(nil), r.byGroup[groupID]...), nil
}
func (r *groupRuntimeAccounts) ListSchedulableByPlatform(context.Context, string) ([]service.Account, error) {
	var result []service.Account
	for _, accounts := range r.byGroup {
		result = append(result, accounts...)
	}
	return result, nil
}
func (r *groupRuntimeAccounts) ListSchedulableUngroupedByPlatform(ctx context.Context, platform string) ([]service.Account, error) {
	return r.ListSchedulableByPlatform(ctx, platform)
}
func (r *groupRuntimeAccounts) ListModelAvailabilityCandidates(ctx context.Context, groupID *int64, _ []string, _ bool) ([]service.Account, error) {
	if groupID != nil {
		return append([]service.Account(nil), r.byGroup[*groupID]...), nil
	}
	return r.ListSchedulableByPlatform(ctx, "")
}
func (r *groupRuntimeAccounts) GetByID(_ context.Context, id int64) (*service.Account, error) {
	for _, accounts := range r.byGroup {
		for _, account := range accounts {
			if account.ID == id {
				return &account, nil
			}
		}
	}
	return nil, service.ErrNoAvailableAccounts
}

type groupRuntimeUpstream struct {
	service.HTTPUpstream
	calls []int64
}

func (u *groupRuntimeUpstream) Do(_ *http.Request, _ string, accountID int64, _ int) (*http.Response, error) {
	u.calls = append(u.calls, accountID)
	status, body := 200, `{"object":"list","model":"text-embedding-3-small","data":[{"embedding":[0.1]}],"usage":{"prompt_tokens":1000,"total_tokens":1000}}`
	if accountID == 20 {
		status, body = 429, `{"error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}`
	}
	return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}, "X-Request-Id": {"group-fallback-billing"}}, Body: io.NopCloser(strings.NewReader(body))}, nil
}

type groupRuntimeLedger struct {
	service.UsageBillingRepository
	commands []service.UsageBillingCommand
}

func (l *groupRuntimeLedger) Apply(_ context.Context, command *service.UsageBillingCommand) (*service.UsageBillingApplyResult, error) {
	l.commands = append(l.commands, *command)
	balance := 100 - command.BalanceCost
	return &service.UsageBillingApplyResult{Applied: true, NewBalance: &balance}, nil
}

type groupRuntimeUsage struct {
	service.UsageLogRepository
	logs []service.UsageLog
}

func (u *groupRuntimeUsage) Create(_ context.Context, entry *service.UsageLog) (bool, error) {
	u.logs = append(u.logs, *entry)
	return true, nil
}

type groupRuntimeBalance struct{ *handlerInflightCache }

func (c *groupRuntimeBalance) DeductUserBalance(_ context.Context, _ int64, cost float64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.balance -= cost
	return nil
}

// This is a real routed handler journey: repository/scheduler no-account,
// HTTP 429 rejection, a different group's successful embedding, then one
// durable billing command and one usage row carrying that actual group/rate.
func TestGroupFallback_RealEmbeddingsHandlerBillsOnlySuccessfulGroup(t *testing.T) {
	candidates := fallbackTestCandidates()
	price := .000002 // stored per-token price: $2 / million input tokens
	for _, candidate := range candidates {
		candidate.Group.RateMultiplier = 9 // the request snapshot is a customer override
		candidate.Group.ModelPricing = []service.ChannelModelPricing{{Models: []string{"text-embedding-3-small"}, Platform: service.PlatformOpenAI, BillingMode: service.BillingModeToken, InputPrice: &price}}
	}
	account := func(id, groupID int64) service.Account {
		return service.Account{ID: id, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
			Status: service.StatusActive, Schedulable: true, GroupIDs: []int64{groupID},
			Credentials: map[string]any{"api_key": "test-only", "base_url": "https://api.example.test", "openai_capabilities": []string{"embeddings"}}}
	}
	repo := &groupRuntimeAccounts{byGroup: map[int64][]service.Account{2: {account(20, 2)}, 3: {account(30, 3)}}}
	upstream, ledger, usage := &groupRuntimeUpstream{}, &groupRuntimeLedger{}, &groupRuntimeUsage{}
	cache := &groupRuntimeBalance{newHandlerInflightCache(100)}
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Default.RateMultiplier = 1
	cfg.Billing.InflightReservation = config.InflightReservationConfig{Enabled: true, TTLSeconds: 60}
	billingCache := service.NewBillingCacheService(cache, nil, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billingCache.Stop)
	billing := service.NewBillingService(cfg, nil)
	gateway := service.NewOpenAIGatewayService(repo, usage, ledger, nil, nil, nil, nil, cfg, nil, nil, billing, nil, billingCache, upstream, &service.DeferredService{}, nil, nil, service.NewModelPricingResolver(nil, billing), nil, nil, nil, nil)
	h := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billingCache, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
	h.maxAccountSwitches = 1
	router := fallbackTestRouter(candidates, nil, h.Embeddings)
	result := fallbackTestRequest(router)
	require.Equal(t, 200, result.Code, result.Body.String())
	require.Contains(t, result.Body.String(), `"embedding"`)
	require.Equal(t, []int64{20, 30}, upstream.calls)
	require.Contains(t, repo.selected, int64(1))
	require.Len(t, ledger.commands, 1)
	require.Equal(t, int64(30), ledger.commands[0].AccountID)
	require.InDelta(t, .0014, ledger.commands[0].BalanceCost, 1e-10)
	require.Len(t, usage.logs, 1)
	require.Equal(t, int64(3), *usage.logs[0].GroupID)
	require.Equal(t, .7, usage.logs[0].RateMultiplier)
	require.InDelta(t, ledger.commands[0].BalanceCost, usage.logs[0].ActualCost, 1e-10)
	require.InDelta(t, 100-.0014, cache.balance, 1e-10)
	require.Equal(t, 0, cache.count())
}

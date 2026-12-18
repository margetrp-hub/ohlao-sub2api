package service

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestAffinityLatencyNeverEscapesEvenOutsideCanary(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	stats := newOpenAIAccountRuntimeStats()
	scheduler := defaultOpenAIAccountScheduler{service: svc, stats: stats}
	ms := 22000
	stats.report(21, true, &ms)
	outside := WithHeaderOverrideRequestScope(context.Background(), 41, 32, nil)
	inside := WithHeaderOverrideRequestScope(context.Background(), 41, 31, nil)
	escapes := func(ctx context.Context) bool {
		_, _, _, escape := scheduler.shouldEscapeStickyAccount(21, svc.openAIStickyEscapeConfig(ctx))
		return escape
	}
	require.False(t, escapes(outside))
	svc.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{31}
	require.False(t, escapes(inside))
	require.False(t, escapes(outside))
	require.False(t, escapes(context.Background()))
	svc.cfg.Gateway.OpenAIScheduler.StickyEscapeTTFTMs = 30000
	require.False(t, escapes(outside))
	svc.cfg.Gateway.OpenAIScheduler.StickyEscapeTTFTMs = 1
	require.False(t, escapes(inside))
	svc.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = nil
	require.False(t, escapes(outside))
}

func TestAffinityColdStartPreference(t *testing.T) {
	resetOpenAIAdvancedSchedulerSettingCacheForTest()
	t.Cleanup(resetOpenAIAdvancedSchedulerSettingCacheForTest)
	stats := newOpenAIAccountRuntimeStats()
	cfg := &config.Config{}
	cfg.Gateway.OpenAIWS.SchedulerScoreWeights = config.GatewayOpenAIWSSchedulerScoreWeights{Priority: 0.4, Load: 0.6, Queue: 0.6, ErrorRate: 0.8, TTFT: 0.8}
	svc := &OpenAIGatewayService{cfg: cfg, openaiAccountStats: stats, rateLimitService: newOpenAIAdvancedSchedulerRateLimitService("true")}
	group := int64(1)
	key := &APIKey{ID: 10, UserID: 42, GroupID: &group, Group: &Group{ForceOpenAIFast: true}}
	req := OpenAIAccountScheduleRequest{Platform: PlatformOpenAI, GroupID: &group, RequestedModel: "gpt-test"}
	ctx := svc.WithOpenAIFastStart(context.Background(), key, req.RequestedModel, "high", "", 256<<10)
	class := ctx.Value(fastStartContextKey{}).(fastStartRequest).class
	require.Equal(t, "priority", class.tier)
	scheduler := svc.getOpenAIAccountScheduler(ctx).(*defaultOpenAIAccountScheduler)
	slow, fast := 22000, 12000
	accounts := []*Account{{ID: 1, Priority: 20, Concurrency: 1200}, {ID: 2, Priority: 10, Concurrency: 1200}}
	loads := map[int64]*AccountLoadInfo{1: {AccountID: 1}, 2: {AccountID: 2}}
	record := func(id int64, ms, cached int, disconnected bool) {
		svc.ObserveOpenAIFastStart(ctx, id, &OpenAIForwardResult{Stream: true, FirstTokenMs: &ms, ClientDisconnect: disconnected, Usage: OpenAIUsage{InputTokens: 100000, CacheReadInputTokens: cached}})
	}
	for range 3 {
		stats.report(1, true, &slow)
		stats.report(2, true, &fast)
		record(1, slow, 92000, false)
		record(2, fast, 93000, true)
	}
	build := func() openAIAccountLoadPlan { return scheduler.buildOpenAIAccountLoadPlan(ctx, req, accounts, loads) }
	checkNoPromotion := func(now time.Time) {
		t.Helper()
		order := build().candidates
		stats.preferFastStart(order, class, now)
		require.EqualValues(t, 1, order[0].account.ID)
	}
	for range 2 {
		record(2, fast, 93000, false)
	}
	checkNoPromotion(time.Now())
	record(2, fast, 93000, false)
	var baselineSlow, preferredSlow int
	for i := range 1000 {
		req.SessionHash = fmt.Sprintf("session-%d", i)
		plan := build()
		require.True(t, plan.preferFastStart)
		if plan.selectionOrder[0].account.ID == 1 {
			preferredSlow++
		}
		plan.preferFastStart = false
		if scheduler.buildOpenAISelectionOrder(req, plan)[0].account.ID == 1 {
			baselineSlow++
		}
	}
	t.Logf("priority 20/10, weights 0.4/0.6/0.6/0.8/0.8, synthetic 22s vs 12s, slow first: %d -> %d / 1000", baselineSlow, preferredSlow)
	require.Positive(t, baselineSlow)
	require.Zero(t, preferredSlow)
	cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{100}
	otherCtx := svc.WithOpenAIFastStart(ctx, key, req.RequestedModel, "high", "", 256<<10)
	require.False(t, scheduler.buildOpenAIAccountLoadPlan(otherCtx, req, accounts, loads).preferFastStart)
	cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = nil
	req.StickyAccountID = 1
	require.False(t, build().preferFastStart)
	req.StickyAccountID = 0
	req.PreviousResponseID = "resp_test"
	require.False(t, build().preferFastStart)
	req.PreviousResponseID = ""
	req.ExcludedIDs = map[int64]struct{}{3: {}}
	require.False(t, build().preferFastStart)
	req.ExcludedIDs = nil
	loads[2].WaitingCount = 1
	checkNoPromotion(time.Now())
	loads[2].WaitingCount = 0
	accounts[1].Priority = 30
	checkNoPromotion(time.Now())
	accounts[1].Priority = 10
	checkNoPromotion(time.Now().Add(11 * time.Minute))
	for _, other := range []fastStartClass{{group: 1, model: "other", effort: "high", tier: "priority", large: true}, {group: 1, model: req.RequestedModel, effort: "xhigh", tier: "priority", large: true}, {group: 1, model: req.RequestedModel, effort: "high", tier: "priority"}} {
		_, _, ok := stats.recentFastStart(2, other, time.Now())
		require.False(t, ok)
	}
	record(2, 60000, 92000, false)
	median, _, ok := stats.recentFastStart(2, class, time.Now())
	require.True(t, ok)
	require.Equal(t, float64(fast), median)
	for range 40 {
		record(2, fast, 60000, false)
	}
	checkNoPromotion(time.Now())
	require.Len(t, stats.loadOrCreate(2).fastStart.samples, 32)
	cfg.Gateway.OpenAIScheduler.FastStartGroupIDs = []int64{2}
	require.False(t, svc.fastStartEnabled(&group))
	group = 2
	require.True(t, svc.fastStartEnabled(&group))
}

func TestAffinitySourceIsolationAndTrace(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	key := &APIKey{ID: 10, UserID: 11}
	body := []byte(`{"model":"gpt-6.3-astra","prompt_cache_key":"private-key"}`)
	hash, source := svc.GenerateSessionHashWithSource(c, body)
	require.Equal(t, "prompt_cache_key", source)
	require.Equal(t, DeriveSessionHashFromSeed("private-key"), hash)
	c.Request.Header.Set("session_id", "secret-header")
	header, source := svc.GenerateSessionHashWithSource(c, body)
	require.Equal(t, "header", source)
	require.NotEqual(t, hash, header)
	now := time.Now()
	trace := NewSchedulingTrace(key, header, source, now)
	require.Len(t, trace.ID, 24)
	require.Equal(t, trace.ID, NewSchedulingTrace(key, header, source, now.Add(time.Hour)).ID)
	key.ID++
	require.NotEqual(t, trace.ID, NewSchedulingTrace(key, header, source, now).ID)
	require.Empty(t, NewSchedulingTrace(key, header, "connection_fallback", now).ID)
	trace.Selected(OpenAIAccountScheduleDecision{BoundAccountID: 1, StickySessionHit: true, LatencyMs: 2}, 1)
	trace.Selected(OpenAIAccountScheduleDecision{Layer: openAIAccountScheduleLayerLoadBalance, LatencyMs: 4}, 2)
	require.EqualValues(t, 1, trace.BoundAccountID)
	require.False(t, *trace.Hit)
	require.Equal(t, "retry", trace.Reason)
	require.EqualValues(t, 6, trace.SelectionMs)
	require.Equal(t, []int64{1, 2}, trace.AttemptAccounts)
	payload, err := json.Marshal(trace)
	require.NoError(t, err)
	for _, v := range []string{"private-key", "secret-header", header} {
		require.NotContains(t, string(payload), v)
	}
	require.Nil(t, trace.ForWebSocketTurn(2, now, key, header, 2).Hit)
	account := affinityRelayAccount(21)
	svc.SetOpenAIOutboundAffinity(c, key, header, "header", body)
	missing := []byte(`{"model":"gpt-6.3-astra"}`)
	result, id := svc.trustedCacheIdentity(c, account, missing)
	require.Equal(t, missing, result)
	require.Empty(t, id)
	svc.cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity = true
	svc.SetOpenAIOutboundAffinity(c, key, header, "header", body)
	result, id = svc.trustedCacheIdentity(c, account, missing)
	require.NotEmpty(t, id)
	require.Equal(t, id, gjson.GetBytes(result, "prompt_cache_key").String())
	require.NotEqual(t, trace.ID, id)
	unchanged, _ := svc.trustedCacheIdentity(c, account, body)
	require.Equal(t, body, unchanged)
	applyTrustedCacheHeaders(c.Request, id)
	require.Equal(t, id, c.GetHeader("session_id"))
	require.Equal(t, id, c.GetHeader("conversation_id"))
}

func TestAffinityResponsesThreadCacheOnWire(t *testing.T) {
	cfg := &config.Config{}
	cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity = true
	cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{31, 32}
	svc := &OpenAIGatewayService{cfg: cfg}
	type observation struct{ hash, source, header, cache string }
	send := func(keyID, accountID int64, path, thread, body string, pass bool) observation {
		t.Helper()
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
		if thread != "" {
			c.Request.Header.Set("thread-id", thread)
		}
		key := &APIKey{ID: keyID, UserID: 42}
		c.Set("api_key", key)
		account := affinityRelayAccount(accountID)
		if accountID == 23 {
			account.Extra = nil
		}
		raw := []byte(body)
		hash, source := svc.GenerateSessionHashWithSource(c, raw)
		svc.SetOpenAIOutboundAffinity(c, key, hash, source, raw)
		var req *http.Request
		var err error
		if pass {
			req, err = svc.buildUpstreamRequestOpenAIPassthrough(c.Request.Context(), c, account, raw, "test")
		} else {
			req, err = svc.buildUpstreamRequest(c.Request.Context(), c, account, raw, "test", true, gjson.Get(body, "prompt_cache_key").String(), false)
		}
		require.NoError(t, err)
		defer req.Body.Close()
		wire, err := io.ReadAll(req.Body)
		require.NoError(t, err)
		id := req.Header.Get("session-id")
		require.Equal(t, id, req.Header.Get("session_id"))
		require.Equal(t, id, req.Header.Get("conversation_id"))
		require.Equal(t, int64(len(wire)), req.ContentLength)
		for _, field := range []string{"model", "instructions", "input", "tools", "service_tier", "reasoning", "stream"} {
			require.Equal(t, gjson.Get(body, field).Raw, gjson.GetBytes(wire, field).Raw, field)
		}
		return observation{hash, source, id, gjson.GetBytes(wire, "prompt_cache_key").String()}
	}
	const path = "/v1/responses"
	const first = `{"model":"gpt-6.3-astra","service_tier":"priority","stream":true,"reasoning":{"effort":"high"},"client_metadata":{"x-codex-turn-metadata":"{\"thread_id\":\"alpha\",\"turn_id\":\"1\"}"},"tools":[{"type":"web_search"}],"input":[{"role":"user","content":"start"}]}`
	const next = `{"model":"gpt-6.3-astra","instructions":"updated context","client_metadata":{"thread_id":"alpha"},"input":[{"role":"user","content":"summary"}]}`
	a := send(31, 21, path, "", first, false)
	require.Equal(t, "thread", a.source)
	require.NotEmpty(t, a.header)
	require.Equal(t, a.header, a.cache)
	require.NotContains(t, a.cache, "alpha")
	require.Equal(t, a, send(31, 22, path, "", next, true))
	require.Equal(t, a, send(31, 21, path, "alpha", `{"model":"gpt-6.3-astra","input":"later"}`, false))
	require.NotEqual(t, a.cache, send(31, 21, path, "beta", next, false).cache)
	require.NotEqual(t, a.cache, send(32, 21, path, "alpha", next, false).cache)
	client := send(31, 21, path, "alpha", `{"model":"gpt-6.3-astra","input":"later","prompt_cache_key":"client-choice"}`, false)
	require.Equal(t, "prompt_cache_key", client.source)
	require.Equal(t, "client-choice", client.cache)
	for _, excluded := range []observation{send(33, 21, path, "alpha", first, false), send(31, 23, path, "alpha", next, true), send(31, 21, path+"/compact", "alpha", next, false), send(31, 21, path, "", `{"model":"gpt-6.3-astra","instructions":"shared"}`, true)} {
		require.Empty(t, excluded.header)
		require.Empty(t, excluded.cache)
	}
	content := send(31, 21, path, "", `{"model":"gpt-6.3-astra","input":[{"role":"user","content":"first"}]}`, false)
	require.Equal(t, "content", content.source)
	require.NotEmpty(t, content.cache)
	require.Equal(t, content, send(31, 22, path, "", `{"model":"gpt-6.3-astra","input":[{"role":"user","content":"first"},{"role":"assistant","content":"reply"},{"role":"user","content":"next"}]}`, true))
	require.NotEqual(t, content.cache, send(31, 21, path, "", `{"model":"gpt-6.3-astra","input":[{"role":"user","content":"unrelated"}]}`, false).cache)
}

type affinityTestCache struct{ schedulerTestGatewayCache }

func (c *affinityTestCache) CompareAndBindSessionAccountID(ctx context.Context, g int64, k string, a int64, replace []int64, ttl time.Duration) (bool, error) {
	if old := c.sessionBindings[k]; old != 0 && old != a && !slices.Contains(replace, old) {
		return false, nil
	}
	return true, c.SetSessionAccountID(ctx, g, k, a, ttl)
}
func TestAffinityCommitOnlyAfterSuccess(t *testing.T) {
	cache := &affinityTestCache{}
	svc := &OpenAIGatewayService{cache: cache, rateLimitService: newOpenAIAdvancedSchedulerRateLimitService("true")}
	ctx := svc.WithDeferredOpenAIBinding(context.Background(), "a")
	require.True(t, deferOpenAIBinding(ctx))
	require.NoError(t, svc.bindOpenAIStickySessionDuringSelection(ctx, nil, "a", 1))
	require.NoError(t, svc.BindStickySessionAfterProfitAdmission(ctx, nil, "a", 1))
	require.Empty(t, cache.sessionBindings)
	d := OpenAIAccountScheduleDecision{}
	require.NoError(t, svc.CommitOpenAIBinding(ctx, nil, "a", 1, d, nil))
	d.BoundAccountID = 1
	d.PreserveBinding = true
	require.NoError(t, svc.CommitOpenAIBinding(ctx, nil, "a", 2, d, nil))
	require.EqualValues(t, 1, cache.sessionBindings["openai:a"])
	d.PreserveBinding = false
	failed := map[int64]struct{}{1: {}}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	require.NoError(t, svc.CommitOpenAIBinding(cancelled, nil, "a", 2, d, failed))
	require.EqualValues(t, 1, cache.sessionBindings["openai:a"])
	require.NoError(t, svc.CommitOpenAIBinding(ctx, nil, "a", 2, d, failed))
	require.EqualValues(t, 2, cache.sessionBindings["openai:a"])
	require.NoError(t, svc.CommitOpenAIBinding(ctx, nil, "a", 3, d, failed))
	require.EqualValues(t, 2, cache.sessionBindings["openai:a"])
}

func TestAffinitySyntheticCacheRejectionIsBounded(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	svc.cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity = true
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	account := affinityRelayAccount(21)
	key := &APIKey{ID: 31}
	raw := []byte(`{"model":"gpt-6.3-astra","input":"test"}`)
	rejection := []byte(`{"error":{"code":"unknown_parameter","param":"prompt_cache_key"}}`)
	svc.SetOpenAIOutboundAffinity(c, key, "abc", "header", raw)
	svc.trustedCacheIdentity(c, account, []byte(`{"prompt_cache_key":"client"}`))
	require.False(t, retryRejectedSyntheticCacheKey(c, 400, rejection))
	wire, id := svc.trustedCacheIdentity(c, account, raw)
	require.NotEmpty(t, id)
	require.NotEqual(t, raw, wire)
	require.False(t, retryRejectedSyntheticCacheKey(c, 429, rejection))
	require.False(t, retryRejectedSyntheticCacheKey(c, 400, []byte(`{"error":{"code":"unknown_parameter","param":"model"}}`)))
	require.True(t, retryRejectedSyntheticCacheKey(c, 400, rejection))
	require.False(t, retryRejectedSyntheticCacheKey(c, 400, rejection))
	wire, id = svc.trustedCacheIdentity(c, account, raw)
	require.Empty(t, id)
	require.Equal(t, raw, wire)
}

func TestAffinityWarmerRouteOnlyForLargeColdStart(t *testing.T) {
	class := fastStartClass{model: "test", large: true}
	now := time.Now()
	for _, tc := range []struct {
		large           bool
		cached, otherMS int
		want            int64
	}{
		{true, 92000, 9900, 2}, {true, 92000, 10001, 1}, {true, 84000, 9900, 1}, {false, 92000, 9900, 1},
	} {
		stats := newOpenAIAccountRuntimeStats()
		class.large = tc.large
		for range 4 {
			stats.loadOrCreate(1).fastStart.add(fastStartSample{class: class, at: now.Unix(), ms: 10000, input: 100000, read: 80000})
			stats.loadOrCreate(2).fastStart.add(fastStartSample{class: class, at: now.Unix(), ms: tc.otherMS, input: 100000, read: tc.cached})
		}
		order := []openAIAccountCandidateScore{{account: &Account{ID: 1}, loadInfo: &AccountLoadInfo{}, loadKnown: true}, {account: &Account{ID: 2}, loadInfo: &AccountLoadInfo{}, loadKnown: true}}
		stats.preferFastStart(order, class, now)
		require.Equal(t, tc.want, order[0].account.ID)
	}
}

func TestAffinityPrefixProbePrivacyAndLateTurn(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	identity := strings.Repeat("7", 32)
	const base = `{"model":"test","tools":[{"name":"tool"}],"prompt_cache_key":"secret","input":[{"text":"private"}]}`
	more := strings.Replace(base, `"private"}`, `"private"},{"text":"next"}`, 1)
	probe := func(body string, account int64) *gin.Context {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		svc.checkOpenAIPrefix(c, account, identity, []byte(body))
		return c
	}
	commit := func(c *gin.Context, account int64) string {
		tr := &SchedulingTrace{}
		svc.CommitOpenAIPrefix(c, tr, account)
		buf, err := json.Marshal(tr)
		require.NoError(t, err)
		for _, private := range []string{"private", "secret", identity, "tool"} {
			require.NotContains(t, string(buf), private)
		}
		return tr.PrefixCheck
	}
	disabled := probe(base, 21)
	require.Nil(t, disabled.Value(openAIPrefixProbeKey))
	svc.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{31}
	late := probe(strings.Replace(base, "private", "old", 1), 21)
	require.Empty(t, commit(probe(base, 21), 21))
	require.Empty(t, commit(late, 21))
	require.Equal(t, "preserved", commit(probe(more, 21), 21))
	require.Equal(t, "shorter", commit(probe(base, 21), 21))
	require.Equal(t, "settings_changed", commit(probe(strings.Replace(more, "tool", "new-tool", 1), 21), 21))
	require.Equal(t, "settings_changed", commit(probe(base, 21), 21))
	require.Equal(t, "input_changed", commit(probe(strings.Replace(base, "private", "changed", 1), 21), 21))
	require.Empty(t, commit(probe(base, 22), 22))
	stale := probe(base, 22)
	svc.checkOpenAIPrefix(stale, 22, "", []byte(base))
	require.Empty(t, commit(stale, 22))
	require.Empty(t, commit(probe(strings.Repeat("-", (2<<20)+1), 22), 22))
	require.Empty(t, commit(probe(base, 22), 21))
}

func TestAffinityObserveAllDoesNotChangeForwarding(t *testing.T) {
	for _, pass := range []bool{false, true} {
		for _, accountID := range []int64{21, 22} {
			cfg := &config.Config{}
			cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity = true
			cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{31}
			svc := &OpenAIGatewayService{cfg: cfg}
			key := &APIKey{ID: 32, UserID: 42}
			account := affinityRelayAccount(accountID)
			send := func(body string) (http.Header, string, string) {
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest("POST", "/v1/responses", strings.NewReader(body))
				c.Request.Header.Set("session_id", "private-test-session")
				c.Set("api_key", key)
				raw := []byte(body)
				hash, source := svc.GenerateSessionHashWithSource(c, raw)
				svc.SetOpenAIOutboundAffinity(c, key, hash, source, raw)
				require.Empty(t, c.GetString(openAIOutboundAffinityKey))
				var req *http.Request
				var err error
				if pass {
					req, err = svc.buildUpstreamRequestOpenAIPassthrough(c.Request.Context(), c, account, raw, "test")
				} else {
					req, err = svc.buildUpstreamRequest(c.Request.Context(), c, account, raw, "test", true, "", false)
				}
				require.NoError(t, err)
				defer req.Body.Close()
				wire, err := io.ReadAll(req.Body)
				require.NoError(t, err)
				tr := NewSchedulingTrace(key, hash, source, time.Now())
				svc.CommitOpenAIPrefix(c, tr, accountID)
				data, err := json.Marshal(tr)
				require.NoError(t, err)
				require.NotContains(t, string(data), "private-test")
				return req.Header, string(wire), tr.PrefixCheck
			}
			const body = `{"model":"gpt-test","input":[{"role":"user","content":"private-test"}]}`
			const more = `{"model":"gpt-test","input":[{"role":"user","content":"private-test"},{"role":"user","content":"next"}]}`
			h, b, check := send(body)
			require.Empty(t, check)
			cfg.Gateway.OpenAIScheduler.ObserveAllKeys = true
			require.False(t, svc.AffinityEnabled(key))
			h2, b2, check := send(body)
			require.Empty(t, check)
			require.Equal(t, h, h2)
			require.Equal(t, b, b2)
			require.JSONEq(t, body, b2)
			_, _, check = send(more)
			require.Equal(t, "preserved", check)
			key.ID++
			_, _, check = send(more)
			require.Empty(t, check)
			cfg.Gateway.OpenAIScheduler.ObserveAllKeys = false
			_, _, check = send(more)
			require.Empty(t, check)
		}
	}
}

func TestAffinityObserveAllCacheCounts(t *testing.T) {
	for _, observe := range []bool{false, true} {
		for _, row := range [][2]int{{118156, 114034}, {122723, 6272}, {127986, 122723}, {30769, 0}, {30769, 30592}, {30769, 30766}, {34234, 3072}} {
			repo := &openAIRecordUsageLogRepoStub{inserted: true}
			svc := newOpenAIRecordUsageServiceForTest(repo, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{}, nil)
			svc.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs = []int64{31}
			svc.cfg.Gateway.OpenAIScheduler.ObserveAllKeys = observe
			var usage OpenAIUsage
			svc.parseSSEUsage(`{"type":"response.in_progress","response":{"usage":{"input_tokens":123000,"input_tokens_details":{"cached_tokens":100000}}}}`, &usage)
			svc.parseSSEUsage(fmt.Sprintf(`{"type":"response.completed","response":{"usage":{"input_tokens":%d,"input_tokens_details":{"cached_tokens":%d},"output_tokens":8}}}`, row[0], row[1]), &usage)
			require.Equal(t, row[1], usage.CacheReadInputTokens)
			err := svc.RecordUsage(context.Background(), &OpenAIRecordUsageInput{SchedulingTrace: &SchedulingTrace{ID: "00112233445566778899aabb", Source: "header", PrefixCheck: "preserved"}, Result: &OpenAIForwardResult{RequestID: "resp_diag", Usage: usage, Model: "gpt-5.4", Duration: time.Second}, APIKey: &APIKey{ID: 32}, User: &User{ID: 42}, Account: &Account{ID: 22, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}})
			require.NoError(t, err)
			require.NotNil(t, repo.lastLog)
			require.Equal(t, row[1], repo.lastLog.CacheReadTokens)
			require.Equal(t, row[0]-row[1], repo.lastLog.InputTokens)
			require.Equal(t, observe, repo.lastLog.SchedulingTrace != nil)
		}
	}
}

func affinityRelayAccount(id int64) *Account {
	return &Account{ID: id, Type: AccountTypeAPIKey, Platform: PlatformOpenAI, Extra: map[string]any{
		"openai_responses_supported": true,
		UpstreamBillingProbeExtraKey: map[string]any{"status": "ok", "data": map[string]any{"object": "sub2api.key_billing", "schema_version": float64(1), "billing_scope": "token"}},
	}}
}

func TestAffinityProtocolGates(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	svc.cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity = true
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/responses", nil)
	svc.SetOpenAIOutboundAffinity(c, &APIKey{ID: 9}, "abc", "header", nil)
	for _, tc := range []struct {
		name         string
		header, body bool
		modify       func(*Account)
	}{
		{"unknown", false, false, func(a *Account) { a.Extra = nil }},
		{"unsupported", false, false, func(a *Account) { a.Extra["openai_responses_mode"] = "force_chat_completions" }},
		{"other platform", false, false, func(a *Account) { a.Platform = PlatformGrok }},
		{"oauth", false, false, func(a *Account) { a.Type = AccountTypeOAuth }},
		{"no probe", true, false, func(a *Account) { delete(a.Extra, UpstreamBillingProbeExtraKey) }},
		{"failed", true, false, func(a *Account) { a.Extra[UpstreamBillingProbeExtraKey].(map[string]any)["status"] = "failed" }},
		{"wrong version", true, false, func(a *Account) {
			a.Extra[UpstreamBillingProbeExtraKey].(map[string]any)["data"].(map[string]any)["schema_version"] = 2
		}},
		{"verified", true, true, func(a *Account) { a.ID = 123456 }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := affinityRelayAccount(22)
			tc.modify(a)
			for _, model := range []string{"gpt-6.3-astra", "gpt-5.4", "claude-unknown"} {
				raw := []byte(fmt.Sprintf(`{"model":%q,"input":"test"}`, model))
				wire, id := svc.trustedCacheIdentity(c, a, raw)
				require.Equal(t, tc.header, id != "")
				require.Equal(t, tc.body && model != "claude-unknown", gjson.GetBytes(wire, "prompt_cache_key").Exists())
				if !c.GetBool(openAISyntheticCacheKey) {
					require.Equal(t, raw, wire)
				}
			}
		})
	}
}

// Validate both the compared prefix and the digest consumed by the next request.
func TestAffinityPrefixChainedDigest(t *testing.T) {
	s := &OpenAIGatewayService{cfg: &config.Config{}}
	s.cfg.Gateway.OpenAIScheduler.ObserveAllKeys = true
	id := strings.Repeat("5", 32)
	turn := func(model, input, want string) {
		t.Helper()
		c := &gin.Context{}
		body := []byte(`{"model":"` + model + `","input":[ ` + input + ` ]}`)
		s.checkOpenAIPrefix(c, 1, id, body)
		v, _ := c.Get(openAIPrefixProbeKey)
		p, _ := v.(*openAIPrefixProbe)
		if p == nil || p.check != want || p.input != sha256.Sum256([]byte(input)) || p.size != len(input) {
			t.Fatalf("input len %d want %q got %+v", len(input), want, p)
		}
		s.CommitOpenAIPrefix(c, &SchedulingTrace{}, 1)
	}
	turn("a", `1`, "")
	turn("a", `12`, "input_changed")
	turn("a", `12 , 123`, "preserved")
	turn("a", `1`, "shorter")
	turn("b", `1`, "settings_changed")
	for _, length := range []int{1, 51, 52, 53, 54, 55, 56, 57, 59, 60, 61, 62, 63, 64, 65, 127, 128, 129, 1023, 1024, 1025, 131072, 524288, 2048000} {
		base := `{"text":"` + strings.Repeat("a", length) + `文"}`
		turn("a", base, "settings_changed")
		turn("a", base, "preserved")
		turn("a", base+`, {"text":"next"}`, "preserved")
		turn("a", base+`, {"text":"last"}`, "input_changed")
		turn("a", base+`, {"text":"last"} , 1`, "preserved")
		turn("b", `0`, "settings_changed")
	}
}

package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

func (s *OpenAIGatewayService) fastStartEnabled(groupID *int64) bool {
	if s == nil || s.cfg == nil {
		return true
	}
	groups := s.cfg.Gateway.OpenAIScheduler.FastStartGroupIDs
	return len(groups) == 0 || slices.Contains(groups, derefGroupID(groupID))
}

func (s *OpenAIGatewayService) AffinityEnabled(key *APIKey) bool {
	if s == nil || s.cfg == nil {
		return true
	}
	ids := s.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs
	return len(ids) == 0 || (key != nil && slices.Contains(ids, key.ID))
}

// Use a bounded per-account window. A slow reasoning request or a short prompt
// on a different model must not decide the first route of a new conversation.
type fastStartClass struct {
	group               int64
	model, effort, tier string
	large               bool
}
type fastStartContextKey struct{}

type fastStartRequest struct {
	class   fastStartClass
	promote bool
}

func (s *OpenAIGatewayService) WithOpenAIFastStart(ctx context.Context, key *APIKey, model, effort, tier string, bodyBytes int) context.Context {
	if key == nil || key.EffectiveStickyMode() != StickyModeSession || !s.fastStartEnabled(key.GroupID) || model == "" || len(model) > 160 || len(effort) > 32 || len(tier) > 32 {
		return ctx
	}
	if key.Group != nil && key.Group.ForceOpenAIFast {
		tier = "priority"
	}
	if key.Group != nil && key.Group.ForceOpenAIUltrafast {
		tier = "ultrafast"
	}
	class := fastStartClass{group: derefGroupID(key.GroupID), model: strings.Clone(model), effort: strings.Clone(effort), tier: strings.Clone(tier), large: bodyBytes >= 128<<10}
	return context.WithValue(ctx, fastStartContextKey{}, fastStartRequest{class: class, promote: s.AffinityEnabled(key)})
}

type fastStartSample struct {
	class           fastStartClass
	at              int64
	ms, input, read int
}
type fastStartWindow struct {
	mu      sync.Mutex
	samples []fastStartSample
	next    int
}

func (w *fastStartWindow) add(sample fastStartSample) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if len(w.samples) < 32 {
		w.samples = append(w.samples, sample)
		return
	}
	w.samples[w.next] = sample
	w.next = (w.next + 1) % len(w.samples)
}

// Only successful, completed Responses streams contribute. Usage.InputTokens
// still includes cached input at this point, before the billing split.
func (s *OpenAIGatewayService) ObserveOpenAIFastStart(ctx context.Context, accountID int64, result *OpenAIForwardResult) {
	request, ok := ctx.Value(fastStartContextKey{}).(fastStartRequest)
	if !ok || accountID <= 0 || result == nil || !result.Stream || result.ClientDisconnect || !result.SucceededForScheduling() || result.FirstTokenMs == nil || *result.FirstTokenMs <= 0 || result.Usage.InputTokens <= 0 || result.Usage.CacheReadInputTokens < 0 || result.Usage.CacheReadInputTokens > result.Usage.InputTokens {
		return
	}
	scheduler, ok := s.getOpenAIAccountScheduler(ctx).(*defaultOpenAIAccountScheduler)
	if !ok || scheduler.stats == nil {
		return
	}
	scheduler.stats.loadOrCreate(accountID).fastStart.add(fastStartSample{class: request.class, at: time.Now().Unix(), ms: *result.FirstTokenMs, input: result.Usage.InputTokens, read: result.Usage.CacheReadInputTokens})
}

func (s *openAIAccountRuntimeStats) recentFastStart(id int64, class fastStartClass, now time.Time) (median, cache float64, ok bool) {
	v, found := s.accounts.Load(id)
	if !found {
		return 0, 0, false
	}
	w := &v.(*openAIAccountRuntimeStat).fastStart
	var times [9]int
	var input, read float64
	n := 0
	w.mu.Lock()
	for i := len(w.samples) - 1; i >= 0 && n < len(times); i-- {
		sample := w.samples[(w.next+i)%len(w.samples)]
		if sample.class != class || sample.at < now.Unix()-600 || sample.at > now.Unix() {
			continue
		}
		times[n] = sample.ms
		n++
		input += float64(sample.input)
		read += float64(sample.read)
	}
	w.mu.Unlock()
	if n < 3 || input <= 0 {
		return 0, 0, false
	}
	slices.Sort(times[:n])
	return (float64(times[(n-1)/2]) + float64(times[n/2])) / 2, read / input, true
}

// Only promote a higher or equal priority candidate already in the weighted
// top two. Keep the original order on stale data or worse cache/load/health.
func (s *openAIAccountRuntimeStats) preferFastStart(order []openAIAccountCandidateScore, class fastStartClass, now time.Time) {
	if s == nil || len(order) < 2 {
		return
	}
	a, b := order[0], order[1]
	if !a.loadKnown || !b.loadKnown || b.priority > a.priority || b.score < a.score || b.errorRate > a.errorRate || b.loadInfo.LoadRate > a.loadInfo.LoadRate || b.loadInfo.WaitingCount > a.loadInfo.WaitingCount {
		return
	}
	aMs, aCache, ok := s.recentFastStart(a.account.ID, class, now)
	if !ok {
		return
	}
	bMs, bCache, ok := s.recentFastStart(b.account.ID, class, now)
	// A new large conversation can also benefit from a materially warmer
	// route, but only if its median TTFT is at least as good.
	faster := aMs-bMs >= 1000 && bMs <= 0.75*aMs && bCache+0.03 >= aCache
	warmer := class.large && bCache >= aCache+0.05 && bMs <= aMs
	if !ok || (!faster && !warmer) {
		return
	}
	order[0], order[1] = b, a
}

// SchedulingTrace contains only bounded routing metadata. The scheduler hash,
// client headers, prompt, cache key and authorization data never leave the gateway.
type SchedulingTrace struct {
	CacheIdentity   string    `json:"cache_identity,omitempty"`
	PrefixCheck     string    `json:"prefix_check,omitempty"`
	ID              string    `json:"id,omitempty"`
	Source          string    `json:"source"`
	Layer           string    `json:"layer,omitempty"`
	Reason          string    `json:"reason,omitempty"`
	BoundAccountID  int64     `json:"bound_account_id,omitempty"`
	Hit             *bool     `json:"hit,omitempty"`
	AttemptAccounts []int64   `json:"attempt_accounts,omitempty"`
	SentTier        string    `json:"sent_tier,omitempty"`
	ObservedTier    string    `json:"observed_tier,omitempty"`
	QueueMs         *int64    `json:"queue_ms,omitempty"`
	SelectionMs     int64     `json:"selection_ms"`
	HeadersMs       *int64    `json:"headers_ms,omitempty"`
	StartedAt       time.Time `json:"started_at"`
}

func NewSchedulingTrace(key *APIKey, hash, source string, start time.Time) *SchedulingTrace {
	trace := &SchedulingTrace{Source: source, StartedAt: start.UTC()}
	if key == nil || hash == "" {
		trace.Source = "none"
		return trace
	}
	// The WS fallback seed is shared by unrelated conversations on a key.
	if source == "connection_fallback" {
		return trace
	}
	digest := sha256.Sum256([]byte(fmt.Sprintf("route:v1:%d:%d:%d:%s", key.UserID, key.ID, derefGroupID(key.GroupID), hash)))
	trace.ID = hex.EncodeToString(digest[:12])
	return trace
}

func (t *SchedulingTrace) ForWebSocketTurn(turn int, started time.Time, key *APIKey, hash string, accountID int64) *SchedulingTrace {
	if turn == 1 {
		copy := *t
		copy.AttemptAccounts = slices.Clone(t.AttemptAccounts)
		return &copy
	}
	if started.IsZero() {
		started = time.Now()
	}
	trace := NewSchedulingTrace(key, hash, t.Source, started)
	// An already-open socket has no new scheduling decision.
	trace.Layer = "websocket_reuse"
	trace.AttemptAccounts = []int64{accountID}
	return trace
}

func (t *SchedulingTrace) Selected(d OpenAIAccountScheduleDecision, accountID int64) {
	t.SelectionMs += d.LatencyMs
	t.Layer = d.Layer
	if len(t.AttemptAccounts) == 0 {
		t.BoundAccountID = d.BoundAccountID
		t.Reason = d.StickyReason
	}
	if len(t.AttemptAccounts) < 16 {
		t.AttemptAccounts = append(t.AttemptAccounts, accountID)
	}
	if len(t.AttemptAccounts) > 1 && t.AttemptAccounts[0] != accountID {
		t.Reason = "retry"
	}
	if t.ID != "" && (d.StickySessionHit || t.BoundAccountID > 0 || d.Layer == openAIAccountScheduleLayerLoadBalance) {
		hit := d.StickySessionHit
		if t.BoundAccountID > 0 {
			hit = accountID == t.BoundAccountID
		}
		t.Hit = &hit
		if !hit && t.Reason == "" && t.BoundAccountID > 0 {
			t.Reason = "selection"
		}
	}
}

// Only opt in on paths that call CommitOpenAIBinding on terminal success.
// Without atomic compare-and-bind the historical scheduler contract is retained.
type deferredOpenAIBindingKey struct{}

func (s *OpenAIGatewayService) WithDeferredOpenAIBinding(ctx context.Context, hash string) context.Context {
	if s == nil || hash == "" {
		return ctx
	}
	settings := s.openAIAdvancedSchedulerRuntimeSettings(ctx)
	if !settings.enabled || settings.stickyWeightedEnabled {
		return ctx
	}
	if _, ok := s.cache.(GatewayStickySessionCompareCache); !ok {
		return ctx
	}
	return context.WithValue(ctx, deferredOpenAIBindingKey{}, true)
}

func deferOpenAIBinding(ctx context.Context) bool {
	return ctx != nil && ctx.Value(deferredOpenAIBindingKey{}) == true
}

func (s *OpenAIGatewayService) CommitOpenAIBinding(ctx context.Context, groupID *int64, hash string, accountID int64, d OpenAIAccountScheduleDecision, failed map[int64]struct{}) error {
	if !deferOpenAIBinding(ctx) || ctx.Err() != nil || d.PreserveBinding || hash == "" || accountID <= 0 || preserveOpenAIGuardianParentBinding(ctx, hash) || d.Layer == openAIAccountScheduleLayerGuardianParent {
		return nil
	}
	cache, ok := s.cache.(GatewayStickySessionCompareCache)
	if !ok {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	var replace []int64
	if prev := d.BoundAccountID; prev > 0 && prev != accountID && !gatewayProfitControlGateActive(ctx) {
		if _, replayed := failed[prev]; replayed || d.StickyReason == "unavailable" || d.StickyPreviousHit {
			replace = []int64{prev}
		}
	}
	ttl := s.openAIWSSessionStickyTTL()
	written, err := cache.CompareAndBindSessionAccountID(ctx, derefGroupID(groupID), s.openAISessionCacheKey(hash), accountID, replace, ttl)
	if err != nil || !written || !s.openAISessionHashDualWriteOldEnabled() {
		return err
	}
	if key := s.openAILegacySessionCacheKey(ctx, hash); key != "" {
		written, err = cache.CompareAndBindSessionAccountID(ctx, derefGroupID(groupID), key, accountID, replace, s.openAIStickyLegacyTTL(ttl))
		if written {
			openAIStickyLegacyDualWriteTotal.Add(1)
		}
	}
	return err
}

func traceTier(raw string) string {
	switch v := normalizeBillingServiceTier(raw); v {
	case "", "priority", "fast", "default", "flex", "auto", "standard", "ultrafast", "scale":
		return v
	default:
		return "other"
	}
}

func (s *OpenAIGatewayService) observeAllKeys() bool {
	return s != nil && s.cfg != nil && s.cfg.Gateway.OpenAIScheduler.ObserveAllKeys
}

// This identity is for in-process comparison only. Never use it to build a request.
const openAIObservationKey = "openai_observation_identity"
const openAIOutboundAffinityKey = "openai_trusted_cache_identity"
const openAISyntheticCacheKey = "openai_synthetic_cache_key"

// Only retry an explicit rejection of the key we added. The caller retains
// the original bytes and the same account. Never strip a client's own key.
func retryRejectedSyntheticCacheKey(c *gin.Context, status int, rejection []byte) bool {
	if c == nil || status != http.StatusBadRequest || !c.GetBool(openAISyntheticCacheKey) || c.GetString(openAIOutboundAffinityKey) == "" || c.Request.Context().Err() != nil {
		return false
	}
	param := strings.ToLower(strings.TrimSpace(gjson.GetBytes(rejection, "error.param").String()))
	message := strings.ToLower(extractUpstreamErrorMessage(rejection))
	if param != "prompt_cache_key" && (param != "" || !strings.Contains(message, "prompt_cache_key")) {
		return false
	}
	if !isExplicitOpenAIResponsesFieldRejection(strings.ToLower(extractUpstreamErrorCode(rejection)), message) && !strings.Contains(message, "not supported") {
		return false
	}
	c.Set(openAIOutboundAffinityKey, "")
	c.Set(openAISyntheticCacheKey, false)
	return true
}

func (s *OpenAIGatewayService) SetOpenAIOutboundAffinity(c *gin.Context, key *APIKey, hash, source string, body []byte) {
	if c == nil || s == nil || s.cfg == nil || key == nil || key.ID <= 0 || hash == "" || key.EffectiveStickyMode() != StickyModeSession {
		return
	}
	opts := s.cfg.Gateway.OpenAIScheduler
	forward := opts.OutboundCacheIdentity && s.AffinityEnabled(key)
	if !forward && !s.observeAllKeys() {
		return
	}
	switch source {
	case "header", "thread", "prompt_cache_key":
	case "content":
		if !hasOpenAIContentSessionUserAnchor(body) {
			return
		}
	default:
		return
	}
	digest := sha256.Sum256([]byte(fmt.Sprintf("upstream-cache:v1:%d:%d:%d:%s", key.UserID, key.ID, derefGroupID(key.GroupID), hash)))
	id := hex.EncodeToString(digest[:16])
	if s.observeAllKeys() {
		c.Set(openAIObservationKey, id)
	}
	if forward {
		c.Set(openAIOutboundAffinityKey, id)
	}
}

// The normal selection path hydrates the full account before forwarding.
// Missing or partial probe data never authorizes a new body parameter.
func supportsSub2APICacheKey(account *Account) bool {
	probe, _ := account.Extra[UpstreamBillingProbeExtraKey].(map[string]any)
	data, _ := probe["data"].(map[string]any)
	version := data["schema_version"]
	return probe["status"] == UpstreamBillingProbeStatusOK && data["object"] == "sub2api.key_billing" &&
		(version == 1 || version == float64(1)) && data["billing_scope"] == "token"
}

func (s *OpenAIGatewayService) trustedCacheIdentity(c *gin.Context, account *Account, body []byte) ([]byte, string) {
	if c != nil {
		c.Set(openAISyntheticCacheKey, false)
	}
	if s == nil || s.cfg == nil || c == nil || account == nil || !s.cfg.Gateway.OpenAIScheduler.OutboundCacheIdentity ||
		account.Type != AccountTypeAPIKey || account.Platform != PlatformOpenAI || account.UsesOpenAICodexProtocol() ||
		openai_compat.ResolveResponsesSupport(account.Extra) != openai_compat.ResponsesSupportYes || openAIResponsesRequestPathSuffix(c) != "" {
		return body, ""
	}
	id := c.GetString(openAIOutboundAffinityKey)
	if id == "" {
		return body, ""
	}
	if supportsSub2APICacheKey(account) && shouldAutoInjectPromptCacheKeyForCompat(gjson.GetBytes(body, "model").String()) && !gjson.GetBytes(body, "prompt_cache_key").Exists() {
		updated, err := sjson.SetBytes(body, "prompt_cache_key", id)
		if err != nil {
			return body, ""
		}
		body = updated
		c.Set(openAISyntheticCacheKey, true)
	}
	return body, id
}

func applyTrustedCacheHeaders(req *http.Request, id string) {
	if id == "" {
		return
	}
	for _, name := range explicitOpenAIHeaderSessionNames {
		deleteOpenAIHeaderEqualFold(req.Header, name)
	}
	// Use the hyphen spelling as well so proxies that strip underscores keep the same routing key.
	req.Header.Set("session-id", id)
	req.Header.Set("session_id", id)
	req.Header.Set("conversation_id", id)
}

// Compare the outgoing model, instructions, tools, cache key and input array
// with the most recent completed turn. Never keep request bytes or write a
// content digest to the trace. A collision in the bounded table loses a sample.
const openAIPrefixProbeKey = "openai_outbound_prefix_probe"

type openAIPrefixWindow struct {
	mu       sync.Mutex
	sequence uint64
	slots    [1024]*openAIPrefixProbe
}

type openAIPrefixProbe struct {
	sequence        uint64
	identity        string
	account         int64
	started         time.Time
	settings, input [32]byte
	size            int
	check           string
	cacheIdentity   string
}

func (s *OpenAIGatewayService) checkOpenAIPrefix(c *gin.Context, accountID int64, identity string, body []byte) {
	if s == nil || s.cfg == nil || c == nil || (!s.observeAllKeys() && len(s.cfg.Gateway.OpenAIScheduler.AffinityAPIKeyIDs) == 0) {
		return
	}
	if _, stale := c.Get(openAIPrefixProbeKey); stale {
		c.Set(openAIPrefixProbeKey, nil) // A different retry cannot inherit a probe.
	}
	forwarded := identity != ""
	if identity == "" && s.observeAllKeys() {
		identity = c.GetString(openAIObservationKey)
	}
	if len(identity) != 32 || len(body) > 2<<20 {
		return
	}
	fields, direct, ok := scanOpenAISessionRootFields(body)
	if !ok || !direct || fields.previousResponseID.String() != "" || !fields.input.IsArray() {
		return
	}
	input := strings.TrimSpace(fields.input.Raw)
	if len(input) < 3 || input[len(input)-1] != ']' {
		return
	}
	input = strings.TrimSpace(input[1 : len(input)-1])
	if len(input) == 0 {
		return
	}
	probe := &openAIPrefixProbe{identity: identity, account: accountID, started: time.Now(), size: len(input)}
	// Classify the completed attempt using the existing field scan. Do not
	// store the header, cache key, or any client-provided value in the trace.
	if forwarded {
		switch {
		case c.GetBool(openAISyntheticCacheKey):
			probe.cacheIdentity = "injected"
		case fields.promptCacheKey.Exists():
			probe.cacheIdentity = "preserved"
		default:
			probe.cacheIdentity = "headers"
		}
	}
	h := sha256.New()
	for _, field := range []gjson.Result{fields.model, fields.instructions, fields.tools, fields.functions, fields.promptCacheKey} {
		writeStringNoCopy(h, field.Raw)
		writeStringNoCopy(h, "\x00")
	}
	h.Sum(probe.settings[:0])
	h.Reset()
	hashed := 0
	w := &s.openaiPrefixWindow
	w.mu.Lock()
	w.sequence++
	probe.sequence = w.sequence
	prior := w.slots[probe.slot()]
	w.mu.Unlock()
	if prior != nil && prior.identity == identity && prior.account == accountID && probe.started.Sub(prior.started) < 10*time.Minute {
		switch {
		case prior.settings != probe.settings:
			probe.check = "settings_changed"
		case len(input) < prior.size:
			probe.check = "shorter"
		default:
			var prefix [32]byte
			writeStringNoCopy(h, input[:prior.size])
			h.Sum(prefix[:0])
			// Sum preserves the hash state. Finish the same digest with the untrimmed suffix.
			hashed = prior.size
			rest := strings.TrimSpace(input[prior.size:])
			probe.check = "input_changed"
			if prefix == prior.input && (rest == "" || rest[0] == ',') {
				probe.check = "preserved"
			}
		}
	}
	writeStringNoCopy(h, input[hashed:])
	h.Sum(probe.input[:0])
	c.Set(openAIPrefixProbeKey, probe)
}

func (p *openAIPrefixProbe) slot() int {
	h := sha256.Sum256([]byte(p.identity))
	return (int(h[0])<<8 | int(h[1])) % len(openAIPrefixWindow{}.slots)
}

// CommitOpenAIPrefix publishes only successful observations. A late response
// cannot overwrite a newer turn even when requests finish out of order.
func (s *OpenAIGatewayService) CommitOpenAIPrefix(c *gin.Context, trace *SchedulingTrace, accountID int64) {
	if s == nil || c == nil || trace == nil {
		return
	}
	v, _ := c.Get(openAIPrefixProbeKey)
	probe, _ := v.(*openAIPrefixProbe)
	if probe == nil || probe.account != accountID {
		return
	}
	trace.CacheIdentity = probe.cacheIdentity
	trace.PrefixCheck = probe.check
	w := &s.openaiPrefixWindow
	slot := probe.slot()
	w.mu.Lock()
	if p := w.slots[slot]; p == nil || probe.sequence > p.sequence {
		w.slots[slot] = probe
	}
	w.mu.Unlock()
}

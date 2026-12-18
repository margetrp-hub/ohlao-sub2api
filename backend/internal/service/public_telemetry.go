package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"golang.org/x/sync/singleflight"
)

const (
	publicTelemetryHistoryCapacity      = 40
	publicTelemetryMaxSSEClients        = 500
	publicTelemetryClientBufferSize     = 32
	publicTelemetryOverviewCacheTTL     = 20 * time.Second
	publicTelemetryOfficialStatusTTL    = 60 * time.Second
	publicTelemetryOfficialHTTPTimeout  = 4 * time.Second
	publicTelemetryWindowDuration       = 60 * time.Minute
	publicTelemetryWarmupSampleLimit    = 24
	publicTelemetryMaxTokensPerSecond   = 1200.0
	publicTelemetryVerifiedMatchPercent = 99.0
)

// PublicTelemetryTick 为面向公开示波器的严格脱敏实时请求事件。
// 严禁包含用户 ID、API Key、账号 ID/名、IP、请求内容或渠道映射链。
type PublicTelemetryTick struct {
	Seq          int64   `json:"seq"`
	Timestamp    string  `json:"ts"`
	Provider     string  `json:"provider"`
	Model        string  `json:"model"`
	TotalTokens  int     `json:"total_tokens"`
	OutputTokens int     `json:"output_tokens"`
	TTFTMs       int     `json:"ttft_ms"`
	DurationMs   int     `json:"duration_ms"`
	TokensPerSec float64 `json:"tps"`
	CacheHit     bool    `json:"cache_hit"`
	UltraFast    bool    `json:"ultrafast"`
	Verified     bool    `json:"verified"`
}

// PublicTelemetryCumulative 全站真实累计吞吐指标（来自 usage_dashboard_daily）。
type PublicTelemetryCumulative struct {
	TotalTokens   int64 `json:"total_tokens"`
	TotalRequests int64 `json:"total_requests"`
	TodayTokens   int64 `json:"today_tokens"`
	TodayRequests int64 `json:"today_requests"`
}

// PublicTelemetryProviderRadar 单厂商「甩锅雷达 + AI 天气预报」数据。
type PublicTelemetryProviderRadar struct {
	Provider            string  `json:"provider"`
	DisplayName         string  `json:"display_name"`
	OfficialStatus      string  `json:"official_status"` // operational | degraded | major_outage | unknown
	OfficialDescription string  `json:"official_description"`
	OfficialPageURL     string  `json:"official_page_url"`
	OfficialCheckedAt   string  `json:"official_checked_at"`
	LocalStatus         string  `json:"local_status"` // healthy | degraded | outage | idle
	LocalSuccessRate    float64 `json:"local_success_rate"`
	AvgTTFTMs           int     `json:"avg_ttft_ms"`
	AvgTPS              float64 `json:"avg_tps"`
	CacheHitRate        float64 `json:"cache_hit_rate"`
	SampleCount         int64   `json:"-"`
	ErrorCount          int64   `json:"-"`
	UpstreamErrorCount  int64   `json:"-"`
	BlameVerdict        string  `json:"blame_verdict"` // both_healthy | official_issue_routed | official_issue_impacted | local_degraded | idle
	WeatherCode         string  `json:"weather_code"`  // sunny | breeze | cloudy | storm | calm
	WeatherSummary      string  `json:"weather_summary"`
	WeatherAdvice       string  `json:"weather_advice"`
}

// PublicTelemetryVerification 协议硬特征被动验真报告。
type PublicTelemetryVerification struct {
	SampleCount        int64   `json:"-"`
	CheckedCount       int64   `json:"-"`
	MismatchCount      int64   `json:"-"`
	ModelMatchRate     float64 `json:"model_match_rate"`
	CacheHitRate       float64 `json:"cache_hit_rate"`
	UltraFastRate      float64 `json:"ultrafast_rate"`
	StreamCompleteRate float64 `json:"stream_complete_rate"`
	AvgTTFTMs          int     `json:"avg_ttft_ms"`
	AvgTPS             float64 `json:"avg_tps"`
	Verified           bool    `json:"verified"`
}

// PublicTelemetryGroupLastKnown 分组近 30 天内最近一次真实活跃观测摘要。
// 用于深夜等低流量时段某分组在短窗口（如 90m）暂无新请求时，诚实展示最近一次真实观测结果而非空白报错感。
type PublicTelemetryGroupLastKnown struct {
	LastActiveAt  string  `json:"last_active_at"`
	SuccessRate   float64 `json:"success_rate"`
	SampleCount   int64   `json:"-"`
	AvgTTFTMs     int     `json:"avg_ttft_ms"`
	AvgDurationMs int     `json:"avg_duration_ms"`
	AvgTPS        float64 `json:"avg_tps"`
	CacheRate     float64 `json:"cache_rate"`
	Status        string  `json:"status"` // healthy | warning | critical
}

// PublicTelemetryOverview /api/v1/public/telemetry/overview 响应体。
type PublicTelemetryOverview struct {
	// Calculated before removing the per-provider weights from public JSON.
	SuccessRate       *float64                                 `json:"success_rate,omitempty"`
	GeneratedAt       string                                   `json:"generated_at"`
	HealthState       string                                   `json:"health_state"` // healthy | degraded | outage
	ActivePoolCount   int                                      `json:"-"`
	WindowMinutes     int                                      `json:"window_minutes"`
	Cumulative        PublicTelemetryCumulative                `json:"-"`
	Providers         []PublicTelemetryProviderRadar           `json:"providers"`
	Verification      map[string]PublicTelemetryVerification   `json:"verification"`
	GroupVerification map[string]PublicTelemetryVerification   `json:"group_verification"`
	GroupLastKnown    map[string]PublicTelemetryGroupLastKnown `json:"-"`
}

// PublicTelemetryHub 负责全站公开 SSE 实时广播与环形历史缓冲。
type PublicTelemetryHub struct {
	mu            sync.RWMutex
	clients       map[chan PublicTelemetryTick]struct{}
	history       []PublicTelemetryTick
	maxClients    int
	healthStreams int
	historyCap    int
	seq           atomic.Int64
	seeded        atomic.Bool
}

var defaultPublicTelemetryHub = NewPublicTelemetryHub(publicTelemetryMaxSSEClients, publicTelemetryHistoryCapacity)

// DefaultPublicTelemetryHub 返回全局单例公开遥测 SSE 枢纽。
func DefaultPublicTelemetryHub() *PublicTelemetryHub {
	return defaultPublicTelemetryHub
}

// NewPublicTelemetryHub 创建自定义容量的遥测枢纽（便于单测）。
func NewPublicTelemetryHub(maxClients, historyCap int) *PublicTelemetryHub {
	if maxClients <= 0 {
		maxClients = publicTelemetryMaxSSEClients
	}
	if historyCap <= 0 {
		historyCap = publicTelemetryHistoryCapacity
	}
	return &PublicTelemetryHub{
		clients:    make(map[chan PublicTelemetryTick]struct{}, 32),
		history:    make([]PublicTelemetryTick, 0, historyCap),
		maxClients: maxClients,
		historyCap: historyCap,
	}
}

// PublishPublicTelemetryUsageLog 在 usage_logs 落库成功后以纯内存非阻塞方式广播脱敏事件。
func PublishPublicTelemetryUsageLog(log *UsageLog) {
	if log == nil || defaultPublicTelemetryHub == nil {
		return
	}
	tick, ok := buildPublicTelemetryTick(log)
	if !ok {
		return
	}
	defaultPublicTelemetryHub.Publish(tick)
}

func buildPublicTelemetryTick(log *UsageLog) (PublicTelemetryTick, bool) {
	if log == nil {
		return PublicTelemetryTick{}, false
	}
	model := strings.TrimSpace(log.RequestedModel)
	if model == "" {
		model = strings.TrimSpace(log.Model)
	}
	if model == "" {
		return PublicTelemetryTick{}, false
	}
	totalTokens := log.InputTokens + log.OutputTokens + log.CacheCreationTokens + log.CacheReadTokens
	if totalTokens < 0 {
		totalTokens = 0
	}
	ttftMs := 0
	if log.FirstTokenMs != nil && *log.FirstTokenMs > 0 {
		ttftMs = *log.FirstTokenMs
	}
	durationMs := 0
	if log.DurationMs != nil && *log.DurationMs > 0 {
		durationMs = *log.DurationMs
	}
	tps := calcPublicTelemetryTPS(log.OutputTokens, durationMs, ttftMs)
	tier := ""
	if log.ServiceTier != nil {
		tier = strings.ToLower(strings.TrimSpace(*log.ServiceTier))
	}
	verified := log.UpstreamModelMismatch == nil || !*log.UpstreamModelMismatch
	ts := log.CreatedAt
	if ts.IsZero() {
		ts = time.Now().UTC()
	}
	return PublicTelemetryTick{
		Timestamp:    ts.UTC().Format(time.RFC3339),
		Provider:     inferTelemetryProviderFromModel("", model),
		Model:        sanitizeTelemetryModelName(model),
		TotalTokens:  totalTokens,
		OutputTokens: telemetryMaxInt(0, log.OutputTokens),
		TTFTMs:       ttftMs,
		DurationMs:   durationMs,
		TokensPerSec: tps,
		CacheHit:     log.CacheReadTokens > 0,
		UltraFast:    tier == "priority" || tier == "fast",
		Verified:     verified,
	}, true
}

// Publish 写入环形缓冲并向所有活跃 SSE 客户端非阻塞推送。
func (h *PublicTelemetryHub) Publish(tick PublicTelemetryTick) {
	if h == nil {
		return
	}
	if tick.Seq == 0 {
		tick.Seq = h.seq.Add(1)
	}
	if tick.Timestamp == "" {
		tick.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}

	h.mu.Lock()
	if len(h.history) >= h.historyCap {
		copy(h.history, h.history[1:])
		h.history[len(h.history)-1] = tick
	} else {
		h.history = append(h.history, tick)
	}
	for ch := range h.clients {
		select {
		case ch <- tick:
		default:
			// 慢消费者直接丢弃，绝不阻塞网关请求写入。
		}
	}
	h.mu.Unlock()
}

// SeedHistory 仅在历史缓冲为空时灌入启动预热样本（时间由旧到新）。
func (h *PublicTelemetryHub) SeedHistory(ticks []PublicTelemetryTick) {
	if h == nil || len(ticks) == 0 {
		return
	}
	if !h.seeded.CompareAndSwap(false, true) {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.history) > 0 {
		return
	}
	start := 0
	if len(ticks) > h.historyCap {
		start = len(ticks) - h.historyCap
	}
	for _, t := range ticks[start:] {
		if t.Seq == 0 {
			t.Seq = h.seq.Add(1)
		}
		h.history = append(h.history, t)
	}
}

// HistoryCount 返回当前环形历史样本数。
func (h *PublicTelemetryHub) HistoryCount() int {
	if h == nil {
		return 0
	}
	h.mu.RLock()
	n := len(h.history)
	h.mu.RUnlock()
	return n
}

// ReserveHealthStream shares the SSE capacity without subscribing to usage events.
func (h *PublicTelemetryHub) ReserveHealthStream() (release func(), ok bool) {
	if h == nil {
		return nil, false
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.clients)+h.healthStreams >= h.maxClients {
		return nil, false
	}
	h.healthStreams++
	return sync.OnceFunc(func() {
		h.mu.Lock()
		h.healthStreams--
		h.mu.Unlock()
	}), true
}

// Subscribe 注册一个新的 SSE 客户端，返回当前历史快照与事件通道。
func (h *PublicTelemetryHub) Subscribe() (snapshot []PublicTelemetryTick, ch chan PublicTelemetryTick, unsubscribe func(), ok bool) {
	if h == nil {
		return nil, nil, func() {}, false
	}
	h.mu.Lock()
	if len(h.clients)+h.healthStreams >= h.maxClients {
		h.mu.Unlock()
		return nil, nil, func() {}, false
	}
	ch = make(chan PublicTelemetryTick, publicTelemetryClientBufferSize)
	h.clients[ch] = struct{}{}
	snapshot = make([]PublicTelemetryTick, len(h.history))
	copy(snapshot, h.history)
	h.mu.Unlock()

	var once sync.Once
	unsubscribe = func() {
		once.Do(func() {
			h.mu.Lock()
			delete(h.clients, ch)
			h.mu.Unlock()
		})
	}
	return snapshot, ch, unsubscribe, true
}

// publicTelemetryRows 兼容 *entsql.Rows 与 *database/sql.Rows 的最小只读行集接口。
type publicTelemetryRows interface {
	Next() bool
	Scan(dest ...any) error
	Err() error
	Close() error
}

type publicTelemetryQueryFunc func(ctx context.Context, query string, args ...any) (publicTelemetryRows, error)

type officialProviderSnapshot struct {
	Status      string
	Description string
	PageURL     string
	CheckedAt   time.Time
}

type officialStatusCache struct {
	mu      sync.RWMutex
	items   map[string]officialProviderSnapshot
	expires time.Time
	group   singleflight.Group
	client  *http.Client
	urls    map[string]string
}

func newOfficialStatusCache(client *http.Client) *officialStatusCache {
	if client == nil {
		client = &http.Client{Timeout: publicTelemetryOfficialHTTPTimeout}
	}
	return &officialStatusCache{
		items:  make(map[string]officialProviderSnapshot, 3),
		client: client,
		urls: map[string]string{
			"openai":    "https://status.openai.com/api/v2/summary.json",
			"anthropic": "https://status.anthropic.com/api/v2/summary.json",
			"gemini":    "https://status.cloud.google.com/incidents.json",
		},
	}
}

func (c *officialStatusCache) Get(ctx context.Context) map[string]officialProviderSnapshot {
	now := time.Now().UTC()
	c.mu.RLock()
	if len(c.items) > 0 && now.Before(c.expires) {
		out := make(map[string]officialProviderSnapshot, len(c.items))
		for k, v := range c.items {
			out[k] = v
		}
		c.mu.RUnlock()
		return out
	}
	hasStale := len(c.items) > 0
	var stale map[string]officialProviderSnapshot
	if hasStale {
		stale = make(map[string]officialProviderSnapshot, len(c.items))
		for k, v := range c.items {
			stale[k] = v
		}
	}
	c.mu.RUnlock()

	if hasStale {
		// 有陈旧缓存时立即返回，后台异步刷新，绝不拖慢接口。
		go func() {
			bgCtx, cancel := context.WithTimeout(context.Background(), publicTelemetryOfficialHTTPTimeout+time.Second)
			defer cancel()
			_, _, _ = c.group.Do("refresh", func() (any, error) {
				return c.refreshAll(bgCtx), nil
			})
		}()
		return stale
	}

	// 冷启动首次拉取，最多等待 2.5s，超时则优雅降级为 unknown 并在后台继续补齐。
	fetchCtx, cancel := context.WithTimeout(ctx, 2500*time.Millisecond)
	defer cancel()
	v, _, _ := c.group.Do("refresh", func() (any, error) {
		return c.refreshAll(fetchCtx), nil
	})
	if res, ok := v.(map[string]officialProviderSnapshot); ok && len(res) > 0 {
		return res
	}
	return defaultUnknownOfficialStatuses(now)
}

func defaultUnknownOfficialStatuses(now time.Time) map[string]officialProviderSnapshot {
	return map[string]officialProviderSnapshot{
		"openai": {
			Status:      "unknown",
			Description: "官方状态页暂未返回，以本站实测为准",
			PageURL:     "https://status.openai.com",
			CheckedAt:   now,
		},
		"anthropic": {
			Status:      "unknown",
			Description: "官方状态页暂未返回，以本站实测为准",
			PageURL:     "https://status.anthropic.com",
			CheckedAt:   now,
		},
		"gemini": {
			Status:      "unknown",
			Description: "官方状态页暂未返回，以本站实测为准",
			PageURL:     "https://status.cloud.google.com",
			CheckedAt:   now,
		},
	}
}

func (c *officialStatusCache) refreshAll(ctx context.Context) map[string]officialProviderSnapshot {
	now := time.Now().UTC()
	res := defaultUnknownOfficialStatuses(now)
	var wg sync.WaitGroup
	var mu sync.Mutex

	fetch := func(provider string, fn func(context.Context, string) (officialProviderSnapshot, error)) {
		defer wg.Done()
		rawURL := c.urls[provider]
		if rawURL == "" {
			return
		}
		snap, err := fn(ctx, rawURL)
		if err != nil {
			return
		}
		snap.CheckedAt = now
		mu.Lock()
		res[provider] = snap
		mu.Unlock()
	}

	wg.Add(3)
	go fetch("openai", func(ctx context.Context, u string) (officialProviderSnapshot, error) {
		return c.fetchAtlassianStatuspage(ctx, u, "https://status.openai.com")
	})
	go fetch("anthropic", func(ctx context.Context, u string) (officialProviderSnapshot, error) {
		return c.fetchAtlassianStatuspage(ctx, u, "https://status.anthropic.com")
	})
	go fetch("gemini", func(ctx context.Context, u string) (officialProviderSnapshot, error) {
		return c.fetchGoogleCloudStatus(ctx, u, "https://status.cloud.google.com")
	})
	wg.Wait()

	c.mu.Lock()
	c.items = res
	c.expires = time.Now().UTC().Add(publicTelemetryOfficialStatusTTL)
	c.mu.Unlock()

	out := make(map[string]officialProviderSnapshot, len(res))
	for k, v := range res {
		out[k] = v
	}
	return out
}

func (c *officialStatusCache) fetchAtlassianStatuspage(ctx context.Context, endpoint, pageURL string) (officialProviderSnapshot, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "OHLao-Telemetry/1.0")
	resp, err := c.client.Do(req)
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return officialProviderSnapshot{}, fmt.Errorf("status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	var payload struct {
		Status struct {
			Indicator   string `json:"indicator"`
			Description string `json:"description"`
		} `json:"status"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return officialProviderSnapshot{}, err
	}
	status := mapStatuspageIndicator(payload.Status.Indicator)
	desc := strings.TrimSpace(payload.Status.Description)
	if desc == "" {
		desc = defaultOfficialStatusDesc(status)
	}
	return officialProviderSnapshot{
		Status:      status,
		Description: desc,
		PageURL:     pageURL,
	}, nil
}

func (c *officialStatusCache) fetchGoogleCloudStatus(ctx context.Context, endpoint, pageURL string) (officialProviderSnapshot, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "OHLao-Telemetry/1.0")
	resp, err := c.client.Do(req)
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return officialProviderSnapshot{}, fmt.Errorf("status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return officialProviderSnapshot{}, err
	}
	var incidents []struct {
		End              *string `json:"end"`
		Severity         string  `json:"severity"`
		ServiceName      string  `json:"service_name"`
		ExternalDesc     string  `json:"external_desc"`
		AffectedProducts []struct {
			Title string `json:"title"`
		} `json:"affected_products"`
	}
	if err := json.Unmarshal(body, &incidents); err != nil {
		return officialProviderSnapshot{}, err
	}
	// 检查是否存在未结束的 Vertex / Gemini / Generative AI 事件
	worst := "operational"
	worstDesc := "All Vertex / Gemini Systems Operational"
	for _, inc := range incidents {
		if inc.End != nil && strings.TrimSpace(*inc.End) != "" {
			continue
		}
		matched := isGoogleGeminiIncident(inc.ServiceName, inc.ExternalDesc, inc.AffectedProducts)
		if !matched {
			continue
		}
		sev := strings.ToLower(strings.TrimSpace(inc.Severity))
		if sev == "high" || sev == "critical" {
			worst = "major_outage"
			if strings.TrimSpace(inc.ExternalDesc) != "" {
				worstDesc = truncateTelemetryText(inc.ExternalDesc, 96)
			} else {
				worstDesc = "Google Cloud AI / Vertex Active Outage"
			}
			break
		}
		if worst == "operational" {
			worst = "degraded"
			if strings.TrimSpace(inc.ExternalDesc) != "" {
				worstDesc = truncateTelemetryText(inc.ExternalDesc, 96)
			} else {
				worstDesc = "Google Cloud AI / Vertex Degraded"
			}
		}
	}
	return officialProviderSnapshot{
		Status:      worst,
		Description: worstDesc,
		PageURL:     pageURL,
	}, nil
}

func isGoogleGeminiIncident(serviceName, desc string, products []struct {
	Title string `json:"title"`
}) bool {
	var b strings.Builder
	_, _ = b.WriteString(strings.ToLower(serviceName))
	_ = b.WriteByte(' ')
	_, _ = b.WriteString(strings.ToLower(desc))
	for _, p := range products {
		_ = b.WriteByte(' ')
		_, _ = b.WriteString(strings.ToLower(p.Title))
	}
	haystack := b.String()
	for _, kw := range []string{"gemini", "vertex", "generative", "ai platform", "ai studio", "cloud ai"} {
		if strings.Contains(haystack, kw) {
			return true
		}
	}
	return false
}

func mapStatuspageIndicator(indicator string) string {
	switch strings.ToLower(strings.TrimSpace(indicator)) {
	case "none", "operational":
		return "operational"
	case "minor", "maintenance", "degraded_performance":
		return "degraded"
	case "major", "critical", "major_outage", "partial_outage":
		return "major_outage"
	default:
		return "unknown"
	}
}

func defaultOfficialStatusDesc(status string) string {
	switch status {
	case "operational":
		return "All Systems Operational"
	case "degraded":
		return "Degraded Performance Reported"
	case "major_outage":
		return "Upstream Service Disruption"
	default:
		return "官方状态页暂未返回，以本站实测为准"
	}
}

// PublicTelemetryService 聚合全站公开遥测、甩锅雷达、AI 天气预报与真身验真指标。
type PublicTelemetryService struct {
	queryFn      publicTelemetryQueryFunc
	hub          *PublicTelemetryHub
	official     *officialStatusCache
	cacheMu      sync.RWMutex
	cached       *PublicTelemetryOverview
	cacheExpires time.Time
	sf           singleflight.Group
}

// NewPublicTelemetryServiceFromEnt 基于既有 ent.Client 构造公开遥测服务。
func NewPublicTelemetryServiceFromEnt(client *dbent.Client, hub *PublicTelemetryHub) *PublicTelemetryService {
	var qf publicTelemetryQueryFunc
	if client != nil {
		qf = func(ctx context.Context, query string, args ...any) (publicTelemetryRows, error) {
			return client.QueryContext(ctx, query, args...)
		}
	}
	return newPublicTelemetryService(qf, hub, nil)
}

func newPublicTelemetryService(qf publicTelemetryQueryFunc, hub *PublicTelemetryHub, httpClient *http.Client) *PublicTelemetryService {
	if hub == nil {
		hub = DefaultPublicTelemetryHub()
	}
	return &PublicTelemetryService{
		queryFn:  qf,
		hub:      hub,
		official: newOfficialStatusCache(httpClient),
	}
}

// Hub 返回关联的 SSE 枢纽。
func (s *PublicTelemetryService) Hub() *PublicTelemetryHub {
	if s == nil {
		return DefaultPublicTelemetryHub()
	}
	return s.hub
}

// EnsureHubWarmed 如果 SSE 历史为空则异步拉取最近少量真实 usage_logs 预热。
func (s *PublicTelemetryService) EnsureHubWarmed(ctx context.Context) {
	if s == nil || s.queryFn == nil || s.hub == nil || s.hub.HistoryCount() > 0 {
		return
	}
	go func() {
		warmCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = s.warmHubHistory(warmCtx)
	}()
	_ = ctx
}

// GetOverview 返回带 20s 缓存与并发合并的公开遥测总览。
func (s *PublicTelemetryService) GetOverview(ctx context.Context) (*PublicTelemetryOverview, error) {
	if s == nil {
		return nil, errors.New("public telemetry service unavailable")
	}
	now := time.Now().UTC()
	s.cacheMu.RLock()
	if s.cached != nil && now.Before(s.cacheExpires) {
		copyVal := *s.cached
		s.cacheMu.RUnlock()
		return &copyVal, nil
	}
	s.cacheMu.RUnlock()

	v, err, _ := s.sf.Do("overview", func() (any, error) {
		ov, err := s.computeOverview(ctx)
		if err != nil {
			return nil, err
		}
		s.cacheMu.Lock()
		s.cached = ov
		s.cacheExpires = time.Now().UTC().Add(publicTelemetryOverviewCacheTTL)
		s.cacheMu.Unlock()
		return ov, nil
	})
	if err != nil {
		return nil, err
	}
	ov, ok := v.(*PublicTelemetryOverview)
	if !ok {
		return nil, fmt.Errorf("unexpected telemetry overview type %T", v)
	}
	copyVal := *ov
	return &copyVal, nil
}

type localProviderWindowStats struct {
	SuccessRequests  int64
	ErrorRequests    int64
	UpstreamErrors   int64
	TTFTMsSum        int64
	TTFTCount        int64
	DurationMsSum    int64
	OutputTokensSum  int64
	CacheReadSum     int64
	InputAndCacheSum int64
}

type verificationRawRow struct {
	SampleCount     int64
	CheckedCount    int64
	MismatchCount   int64
	CacheHitCount   int64
	UltraFastCount  int64
	NonEmptyOutCnt  int64
	TTFTMsSum       int64
	TTFTCount       int64
	OutputTokensSum int64
	DurationMsSum   int64
}

func (s *PublicTelemetryService) computeOverview(ctx context.Context) (*PublicTelemetryOverview, error) {
	now := time.Now().UTC()
	windowStart := now.Add(-publicTelemetryWindowDuration)

	officialMap := s.official.Get(ctx)
	cumulative := s.loadCumulativeStats(ctx, now)
	localByProvider := s.loadLocalProviderWindowStats(ctx, windowStart)
	verByProvider, verByGroup, activePools := s.loadVerificationStats(ctx, windowStart)
	groupLastKnown := s.loadGroupLastKnownStats(ctx, now.Add(-30*24*time.Hour))

	if s.hub != nil && s.hub.HistoryCount() == 0 {
		s.EnsureHubWarmed(ctx)
	}

	// 若 channel_monitor_v2_metrics_1m 尚未有数据（如刚迁移/单测），用 verByProvider 补足本地性能样本
	for _, p := range []string{"openai", "anthropic", "gemini"} {
		st := localByProvider[p]
		ver := verByProvider[p]
		if st.SuccessRequests == 0 && st.ErrorRequests == 0 && ver.SampleCount > 0 {
			st.SuccessRequests = ver.SampleCount
			st.TTFTMsSum = ver.TTFTMsSum
			st.TTFTCount = ver.TTFTCount
			st.OutputTokensSum = ver.OutputTokensSum
			st.DurationMsSum = ver.DurationMsSum
			localByProvider[p] = st
		}
	}

	providerSpecs := []struct {
		key         string
		displayName string
	}{
		{"openai", "OpenAI (GPT / UltraFast)"},
		{"anthropic", "Anthropic (Claude)"},
		{"gemini", "Google (Gemini)"},
	}

	radars := make([]PublicTelemetryProviderRadar, 0, len(providerSpecs))
	overallDegraded := 0
	overallOutage := 0

	for _, spec := range providerSpecs {
		off := officialMap[spec.key]
		if off.Status == "" {
			off = defaultUnknownOfficialStatuses(now)[spec.key]
		}
		loc := localByProvider[spec.key]
		ver := verByProvider[spec.key]

		totalReq := loc.SuccessRequests + loc.ErrorRequests
		successRate := 100.0
		localStatus := "idle"
		if totalReq > 0 {
			successRate = round1(float64(loc.SuccessRequests) * 100.0 / float64(totalReq))
			switch {
			case successRate >= 97.5:
				localStatus = "healthy"
			case successRate >= 90.0:
				localStatus = "degraded"
				overallDegraded++
			default:
				localStatus = "outage"
				overallOutage++
			}
		} else if ver.SampleCount > 0 {
			localStatus = "healthy"
		}

		avgTTFT := 0
		if loc.TTFTCount > 0 {
			avgTTFT = int(math.Round(float64(loc.TTFTMsSum) / float64(loc.TTFTCount)))
		} else if ver.TTFTCount > 0 {
			avgTTFT = int(math.Round(float64(ver.TTFTMsSum) / float64(ver.TTFTCount)))
		}
		avgTPS := calcAverageTPS(loc.OutputTokensSum, loc.DurationMsSum, loc.TTFTMsSum)
		if avgTPS == 0 && ver.SampleCount > 0 {
			avgTPS = calcAverageTPS(ver.OutputTokensSum, ver.DurationMsSum, ver.TTFTMsSum)
		}
		cacheHitRate := 0.0
		if ver.SampleCount > 0 {
			cacheHitRate = round1(float64(ver.CacheHitCount) * 100.0 / float64(ver.SampleCount))
		} else if loc.InputAndCacheSum > 0 {
			cacheHitRate = round1(float64(loc.CacheReadSum) * 100.0 / float64(loc.InputAndCacheSum))
		}

		verdict := computeBlameVerdict(off.Status, localStatus, totalReq)
		weatherCode, weatherSummary, weatherAdvice := computeWeatherReport(spec.key, off.Status, localStatus, successRate, avgTTFT, avgTPS, cacheHitRate, totalReq)

		radars = append(radars, PublicTelemetryProviderRadar{
			Provider:            spec.key,
			DisplayName:         spec.displayName,
			OfficialStatus:      off.Status,
			OfficialDescription: off.Description,
			OfficialPageURL:     off.PageURL,
			OfficialCheckedAt:   off.CheckedAt.UTC().Format(time.RFC3339),
			LocalStatus:         localStatus,
			LocalSuccessRate:    successRate,
			AvgTTFTMs:           avgTTFT,
			AvgTPS:              avgTPS,
			CacheHitRate:        cacheHitRate,
			SampleCount:         totalReq,
			ErrorCount:          loc.ErrorRequests,
			UpstreamErrorCount:  loc.UpstreamErrors,
			BlameVerdict:        verdict,
			WeatherCode:         weatherCode,
			WeatherSummary:      weatherSummary,
			WeatherAdvice:       weatherAdvice,
		})
	}

	healthState := "healthy"
	if overallOutage > 0 {
		healthState = "outage"
	} else if overallDegraded > 0 {
		healthState = "degraded"
	}

	verOut := make(map[string]PublicTelemetryVerification, len(verByProvider)+1)
	var overallRaw verificationRawRow
	for _, k := range []string{"openai", "anthropic", "gemini", "other"} {
		row, ok := verByProvider[k]
		if !ok && k == "other" {
			continue
		}
		if publicVerificationReady(row) {
			verOut[k] = finalizeVerification(row)
		}
		overallRaw.SampleCount += row.SampleCount
		overallRaw.CheckedCount += row.CheckedCount
		overallRaw.MismatchCount += row.MismatchCount
		overallRaw.CacheHitCount += row.CacheHitCount
		overallRaw.UltraFastCount += row.UltraFastCount
		overallRaw.NonEmptyOutCnt += row.NonEmptyOutCnt
		overallRaw.TTFTMsSum += row.TTFTMsSum
		overallRaw.TTFTCount += row.TTFTCount
		overallRaw.OutputTokensSum += row.OutputTokensSum
		overallRaw.DurationMsSum += row.DurationMsSum
	}
	if publicVerificationReady(overallRaw) {
		verOut["overall"] = finalizeVerification(overallRaw)
	}

	groupVerOut := make(map[string]PublicTelemetryVerification, len(verByGroup))
	for gid, row := range verByGroup {
		if gid <= 0 || !publicVerificationReady(row) {
			continue
		}
		groupVerOut[fmt.Sprintf("%d", gid)] = finalizeVerification(row)
	}

	var successRate *float64
	var weighted, weight float64
	for _, radar := range radars {
		weighted += radar.LocalSuccessRate * float64(radar.SampleCount)
		weight += float64(radar.SampleCount)
	}
	if weight > 0 {
		rate := round1(weighted / weight)
		successRate = &rate
	}
	return &PublicTelemetryOverview{
		SuccessRate:       successRate,
		GeneratedAt:       now.Format(time.RFC3339),
		HealthState:       healthState,
		ActivePoolCount:   activePools,
		WindowMinutes:     int(publicTelemetryWindowDuration / time.Minute),
		Cumulative:        cumulative,
		Providers:         radars,
		Verification:      verOut,
		GroupVerification: groupVerOut,
		GroupLastKnown:    groupLastKnown,
	}, nil
}

func (s *PublicTelemetryService) loadMonitorV2LastKnownPolicy(ctx context.Context) (float64, float64) {
	def := DefaultChannelMonitorV2HealthThresholds()
	warnRate := def.WarningErrorRate
	critRate := def.CriticalErrorRate
	if s.queryFn == nil {
		return warnRate, critRate
	}
	rows, err := s.queryFn(ctx, `
		SELECT COALESCE(health_thresholds::text, '{}')
		FROM channel_monitor_v2_config
		WHERE id = 1
	`)
	if err != nil || rows == nil {
		return warnRate, critRate
	}
	defer func() { _ = rows.Close() }()
	if rows.Next() {
		var raw string
		if scanErr := rows.Scan(&raw); scanErr == nil && strings.TrimSpace(raw) != "" {
			th := DefaultChannelMonitorV2HealthThresholds()
			if unmarshalErr := json.Unmarshal([]byte(raw), &th); unmarshalErr == nil {
				th = NormalizeChannelMonitorV2HealthThresholds(th)
				warnRate = th.WarningErrorRate
				critRate = th.CriticalErrorRate
			}
		}
	}
	return warnRate, critRate
}

func (s *PublicTelemetryService) loadGroupLastKnownIgnoredErrors(ctx context.Context, since time.Time) map[int64]int64 {
	out := make(map[int64]int64, 16)
	if s.queryFn == nil {
		return out
	}
	rows, err := s.queryFn(ctx, `
		WITH latest_group_bucket AS (
			SELECT group_id, MAX(bucket_start) AS last_bucket
			FROM public.channel_monitor_v2_metrics_rollup
			WHERE bucket_seconds = 3600
			  AND bucket_start >= $1
			  AND group_id > 0
			  AND success_requests > 0
			GROUP BY group_id
		)
		SELECT
			e.group_id,
			COALESCE(SUM(e.error_requests), 0)
		FROM channel_monitor_v2_error_metrics_rollup e
		JOIN latest_group_bucket lb
		  ON lb.group_id = e.group_id
		  AND e.bucket_start >= lb.last_bucket - INTERVAL '2 hours'
		  AND e.bucket_start <= lb.last_bucket
		JOIN channel_monitor_v2_config cfg
		  ON cfg.id = 1
		WHERE e.bucket_seconds = 3600
		  AND e.error_category = ANY(COALESCE(cfg.ignored_error_categories, '{}'))
		GROUP BY e.group_id
	`, since)
	if err != nil || rows == nil {
		return out
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var groupID, ignored int64
		if scanErr := rows.Scan(&groupID, &ignored); scanErr != nil {
			continue
		}
		if groupID > 0 && ignored > 0 {
			out[groupID] = ignored
		}
	}
	return out
}

func (s *PublicTelemetryService) loadGroupLastKnownStats(ctx context.Context, since time.Time) map[string]PublicTelemetryGroupLastKnown {
	out := make(map[string]PublicTelemetryGroupLastKnown, 16)
	if s.queryFn == nil {
		return out
	}
	warnErrorRate, critErrorRate := s.loadMonitorV2LastKnownPolicy(ctx)
	ignoredByGroup := s.loadGroupLastKnownIgnoredErrors(ctx, since)
	rows, err := s.queryFn(ctx, `
		WITH latest_group_bucket AS (
			SELECT group_id, MAX(bucket_start) AS last_bucket
			FROM channel_monitor_v2_metrics_rollup
			WHERE bucket_seconds = 3600
			  AND bucket_start >= $1
			  AND group_id > 0
			  AND success_requests > 0
			GROUP BY group_id
		)
		SELECT
			r.group_id,
			lb.last_bucket,
			COALESCE(SUM(r.success_requests), 0),
			COALESCE(SUM(r.error_requests), 0),
			COALESCE(SUM(r.ttft_sum_ms), 0),
			COALESCE(SUM(r.ttft_count), 0),
			COALESCE(SUM(r.duration_sum_ms), 0),
			COALESCE(SUM(r.duration_count), 0),
			COALESCE(SUM(r.output_tokens), 0),
			COALESCE(SUM(r.cache_read_tokens), 0),
			COALESCE(SUM(r.input_tokens + r.cache_read_tokens + r.cache_creation_tokens), 0)
		FROM channel_monitor_v2_metrics_rollup r
		JOIN latest_group_bucket lb
		  ON lb.group_id = r.group_id
		  AND r.bucket_start >= lb.last_bucket - INTERVAL '2 hours'
		  AND r.bucket_start <= lb.last_bucket
		WHERE r.bucket_seconds = 3600
		GROUP BY r.group_id, lb.last_bucket
	`, since)
	if err != nil || rows == nil {
		return out
	}
	defer func() { _ = rows.Close() }()

	for rows.Next() {
		var groupID int64
		var lastBucket time.Time
		var succ, errs, ttftSum, ttftCnt, durSum, durCnt, outTok, cacheRead, cacheDenom int64
		if err := rows.Scan(
			&groupID, &lastBucket,
			&succ, &errs,
			&ttftSum, &ttftCnt,
			&durSum, &durCnt,
			&outTok, &cacheRead, &cacheDenom,
		); err != nil {
			continue
		}
		total := succ + errs
		if groupID <= 0 || total <= 0 {
			continue
		}
		effectiveErrs := errs - ignoredByGroup[groupID]
		if effectiveErrs < 0 {
			effectiveErrs = 0
		}
		filteredDenom := succ + effectiveErrs
		if filteredDenom <= 0 {
			continue
		}
		filteredRatio := float64(succ) / float64(filteredDenom)
		successRate := round1(filteredRatio * 100.0)
		avgTTFT := 0
		if ttftCnt > 0 {
			avgTTFT = int(math.Round(float64(ttftSum) / float64(ttftCnt)))
		}
		avgDur := 0
		if durCnt > 0 {
			avgDur = int(math.Round(float64(durSum) / float64(durCnt)))
		}
		cacheRate := 0.0
		if cacheDenom > 0 {
			cacheRate = round1(float64(cacheRead) * 100.0 / float64(cacheDenom))
		}
		status := "healthy"
		if filteredRatio <= 1.0-critErrorRate {
			status = "critical"
		} else if filteredRatio <= 1.0-warnErrorRate {
			status = "warning"
		}
		out[fmt.Sprintf("%d", groupID)] = PublicTelemetryGroupLastKnown{
			LastActiveAt:  lastBucket.UTC().Format(time.RFC3339),
			SuccessRate:   successRate,
			SampleCount:   total,
			AvgTTFTMs:     avgTTFT,
			AvgDurationMs: avgDur,
			AvgTPS:        calcAverageTPS(outTok, durSum, ttftSum),
			CacheRate:     cacheRate,
			Status:        status,
		}
	}
	return out
}

func (s *PublicTelemetryService) loadCumulativeStats(ctx context.Context, now time.Time) PublicTelemetryCumulative {
	var out PublicTelemetryCumulative
	if s.queryFn == nil {
		return out
	}
	rows, err := s.queryFn(ctx, `
		SELECT
			COALESCE(SUM(total_requests), 0),
			COALESCE(SUM(input_tokens + output_tokens + cache_creation_tokens + cache_read_tokens), 0)
		FROM usage_dashboard_daily
	`)
	if err == nil && rows != nil {
		if rows.Next() {
			_ = rows.Scan(&out.TotalRequests, &out.TotalTokens)
		}
		_ = rows.Close()
	}

	todayUTC := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	todayRows, err := s.queryFn(ctx, `
		SELECT
			COALESCE(SUM(total_requests), 0),
			COALESCE(SUM(input_tokens + output_tokens + cache_creation_tokens + cache_read_tokens), 0)
		FROM usage_dashboard_daily
		WHERE bucket_date >= $1::date
	`, todayUTC)
	if err == nil && todayRows != nil {
		if todayRows.Next() {
			_ = todayRows.Scan(&out.TodayRequests, &out.TodayTokens)
		}
		_ = todayRows.Close()
	}

	// 若日聚合表为空（如新环境/单测），从 usage_logs 做一次轻量兜底
	if out.TotalRequests == 0 {
		fbRows, fbErr := s.queryFn(ctx, `
			SELECT
				COUNT(*),
				COALESCE(SUM(input_tokens + output_tokens + cache_creation_tokens + cache_read_tokens), 0)
			FROM usage_logs
			WHERE created_at >= $1
		`, now.Add(-24*time.Hour))
		if fbErr == nil && fbRows != nil {
			if fbRows.Next() {
				_ = fbRows.Scan(&out.TotalRequests, &out.TotalTokens)
				out.TodayRequests = out.TotalRequests
				out.TodayTokens = out.TotalTokens
			}
			_ = fbRows.Close()
		}
	}
	return out
}

func (s *PublicTelemetryService) loadLocalProviderWindowIgnoredErrors(ctx context.Context, since time.Time) map[string]int64 {
	out := make(map[string]int64, 4)
	if s.queryFn == nil {
		return out
	}
	rows, err := s.queryFn(ctx, `
		SELECT
			LOWER(COALESCE(e.platform, '')),
			COALESCE(SUM(e.error_requests), 0)
		FROM channel_monitor_v2_error_metrics_1m e
		JOIN channel_monitor_v2_config cfg
		  ON cfg.id = 1
		WHERE e.bucket_start >= $1
		  AND e.error_category = ANY(COALESCE(cfg.ignored_error_categories, '{}'))
		GROUP BY 1
	`, since)
	if err != nil || rows == nil {
		return out
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var rawPlatform string
		var ignored int64
		if scanErr := rows.Scan(&rawPlatform, &ignored); scanErr != nil {
			continue
		}
		if ignored > 0 {
			out[normalizeTelemetryProvider(rawPlatform)] += ignored
		}
	}
	return out
}

func (s *PublicTelemetryService) loadLocalProviderWindowStats(ctx context.Context, since time.Time) map[string]localProviderWindowStats {
	result := make(map[string]localProviderWindowStats, 4)
	if s.queryFn == nil {
		return result
	}
	ignoredByProvider := s.loadLocalProviderWindowIgnoredErrors(ctx, since)
	rows, err := s.queryFn(ctx, `
		SELECT
			LOWER(COALESCE(platform, '')),
			COALESCE(SUM(success_requests), 0),
			COALESCE(SUM(error_requests), 0),
			COALESCE(SUM(upstream_affected_requests), 0),
			COALESCE(SUM(ttft_sum_ms), 0),
			COALESCE(SUM(ttft_count), 0),
			COALESCE(SUM(duration_sum_ms), 0),
			COALESCE(SUM(output_tokens), 0),
			COALESCE(SUM(cache_read_tokens), 0),
			COALESCE(SUM(input_tokens + cache_read_tokens), 0)
		FROM channel_monitor_v2_metrics_1m
		WHERE bucket_start >= $1
		GROUP BY 1
	`, since)
	if err != nil || rows == nil {
		return result
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var rawPlatform string
		var st localProviderWindowStats
		if err := rows.Scan(
			&rawPlatform,
			&st.SuccessRequests,
			&st.ErrorRequests,
			&st.UpstreamErrors,
			&st.TTFTMsSum,
			&st.TTFTCount,
			&st.DurationMsSum,
			&st.OutputTokensSum,
			&st.CacheReadSum,
			&st.InputAndCacheSum,
		); err != nil {
			continue
		}
		provider := normalizeTelemetryProvider(rawPlatform)
		agg := result[provider]
		agg.SuccessRequests += st.SuccessRequests
		agg.ErrorRequests += st.ErrorRequests
		agg.UpstreamErrors += st.UpstreamErrors
		agg.TTFTMsSum += st.TTFTMsSum
		agg.TTFTCount += st.TTFTCount
		agg.DurationMsSum += st.DurationMsSum
		agg.OutputTokensSum += st.OutputTokensSum
		agg.CacheReadSum += st.CacheReadSum
		agg.InputAndCacheSum += st.InputAndCacheSum
		result[provider] = agg
	}
	for provider, agg := range result {
		if ignored := ignoredByProvider[provider]; ignored > 0 {
			agg.ErrorRequests -= ignored
			if agg.ErrorRequests < 0 {
				agg.ErrorRequests = 0
			}
			result[provider] = agg
		}
	}
	return result
}

func (s *PublicTelemetryService) loadVerificationStats(ctx context.Context, since time.Time) (map[string]verificationRawRow, map[int64]verificationRawRow, int) {
	byProvider := make(map[string]verificationRawRow, 4)
	byGroup := make(map[int64]verificationRawRow, 16)
	activePools := 0
	if s.queryFn == nil {
		return byProvider, byGroup, activePools
	}
	rows, err := s.queryFn(ctx, `
		SELECT
			LOWER(COALESCE(
				CASE WHEN g.platform = 'composite' THEN a.platform ELSE COALESCE(NULLIF(g.platform, ''), a.platform) END,
				''
			)) AS platform,
			COALESCE(ul.group_id, 0) AS group_id,
			COUNT(*) AS sample_count,
			COUNT(*) FILTER (WHERE ul.upstream_model_mismatch IS NOT NULL) AS checked_count,
			COUNT(*) FILTER (WHERE ul.upstream_model_mismatch IS TRUE) AS mismatch_count,
			COUNT(*) FILTER (WHERE ul.cache_read_tokens > 0) AS cache_hit_count,
			COUNT(*) FILTER (WHERE LOWER(COALESCE(ul.service_tier, '')) IN ('priority', 'fast')) AS ultrafast_count,
			COUNT(*) FILTER (WHERE ul.output_tokens > 0) AS non_empty_out_count,
			COALESCE(SUM(ul.first_token_ms) FILTER (WHERE ul.first_token_ms IS NOT NULL AND ul.first_token_ms > 0), 0) AS ttft_sum_ms,
			COUNT(*) FILTER (WHERE ul.first_token_ms IS NOT NULL AND ul.first_token_ms > 0) AS ttft_count,
			COALESCE(SUM(ul.output_tokens), 0) AS output_tokens_sum,
			COALESCE(SUM(ul.duration_ms) FILTER (WHERE ul.duration_ms IS NOT NULL AND ul.duration_ms > 0), 0) AS duration_sum_ms
		FROM usage_logs ul
		LEFT JOIN groups g ON g.id = ul.group_id
		LEFT JOIN accounts a ON a.id = ul.account_id
		WHERE ul.created_at >= $1
		GROUP BY 1, 2
	`, since)
	if err == nil && rows != nil {
		for rows.Next() {
			var rawPlatform string
			var groupID int64
			var row verificationRawRow
			if err := rows.Scan(
				&rawPlatform,
				&groupID,
				&row.SampleCount,
				&row.CheckedCount,
				&row.MismatchCount,
				&row.CacheHitCount,
				&row.UltraFastCount,
				&row.NonEmptyOutCnt,
				&row.TTFTMsSum,
				&row.TTFTCount,
				&row.OutputTokensSum,
				&row.DurationMsSum,
			); err != nil {
				continue
			}
			provider := normalizeTelemetryProvider(rawPlatform)
			byProvider[provider] = mergeVerificationRaw(byProvider[provider], row)
			if groupID > 0 {
				byGroup[groupID] = mergeVerificationRaw(byGroup[groupID], row)
			}
		}
		_ = rows.Close()
	}

	poolRows, poolErr := s.queryFn(ctx, `
		SELECT COUNT(DISTINCT account_id)
		FROM usage_logs
		WHERE created_at >= $1 AND account_id > 0
	`, since)
	if poolErr == nil && poolRows != nil {
		if poolRows.Next() {
			_ = poolRows.Scan(&activePools)
		}
		_ = poolRows.Close()
	}
	return byProvider, byGroup, activePools
}

func (s *PublicTelemetryService) warmHubHistory(ctx context.Context) error {
	if s.queryFn == nil || s.hub == nil {
		return nil
	}
	rows, err := s.queryFn(ctx, `
		SELECT
			LOWER(COALESCE(
				CASE WHEN g.platform = 'composite' THEN a.platform ELSE COALESCE(NULLIF(g.platform, ''), a.platform) END,
				''
			)) AS platform,
			COALESCE(NULLIF(TRIM(ul.requested_model), ''), NULLIF(TRIM(ul.model), ''), '') AS model,
			ul.input_tokens,
			ul.output_tokens,
			ul.cache_creation_tokens,
			ul.cache_read_tokens,
			COALESCE(ul.first_token_ms, 0),
			COALESCE(ul.duration_ms, 0),
			COALESCE(ul.service_tier, ''),
			COALESCE(ul.upstream_model_mismatch, FALSE),
			ul.created_at
		FROM usage_logs ul
		LEFT JOIN groups g ON g.id = ul.group_id
		LEFT JOIN accounts a ON a.id = ul.account_id
		ORDER BY ul.id DESC
		LIMIT $1
	`, publicTelemetryWarmupSampleLimit)
	if err != nil || rows == nil {
		return err
	}
	defer func() { _ = rows.Close() }()

	collected := make([]PublicTelemetryTick, 0, publicTelemetryWarmupSampleLimit)
	for rows.Next() {
		var rawPlatform, model, tier string
		var inTok, outTok, cacheCreate, cacheRead, ttftMs, durMs int
		var mismatch bool
		var createdAt time.Time
		if err := rows.Scan(
			&rawPlatform, &model,
			&inTok, &outTok, &cacheCreate, &cacheRead,
			&ttftMs, &durMs, &tier, &mismatch, &createdAt,
		); err != nil {
			continue
		}
		if strings.TrimSpace(model) == "" {
			continue
		}
		tierLower := strings.ToLower(strings.TrimSpace(tier))
		collected = append(collected, PublicTelemetryTick{
			Timestamp:    createdAt.UTC().Format(time.RFC3339),
			Provider:     inferTelemetryProviderFromModel(rawPlatform, model),
			Model:        sanitizeTelemetryModelName(model),
			TotalTokens:  telemetryMaxInt(0, inTok+outTok+cacheCreate+cacheRead),
			OutputTokens: telemetryMaxInt(0, outTok),
			TTFTMs:       telemetryMaxInt(0, ttftMs),
			DurationMs:   telemetryMaxInt(0, durMs),
			TokensPerSec: calcPublicTelemetryTPS(outTok, durMs, ttftMs),
			CacheHit:     cacheRead > 0,
			UltraFast:    tierLower == "priority" || tierLower == "fast",
			Verified:     !mismatch,
		})
	}
	// 反转为由旧到新再写入环形缓冲
	for i, j := 0, len(collected)-1; i < j; i, j = i+1, j-1 {
		collected[i], collected[j] = collected[j], collected[i]
	}
	s.hub.SeedHistory(collected)
	return nil
}

func mergeVerificationRaw(a, b verificationRawRow) verificationRawRow {
	a.SampleCount += b.SampleCount
	a.CheckedCount += b.CheckedCount
	a.MismatchCount += b.MismatchCount
	a.CacheHitCount += b.CacheHitCount
	a.UltraFastCount += b.UltraFastCount
	a.NonEmptyOutCnt += b.NonEmptyOutCnt
	a.TTFTMsSum += b.TTFTMsSum
	a.TTFTCount += b.TTFTCount
	a.OutputTokensSum += b.OutputTokensSum
	a.DurationMsSum += b.DurationMsSum
	return a
}

// Small cohorts expose individual outcomes through percentages. Unchecked
// responses do not establish that a model matches its declaration.
func publicVerificationReady(r verificationRawRow) bool {
	return r.CheckedCount >= DefaultChannelMonitorV2HealthThresholds().MinimumSample
}

func finalizeVerification(r verificationRawRow) PublicTelemetryVerification {
	out := PublicTelemetryVerification{
		SampleCount:        r.SampleCount,
		CheckedCount:       r.CheckedCount,
		MismatchCount:      r.MismatchCount,
		ModelMatchRate:     100.0,
		CacheHitRate:       0,
		UltraFastRate:      0,
		StreamCompleteRate: 100.0,
		Verified:           true,
	}
	if r.CheckedCount > 0 {
		out.ModelMatchRate = round2(float64(r.CheckedCount-r.MismatchCount) * 100.0 / float64(r.CheckedCount))
		out.Verified = out.ModelMatchRate >= publicTelemetryVerifiedMatchPercent
	}
	if r.SampleCount > 0 {
		out.CacheHitRate = round1(float64(r.CacheHitCount) * 100.0 / float64(r.SampleCount))
		out.UltraFastRate = round1(float64(r.UltraFastCount) * 100.0 / float64(r.SampleCount))
		out.StreamCompleteRate = round1(float64(r.NonEmptyOutCnt) * 100.0 / float64(r.SampleCount))
	}
	if r.TTFTCount > 0 {
		out.AvgTTFTMs = int(math.Round(float64(r.TTFTMsSum) / float64(r.TTFTCount)))
	}
	out.AvgTPS = calcAverageTPS(r.OutputTokensSum, r.DurationMsSum, r.TTFTMsSum)
	return out
}

func computeBlameVerdict(officialStatus, localStatus string, totalReq int64) string {
	officialBad := officialStatus == "degraded" || officialStatus == "major_outage"
	localGood := localStatus == "healthy" || localStatus == "idle"
	if officialBad {
		if localGood {
			return "official_issue_routed"
		}
		return "official_issue_impacted"
	}
	if totalReq == 0 && localStatus == "idle" {
		return "idle"
	}
	if localStatus == "degraded" || localStatus == "outage" {
		return "local_degraded"
	}
	return "both_healthy"
}

func computeWeatherReport(provider, officialStatus, localStatus string, successRate float64, avgTTFTMs int, avgTPS, cacheHitRate float64, totalReq int64) (code, summary, advice string) {
	if totalReq == 0 && localStatus == "idle" {
		return "calm", "云淡风轻，最近 1 小时静待流量唤醒，备用路由全员在岗。", "宜：随时发起探测或日常调试"
	}
	if localStatus == "outage" {
		if officialStatus == "major_outage" || officialStatus == "degraded" {
			return "storm", fmt.Sprintf("上游官方暴风雨来袭，本站正全力拉起备池顶峰（当前可用率 %.1f%%）。", successRate), "宜：开启重试或临时切至其他全绿通道"
		}
		return "storm", fmt.Sprintf("通道出现局部雷阵雨（可用率 %.1f%%），调度器已触发自动熔断切换。", successRate), "宜：稍候数分钟或启用备选分组"
	}
	if localStatus == "degraded" || officialStatus == "degraded" || officialStatus == "major_outage" {
		if officialStatus == "degraded" || officialStatus == "major_outage" {
			return "cloudy", fmt.Sprintf("官方直连阵风抖动，本站多池已平滑绕行，实测可用率 %.1f%%。", successRate), "宜：放心通过本站多池转发，比直连更稳"
		}
		return "cloudy", fmt.Sprintf("局部多云，高峰偶有抖动（可用率 %.1f%%，首字 %.2fs）。", successRate, float64(avgTTFTMs)/1000.0), "宜：常规编码与对话，重任务建议开启自动重试"
	}
	if avgTTFTMs > 0 && avgTTFTMs <= 1200 {
		switch provider {
		case "openai":
			return "breeze", fmt.Sprintf("疾风微凉，首字仅 %.2fs、均速 %.1f tok/s，UltraFast 高速公路全线畅通。", float64(avgTTFTMs)/1000.0, avgTPS), "宜：高频编码 / 实时交互 / Agent 并发"
		case "anthropic":
			return "sunny", fmt.Sprintf("晴空万里，首字 %.2fs、缓存命中 %.1f%%，Claude Code 长会话丝滑不掉线。", float64(avgTTFTMs)/1000.0, cacheHitRate), "宜：Claude Code 深度重构与复杂推理"
		default:
			return "sunny", fmt.Sprintf("碧空如洗，首字 %.2fs、可用率 %.1f%%，长上下文随心喂料零排队。", float64(avgTTFTMs)/1000.0, successRate), "宜：长文档分析 / 多模态批量处理"
		}
	}
	return "sunny", fmt.Sprintf("晴朗稳健，近 1 小时可用率 %.1f%%，缓存命中率 %.1f%%，运行平稳无波澜。", successRate, cacheHitRate), "宜：全场景生产调用与批量任务"
}

func normalizeTelemetryProvider(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch {
	case strings.Contains(s, "openai"), strings.Contains(s, "codex"), strings.Contains(s, "gpt"):
		return "openai"
	case strings.Contains(s, "anthropic"), strings.Contains(s, "claude"), strings.Contains(s, "kiro"):
		return "anthropic"
	case strings.Contains(s, "gemini"), strings.Contains(s, "google"), strings.Contains(s, "vertex"), strings.Contains(s, "antigravity"):
		return "gemini"
	default:
		return "other"
	}
}

func inferTelemetryProviderFromModel(platformHint, model string) string {
	if p := normalizeTelemetryProvider(platformHint); p != "other" {
		return p
	}
	m := strings.ToLower(strings.TrimSpace(model))
	switch {
	case strings.Contains(m, "claude"), strings.Contains(m, "sonnet"), strings.Contains(m, "opus"), strings.Contains(m, "haiku"):
		return "anthropic"
	case strings.Contains(m, "gemini"), strings.Contains(m, "imagen"), strings.Contains(m, "veo"):
		return "gemini"
	case strings.Contains(m, "gpt"), strings.Contains(m, "o1"), strings.Contains(m, "o3"), strings.Contains(m, "o4"), strings.Contains(m, "codex"), strings.Contains(m, "dall-e"), strings.Contains(m, "whisper"):
		return "openai"
	default:
		return "other"
	}
}

func sanitizeTelemetryModelName(model string) string {
	m := strings.TrimSpace(model)
	if len(m) > 64 {
		m = m[:64]
	}
	return m
}

func calcPublicTelemetryTPS(outputTokens, durationMs, ttftMs int) float64 {
	if outputTokens <= 0 || durationMs <= 0 {
		return 0
	}
	genMs := durationMs
	if ttftMs > 0 && durationMs > ttftMs+50 {
		genMs = durationMs - ttftMs
	}
	if genMs < 50 {
		genMs = 50
	}
	tps := float64(outputTokens) * 1000.0 / float64(genMs)
	if tps > publicTelemetryMaxTokensPerSecond {
		tps = publicTelemetryMaxTokensPerSecond
	}
	return round1(tps)
}

func calcAverageTPS(outputTokensSum, durationMsSum, ttftMsSum int64) float64 {
	if outputTokensSum <= 0 || durationMsSum <= 0 {
		return 0
	}
	genMs := durationMsSum
	if ttftMsSum > 0 && durationMsSum > ttftMsSum+100 {
		genMs = durationMsSum - ttftMsSum
	}
	if genMs <= 0 {
		return 0
	}
	tps := float64(outputTokensSum) * 1000.0 / float64(genMs)
	if tps > publicTelemetryMaxTokensPerSecond {
		tps = publicTelemetryMaxTokensPerSecond
	}
	return round1(tps)
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func truncateTelemetryText(s string, maxRunes int) string {
	s = strings.TrimSpace(s)
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return string(runes[:maxRunes]) + "…"
}

func telemetryMaxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

// SortedProviderKeys 保持导出辅助供单测按稳定顺序校验。
func SortedProviderKeys(m map[string]PublicTelemetryVerification) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

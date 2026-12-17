package service

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeTelemetryRows struct {
	rows [][]any
	idx  int
}

func (f *fakeTelemetryRows) Next() bool {
	if f.idx >= len(f.rows) {
		return false
	}
	f.idx++
	return true
}

func (f *fakeTelemetryRows) Scan(dest ...any) error {
	row := f.rows[f.idx-1]
	if len(dest) != len(row) {
		return fmt.Errorf("scan len mismatch: dest=%d row=%d", len(dest), len(row))
	}
	for i := range dest {
		switch d := dest[i].(type) {
		case *int64:
			v, ok := row[i].(int64)
			if !ok {
				return fmt.Errorf("scan col %d: expected int64, got %T", i, row[i])
			}
			*d = v
		case *int:
			v, ok := row[i].(int)
			if !ok {
				return fmt.Errorf("scan col %d: expected int, got %T", i, row[i])
			}
			*d = v
		case *string:
			v, ok := row[i].(string)
			if !ok {
				return fmt.Errorf("scan col %d: expected string, got %T", i, row[i])
			}
			*d = v
		case *bool:
			v, ok := row[i].(bool)
			if !ok {
				return fmt.Errorf("scan col %d: expected bool, got %T", i, row[i])
			}
			*d = v
		case *time.Time:
			v, ok := row[i].(time.Time)
			if !ok {
				return fmt.Errorf("scan col %d: expected time.Time, got %T", i, row[i])
			}
			*d = v
		default:
			return fmt.Errorf("unsupported scan dest %T", dest[i])
		}
	}
	return nil
}

func (f *fakeTelemetryRows) Err() error   { return nil }
func (f *fakeTelemetryRows) Close() error { return nil }

func TestPublicTelemetryHubRingBufferAndNonBlockingBroadcast(t *testing.T) {
	hub := NewPublicTelemetryHub(2, 3)

	hub.SeedHistory([]PublicTelemetryTick{
		{Model: "gpt-5.4", Provider: "openai", TotalTokens: 100},
		{Model: "claude-opus-4-6", Provider: "anthropic", TotalTokens: 200},
	})
	if got := hub.HistoryCount(); got != 2 {
		t.Fatalf("expected history count 2, got %d", got)
	}
	// 再次 SeedHistory 应保持幂等
	hub.SeedHistory([]PublicTelemetryTick{{Model: "gemini-2.5-pro", Provider: "gemini"}})
	if got := hub.HistoryCount(); got != 2 {
		t.Fatalf("expected idempotent seed history count 2, got %d", got)
	}

	snap1, ch1, unsub1, ok1 := hub.Subscribe()
	if !ok1 || len(snap1) != 2 {
		t.Fatalf("expected subscribe ok with 2 snapshots, ok=%v len=%d", ok1, len(snap1))
	}
	defer unsub1()

	_, _, unsub2, ok2 := hub.Subscribe()
	if !ok2 {
		t.Fatalf("expected second subscriber ok")
	}
	defer unsub2()

	// 超过 maxClients=2 应拒绝第 3 个
	if _, _, _, ok3 := hub.Subscribe(); ok3 {
		t.Fatalf("expected 3rd subscriber rejected when maxClients=2")
	}

	hub.Publish(PublicTelemetryTick{Model: "gpt-5.4", Provider: "openai", TotalTokens: 300})
	hub.Publish(PublicTelemetryTick{Model: "gemini-2.5-pro", Provider: "gemini", TotalTokens: 400})

	if got := hub.HistoryCount(); got != 3 {
		t.Fatalf("expected ring buffer capped at 3, got %d", got)
	}

	select {
	case tick := <-ch1:
		if tick.TotalTokens != 300 {
			t.Fatalf("expected first live tick 300, got %d", tick.TotalTokens)
		}
	case <-time.After(time.Second):
		t.Fatalf("timed out waiting for live tick")
	}

	// 验证退订后释放名额
	unsub2()
	if _, _, unsub3, ok3 := hub.Subscribe(); !ok3 {
		t.Fatalf("expected subscriber accepted after unsubscribe")
	} else {
		unsub3()
	}
}

func TestBuildPublicTelemetryTickSanitizesAndExtractsMetrics(t *testing.T) {
	ttft := 420
	dur := 2420
	tier := "priority"
	mismatch := false
	tick, ok := buildPublicTelemetryTick(&UsageLog{
		UserID:                999,
		APIKeyID:              888,
		AccountID:             777,
		Model:                 "gpt-5.4-codex",
		InputTokens:           1000,
		OutputTokens:          200,
		CacheReadTokens:       500,
		FirstTokenMs:          &ttft,
		DurationMs:            &dur,
		ServiceTier:           &tier,
		UpstreamModelMismatch: &mismatch,
	})
	if !ok {
		t.Fatalf("expected valid tick")
	}
	if tick.Provider != "openai" {
		t.Fatalf("expected provider openai, got %s", tick.Provider)
	}
	if tick.TotalTokens != 1700 || tick.OutputTokens != 200 {
		t.Fatalf("unexpected token totals: %+v", tick)
	}
	if !tick.CacheHit || !tick.UltraFast || !tick.Verified {
		t.Fatalf("expected cache_hit/ultrafast/verified true, got %+v", tick)
	}
	if tick.TokensPerSec != 100.0 {
		t.Fatalf("expected 100.0 tps (200 tok / 2s), got %.2f", tick.TokensPerSec)
	}
}

func TestPublicTelemetryServiceOverviewWithOfficialStatusAndVerification(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/openai":
			_, _ = w.Write([]byte(`{"status":{"indicator":"major","description":"Elevated API errors"}}`))
		case "/anthropic":
			_, _ = w.Write([]byte(`{"status":{"indicator":"none","description":"All Systems Operational"}}`))
		case "/google":
			_, _ = w.Write([]byte(`[
				{"end":"2026-01-01T00:00:00Z","severity":"high","service_name":"Vertex AI","external_desc":"old resolved"},
				{"end":null,"severity":"medium","service_name":"Cloud Storage","external_desc":"unrelated"}
			]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer ts.Close()

	queryCalls := 0
	mockQuery := func(_ context.Context, query string, _ ...any) (publicTelemetryRows, error) {
		queryCalls++
		switch {
		case strings.Contains(query, "FROM usage_dashboard_daily") && !strings.Contains(query, "WHERE"):
			return &fakeTelemetryRows{rows: [][]any{{int64(125000), int64(890000000)}}}, nil
		case strings.Contains(query, "FROM usage_dashboard_daily") && strings.Contains(query, "WHERE"):
			return &fakeTelemetryRows{rows: [][]any{{int64(3400), int64(42000000)}}}, nil
		case strings.Contains(query, "FROM channel_monitor_v2_metrics_1m"):
			return &fakeTelemetryRows{rows: [][]any{
				{"openai", int64(995), int64(5), int64(4), int64(350000), int64(995), int64(2500000), int64(180000), int64(500000), int64(800000)},
				{"anthropic", int64(480), int64(20), int64(15), int64(360000), int64(480), int64(1800000), int64(90000), int64(400000), int64(500000)},
				{"gemini", int64(200), int64(0), int64(0), int64(90000), int64(200), int64(600000), int64(50000), int64(100000), int64(300000)},
			}}, nil
		case strings.Contains(query, "COUNT(DISTINCT account_id)"):
			return &fakeTelemetryRows{rows: [][]any{{int(18)}}}, nil
		case strings.Contains(query, "upstream_model_mismatch IS NOT NULL"):
			return &fakeTelemetryRows{rows: [][]any{
				{"openai", int64(168), int64(500), int64(500), int64(0), int64(420), int64(390), int64(498), int64(180000), int64(500), int64(95000), int64(1100000)},
				{"anthropic", int64(173), int64(300), int64(290), int64(1), int64(250), int64(30), int64(299), int64(210000), int64(300), int64(60000), int64(1000000)},
			}}, nil
		case strings.Contains(query, "FROM channel_monitor_v2_metrics_rollup"):
			return &fakeTelemetryRows{rows: [][]any{
				{int64(173), time.Date(2026, 12, 8, 14, 0, 0, 0, time.UTC), int64(48), int64(2), int64(96000), int64(48), int64(480000), int64(48), int64(24000), int64(180000), int64(240000)},
			}}, nil
		default:
			return &fakeTelemetryRows{}, nil
		}
	}

	hub := NewPublicTelemetryHub(10, 10)
	hub.SeedHistory([]PublicTelemetryTick{{Model: "gpt-5.4", Provider: "openai", TotalTokens: 100}})
	svc := newPublicTelemetryService(mockQuery, hub, ts.Client())
	svc.official.urls = map[string]string{
		"openai":    ts.URL + "/openai",
		"anthropic": ts.URL + "/anthropic",
		"gemini":    ts.URL + "/google",
	}

	ov, err := svc.GetOverview(context.Background())
	if err != nil {
		t.Fatalf("GetOverview failed: %v", err)
	}
	if ov.Cumulative.TotalRequests != 125000 || ov.Cumulative.TotalTokens != 890000000 {
		t.Fatalf("unexpected cumulative stats: %+v", ov.Cumulative)
	}
	if ov.ActivePoolCount != 18 {
		t.Fatalf("expected active pool count 18, got %d", ov.ActivePoolCount)
	}
	if ov.HealthState != "degraded" {
		t.Fatalf("expected degraded health state (anthropic 96%%), got %s", ov.HealthState)
	}
	if len(ov.Providers) != 3 {
		t.Fatalf("expected 3 providers, got %d", len(ov.Providers))
	}
	if ov.Providers[0].OfficialStatus != "major_outage" || ov.Providers[0].BlameVerdict != "official_issue_routed" {
		t.Fatalf("expected openai official_issue_routed, got %+v", ov.Providers[0])
	}
	if ov.Providers[2].OfficialStatus != "operational" || ov.Providers[2].BlameVerdict != "both_healthy" {
		t.Fatalf("expected gemini operational + both_healthy, got %+v", ov.Providers[2])
	}
	group168, ok := ov.GroupVerification["168"]
	if !ok || !group168.Verified || group168.ModelMatchRate != 100.0 || group168.UltraFastRate != 78.0 {
		t.Fatalf("unexpected group 168 verification: %+v", group168)
	}
	lk173, ok := ov.GroupLastKnown["173"]
	if !ok || lk173.Status != "healthy" || lk173.SuccessRate != 96.0 || lk173.AvgTTFTMs != 2000 || lk173.CacheRate != 75.0 {
		t.Fatalf("unexpected group 173 last known: %+v", lk173)
	}

	// 验证 20s 内存缓存生效，第二次调用不再触发 SQL
	prevCalls := queryCalls
	if _, err := svc.GetOverview(context.Background()); err != nil {
		t.Fatalf("cached GetOverview failed: %v", err)
	}
	if queryCalls != prevCalls {
		t.Fatalf("expected cached overview without new SQL queries, prev=%d now=%d", prevCalls, queryCalls)
	}
}

func TestPublicTelemetryGroupLastKnownExcludesIgnoredErrorsAndUsesConfigThresholds(t *testing.T) {
	mockQuery := func(_ context.Context, query string, _ ...any) (publicTelemetryRows, error) {
		switch {
		case strings.Contains(query, "SELECT COALESCE(health_thresholds::text"):
			return &fakeTelemetryRows{rows: [][]any{{`{"warning_error_rate":0.05,"critical_error_rate":0.10}`}}}, nil
		case strings.Contains(query, "FROM channel_monitor_v2_error_metrics_rollup"):
			return &fakeTelemetryRows{rows: [][]any{
				{int64(119), int64(108)}, // 全部为客户端/忽略错误
				{int64(170), int64(34)},  // 仅忽略 34 个，剩余 4 个有效错误
				{int64(109), int64(2)},   // 剩余 1 个有效错误 -> 13/14 = 92.9% warning
			}}, nil
		case strings.Contains(query, "FROM channel_monitor_v2_metrics_rollup"):
			ts := time.Date(2026, 12, 9, 1, 0, 0, 0, time.UTC)
			return &fakeTelemetryRows{rows: [][]any{
				{int64(119), ts, int64(1), int64(108), int64(1200), int64(1), int64(3000), int64(1), int64(500), int64(0), int64(1000)},
				{int64(170), ts, int64(15), int64(38), int64(30000), int64(15), int64(90000), int64(15), int64(5000), int64(0), int64(10000)},
				{int64(109), ts, int64(13), int64(3), int64(26000), int64(13), int64(65000), int64(13), int64(3000), int64(0), int64(5000)},
			}}, nil
		default:
			return &fakeTelemetryRows{}, nil
		}
	}

	svc := newPublicTelemetryService(mockQuery, NewPublicTelemetryHub(4, 4), http.DefaultClient)
	got := svc.loadGroupLastKnownStats(context.Background(), time.Date(2026, 11, 9, 0, 0, 0, 0, time.UTC))

	lk119 := got["119"]
	if lk119.Status != "healthy" || lk119.SuccessRate != 100.0 || lk119.SampleCount != 109 {
		t.Fatalf("expected group 119 healthy 100%% after excluding ignored errors, got %+v", lk119)
	}
	lk170 := got["170"]
	if lk170.Status != "critical" || lk170.SuccessRate != 78.9 || lk170.SampleCount != 53 {
		t.Fatalf("expected group 170 critical 78.9%% on remaining unignored errors, got %+v", lk170)
	}
	lk109 := got["109"]
	if lk109.Status != "warning" || lk109.SuccessRate != 92.9 || lk109.SampleCount != 16 {
		t.Fatalf("expected group 109 warning 92.9%% under 5%%/10%% thresholds, got %+v", lk109)
	}
}

func TestPublicTelemetryProviderWindowExcludesIgnoredErrors(t *testing.T) {
	mockQuery := func(_ context.Context, query string, _ ...any) (publicTelemetryRows, error) {
		switch {
		case strings.Contains(query, "FROM channel_monitor_v2_error_metrics_1m"):
			return &fakeTelemetryRows{rows: [][]any{
				{"openai", int64(400)}, // 客户端 400/404 全部被忽略
				{"gemini", int64(10)},  // 仅忽略 10 个，仍余 20 个未忽略故障
			}}, nil
		case strings.Contains(query, "FROM channel_monitor_v2_metrics_1m"):
			return &fakeTelemetryRows{rows: [][]any{
				{"openai", int64(600), int64(400), int64(0), int64(600000), int64(600), int64(1800000), int64(60000), int64(300000), int64(400000)},
				{"gemini", int64(80), int64(30), int64(20), int64(120000), int64(80), int64(400000), int64(8000), int64(0), int64(10000)},
			}}, nil
		default:
			return &fakeTelemetryRows{}, nil
		}
	}

	svc := newPublicTelemetryService(mockQuery, NewPublicTelemetryHub(4, 4), http.DefaultClient)
	stats := svc.loadLocalProviderWindowStats(context.Background(), time.Now().Add(-time.Hour))
	if stats["openai"].ErrorRequests != 0 || stats["openai"].SuccessRequests != 600 {
		t.Fatalf("expected openai ignored errors subtracted to 0, got %+v", stats["openai"])
	}
	if stats["gemini"].ErrorRequests != 20 || stats["gemini"].SuccessRequests != 80 {
		t.Fatalf("expected gemini remaining unignored errors 20, got %+v", stats["gemini"])
	}
}

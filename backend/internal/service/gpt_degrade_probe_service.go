package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/big"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	gptDegradeStateFilename    = "gpt_degrade_monitor.json"
	gptDegradeMaxHistoryPerGrp = 96
	gptDegradeProbeTimeout     = 45 * time.Second
	gptDegradeMaxConcurrency   = 2
)

// GPTDegradeConfig 控制站内私有 GPT 分组降智动态监控的配置与总开关。
type GPTDegradeConfig struct {
	Enabled         bool    `json:"enabled"`
	ShowInOps       bool    `json:"show_in_ops"`
	IntervalMinutes int     `json:"interval_minutes"`
	Model           string  `json:"model"`
	ReasoningEffort string  `json:"reasoning_effort"`
	GroupIDs        []int64 `json:"group_ids"`
	SamplesPerGroup int     `json:"samples_per_group"`
	WarnScore       int     `json:"warn_score"`
	AlertScore      int     `json:"alert_score"`
	RetentionHours  int     `json:"retention_hours"`
	UpdatedAt       string  `json:"updated_at,omitempty"`
}

// GPTDegradeProbeCheck 记录单道动态防背题探针的题目摘要、预期真值、实测输出与得分。
type GPTDegradeProbeCheck struct {
	Key             string `json:"key"`
	Title           string `json:"title"`
	Weight          int    `json:"weight"`
	Score           int    `json:"score"`
	Passed          bool   `json:"passed"`
	Expected        string `json:"expected"`
	Actual          string `json:"actual"`
	ResponseModel   string `json:"response_model,omitempty"`
	ReasoningTokens int    `json:"reasoning_tokens"`
	OutputTokens    int    `json:"output_tokens"`
	TTFTMs          int64  `json:"ttft_ms"`
	TotalMs         int64  `json:"total_ms"`
	Reason          string `json:"reason,omitempty"`
	RawSnippet      string `json:"raw_snippet,omitempty"`
}

// GPTDegradeGroupRun 记录单个 GPT 分组一次动态降智体检的完整结果快照。
type GPTDegradeGroupRun struct {
	RunID                 string                 `json:"run_id"`
	GroupID               int64                  `json:"group_id"`
	GroupName             string                 `json:"group_name"`
	AccountID             int64                  `json:"account_id"`
	AccountName           string                 `json:"account_name"`
	Model                 string                 `json:"model"`
	ResponseModel         string                 `json:"response_model,omitempty"`
	Score                 int                    `json:"score"`
	Status                string                 `json:"status"` // healthy | degraded | suspected_downgrade | error
	Summary               string                 `json:"summary"`
	TotalReasoningTokens  int                    `json:"total_reasoning_tokens"`
	AvgTTFTMs             int64                  `json:"avg_ttft_ms"`
	TotalDurationMs       int64                  `json:"total_duration_ms"`
	ReasoningDropDetected bool                   `json:"reasoning_drop_detected"`
	ModelMismatch         bool                   `json:"model_mismatch"`
	CheckedAt             string                 `json:"checked_at"`
	Checks                []GPTDegradeProbeCheck `json:"checks"`
}

// GPTDegradeGroupOption 表示可选的活跃 OpenAI/GPT 分组。
type GPTDegradeGroupOption struct {
	ID             int64   `json:"id"`
	Name           string  `json:"name"`
	Platform       string  `json:"platform"`
	RateMultiplier float64 `json:"rate_multiplier"`
	AccountCount   int     `json:"account_count"`
}

// GPTDegradeGroupView 面向管理端展示的单个分组聚合视图（最新快照 + 近 24 次趋势）。
type GPTDegradeGroupView struct {
	GroupID        int64                `json:"group_id"`
	GroupName      string               `json:"group_name"`
	RateMultiplier float64              `json:"rate_multiplier"`
	AccountCount   int                  `json:"account_count"`
	Latest         *GPTDegradeGroupRun  `json:"latest,omitempty"`
	History        []GPTDegradeGroupRun `json:"history"`
	AvgScore24h    float64              `json:"avg_score_24h"`
	MedianReason24 int                  `json:"median_reasoning_24h"`
}

// GPTDegradeOverviewSummary 顶栏 4 格 KPI 与 OPS 摘要统计。
type GPTDegradeOverviewSummary struct {
	MonitoredGroups    int     `json:"monitored_groups"`
	HealthyGroups      int     `json:"healthy_groups"`
	DegradedGroups     int     `json:"degraded_groups"`
	SuspectedGroups    int     `json:"suspected_groups"`
	ErrorGroups        int     `json:"error_groups"`
	AvgScore           float64 `json:"avg_score"`
	LastRunAt          string  `json:"last_run_at,omitempty"`
	NextScheduledRunAt string  `json:"next_scheduled_run_at,omitempty"`
}

// GPTDegradeOverview 管理员 GET /api/v1/admin/gpt-degrade/overview 完整返回。
type GPTDegradeOverview struct {
	Config          GPTDegradeConfig          `json:"config"`
	Running         bool                      `json:"running"`
	Summary         GPTDegradeOverviewSummary `json:"summary"`
	AvailableGroups []GPTDegradeGroupOption   `json:"available_groups"`
	Groups          []GPTDegradeGroupView     `json:"groups"`
}

type gptDegradePersistedState struct {
	Config    GPTDegradeConfig               `json:"config"`
	LastRunAt string                         `json:"last_run_at,omitempty"`
	History   map[int64][]GPTDegradeGroupRun `json:"history"`
}

type gptDegradeGroupLister interface {
	GetAllGroupsByPlatform(ctx context.Context, platform string) ([]Group, error)
}

type gptDegradeProbeExecutor interface {
	ListSchedulableOpenAIAccountsByGroup(ctx context.Context, groupID int64) ([]Account, error)
	RunOpenAIDiagnosticPrompt(ctx context.Context, account *Account, modelID string, prompt string, reasoningEffort string) (*OpenAIDiagnosticResult, error)
}

type dynamicProbeCase struct {
	Key      string
	Title    string
	Weight   int
	Prompt   string
	Expected string
	Eval     func(resp *OpenAIDiagnosticResult) (score int, passed bool, actual string, reason string)
}

// GPTDegradeProbeService 负责私有的 GPT 分组降智动态巡检、评分与持久化。
type GPTDegradeProbeService struct {
	dataDir     string
	groupLister gptDegradeGroupLister
	executor    gptDegradeProbeExecutor

	mu           sync.RWMutex
	config       GPTDegradeConfig
	history      map[int64][]GPTDegradeGroupRun
	lastRunAt    time.Time
	running      bool
	accountIndex map[int64]int

	stopOnce sync.Once
	stopCh   chan struct{}
}

// DefaultGPTDegradeConfig 返回默认保守配置（默认关闭，管理员按需一键开启）。
func DefaultGPTDegradeConfig() GPTDegradeConfig {
	return GPTDegradeConfig{
		Enabled:         false,
		ShowInOps:       true,
		IntervalMinutes: 60,
		Model:           "gpt-5.4",
		ReasoningEffort: "medium",
		GroupIDs:        []int64{},
		SamplesPerGroup: 1,
		WarnScore:       85,
		AlertScore:      60,
		RetentionHours:  72,
	}
}

// NewGPTDegradeProbeService 初始化服务、恢复磁盘历史并启动后台轻量巡检协程。
func NewGPTDegradeProbeService(dataDir string, groupLister gptDegradeGroupLister, executor gptDegradeProbeExecutor) *GPTDegradeProbeService {
	svc := &GPTDegradeProbeService{
		dataDir:      strings.TrimSpace(dataDir),
		groupLister:  groupLister,
		executor:     executor,
		config:       DefaultGPTDegradeConfig(),
		history:      make(map[int64][]GPTDegradeGroupRun),
		accountIndex: make(map[int64]int),
		stopCh:       make(chan struct{}),
	}
	svc.loadFromDisk()
	go svc.schedulerLoop()
	return svc
}

// Stop 优雅停止后台定时循环。
func (s *GPTDegradeProbeService) Stop() {
	if s == nil {
		return
	}
	s.stopOnce.Do(func() {
		close(s.stopCh)
	})
}

func (s *GPTDegradeProbeService) stateFilePath() string {
	if s.dataDir == "" {
		return ""
	}
	return filepath.Join(s.dataDir, gptDegradeStateFilename)
}

func (s *GPTDegradeProbeService) loadFromDisk() {
	p := s.stateFilePath()
	if p == "" {
		return
	}
	raw, err := os.ReadFile(p)
	if err != nil {
		return
	}
	var st gptDegradePersistedState
	if err := json.Unmarshal(raw, &st); err != nil {
		slog.Warn("gpt_degrade_load_state_failed", "error", err)
		return
	}
	s.config = normalizeGPTDegradeConfig(st.Config)
	if st.History != nil {
		s.history = st.History
	}
	if st.LastRunAt != "" {
		if t, err := time.Parse(time.RFC3339, st.LastRunAt); err == nil {
			s.lastRunAt = t
		}
	}
}

func (s *GPTDegradeProbeService) persistLocked() {
	p := s.stateFilePath()
	if p == "" {
		return
	}
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	st := gptDegradePersistedState{
		Config:  s.config,
		History: s.history,
	}
	if !s.lastRunAt.IsZero() {
		st.LastRunAt = s.lastRunAt.UTC().Format(time.RFC3339)
	}
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return
	}
	_ = os.Rename(tmp, p)
}

func normalizeGPTDegradeConfig(in GPTDegradeConfig) GPTDegradeConfig {
	def := DefaultGPTDegradeConfig()
	out := in
	if out.IntervalMinutes < 15 {
		out.IntervalMinutes = def.IntervalMinutes
	}
	if out.IntervalMinutes > 1440 {
		out.IntervalMinutes = 1440
	}
	out.Model = strings.TrimSpace(out.Model)
	if out.Model == "" {
		out.Model = def.Model
	}
	out.ReasoningEffort = normalizeDiagnosticReasoningEffort(out.ReasoningEffort)
	if out.SamplesPerGroup < 1 {
		out.SamplesPerGroup = 1
	}
	if out.SamplesPerGroup > 3 {
		out.SamplesPerGroup = 3
	}
	if out.WarnScore <= 0 || out.WarnScore > 100 {
		out.WarnScore = def.WarnScore
	}
	if out.AlertScore <= 0 || out.AlertScore >= out.WarnScore {
		out.AlertScore = def.AlertScore
		if out.AlertScore >= out.WarnScore {
			out.AlertScore = max(20, out.WarnScore-20)
		}
	}
	if out.RetentionHours < 12 {
		out.RetentionHours = def.RetentionHours
	}
	if out.RetentionHours > 168 {
		out.RetentionHours = 168
	}
	seen := make(map[int64]struct{}, len(out.GroupIDs))
	cleaned := make([]int64, 0, len(out.GroupIDs))
	for _, id := range out.GroupIDs {
		if id > 0 {
			if _, ok := seen[id]; !ok {
				seen[id] = struct{}{}
				cleaned = append(cleaned, id)
			}
		}
	}
	out.GroupIDs = cleaned
	return out
}

// GetConfig 返回当前配置副本。
func (s *GPTDegradeProbeService) GetConfig() GPTDegradeConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.config
}

// UpdateConfig 更新总开关/参数配置并立即原子落盘。
func (s *GPTDegradeProbeService) UpdateConfig(next GPTDegradeConfig) GPTDegradeConfig {
	normalized := normalizeGPTDegradeConfig(next)
	normalized.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	s.mu.Lock()
	s.config = normalized
	s.persistLocked()
	s.mu.Unlock()
	return normalized
}

func (s *GPTDegradeProbeService) schedulerLoop() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-s.stopCh:
			return
		case <-ticker.C:
			s.maybeRunScheduled()
		}
	}
}

func (s *GPTDegradeProbeService) maybeRunScheduled() {
	s.mu.RLock()
	enabled := s.config.Enabled
	running := s.running
	interval := time.Duration(s.config.IntervalMinutes) * time.Minute
	lastRun := s.lastRunAt
	s.mu.RUnlock()

	if !enabled || running {
		return
	}
	if !lastRun.IsZero() && time.Since(lastRun) < interval {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	_, _ = s.RunNow(ctx, 0)
}

// GetOverview 返回管理端渠道监控页与 OPS 卡片所需的全部聚合数据。
func (s *GPTDegradeProbeService) GetOverview(ctx context.Context) (*GPTDegradeOverview, error) {
	allGroups := s.listOpenAIGroups(ctx)

	s.mu.RLock()
	cfg := s.config
	running := s.running
	lastRun := s.lastRunAt
	historyCopy := make(map[int64][]GPTDegradeGroupRun, len(s.history))
	for gid, list := range s.history {
		copied := make([]GPTDegradeGroupRun, len(list))
		copy(copied, list)
		historyCopy[gid] = copied
	}
	s.mu.RUnlock()

	available := make([]GPTDegradeGroupOption, 0, len(allGroups))
	groupMeta := make(map[int64]GPTDegradeGroupOption, len(allGroups))
	for _, g := range allGroups {
		accCount := 0
		if s.executor != nil {
			if accs, err := s.executor.ListSchedulableOpenAIAccountsByGroup(ctx, g.ID); err == nil {
				accCount = len(accs)
			}
		}
		opt := GPTDegradeGroupOption{
			ID:             g.ID,
			Name:           g.Name,
			Platform:       g.Platform,
			RateMultiplier: g.RateMultiplier,
			AccountCount:   accCount,
		}
		available = append(available, opt)
		groupMeta[g.ID] = opt
	}

	targetIDs := resolveTargetGroupIDs(cfg.GroupIDs, available)
	targetSet := make(map[int64]struct{}, len(targetIDs))
	for _, id := range targetIDs {
		targetSet[id] = struct{}{}
	}

	views := make([]GPTDegradeGroupView, 0, len(targetIDs))
	summary := GPTDegradeOverviewSummary{
		MonitoredGroups: len(targetIDs),
	}
	if !lastRun.IsZero() {
		summary.LastRunAt = lastRun.UTC().Format(time.RFC3339)
		if cfg.Enabled {
			summary.NextScheduledRunAt = lastRun.Add(time.Duration(cfg.IntervalMinutes) * time.Minute).UTC().Format(time.RFC3339)
		}
	}

	cutoff24h := time.Now().Add(-24 * time.Hour)
	var scoreSum float64
	var scoredCount int

	for _, gid := range targetIDs {
		meta := groupMeta[gid]
		hist := historyCopy[gid]
		gv := GPTDegradeGroupView{
			GroupID:        gid,
			GroupName:      meta.Name,
			RateMultiplier: meta.RateMultiplier,
			AccountCount:   meta.AccountCount,
			History:        hist,
		}
		if len(hist) > 0 {
			latest := hist[len(hist)-1]
			gv.Latest = &latest
			if gv.GroupName == "" {
				gv.GroupName = latest.GroupName
			}
			switch latest.Status {
			case "healthy":
				summary.HealthyGroups++
			case "degraded":
				summary.DegradedGroups++
			case "suspected_downgrade":
				summary.SuspectedGroups++
			case "error":
				summary.ErrorGroups++
			}
			if latest.Status != "error" {
				scoreSum += float64(latest.Score)
				scoredCount++
			}
			var s24 float64
			var c24 int
			var reasons []int
			for _, item := range hist {
				if t, err := time.Parse(time.RFC3339, item.CheckedAt); err == nil && t.After(cutoff24h) && item.Status != "error" {
					s24 += float64(item.Score)
					c24++
					if item.TotalReasoningTokens > 0 {
						reasons = append(reasons, item.TotalReasoningTokens)
					}
				}
			}
			if c24 > 0 {
				gv.AvgScore24h = gptDegradeRound1(s24 / float64(c24))
			}
			gv.MedianReason24 = medianInt(reasons)
		}
		views = append(views, gv)
	}

	// 将异常/降智分组排在前面，其次按分组倍率排序，便于运维第一时间聚焦问题分组
	sort.Slice(views, func(i, j int) bool {
		pi := statusSeverityRank(views[i].Latest)
		pj := statusSeverityRank(views[j].Latest)
		if pi != pj {
			return pi < pj
		}
		if views[i].RateMultiplier != views[j].RateMultiplier {
			return views[i].RateMultiplier < views[j].RateMultiplier
		}
		return views[i].GroupID < views[j].GroupID
	})

	if scoredCount > 0 {
		summary.AvgScore = gptDegradeRound1(scoreSum / float64(scoredCount))
	}

	_ = targetSet
	return &GPTDegradeOverview{
		Config:          cfg,
		Running:         running,
		Summary:         summary,
		AvailableGroups: available,
		Groups:          views,
	}, nil
}

func statusSeverityRank(run *GPTDegradeGroupRun) int {
	if run == nil {
		return 4
	}
	switch run.Status {
	case "suspected_downgrade":
		return 0
	case "error":
		return 1
	case "degraded":
		return 2
	case "healthy":
		return 3
	default:
		return 4
	}
}

func resolveTargetGroupIDs(configured []int64, available []GPTDegradeGroupOption) []int64 {
	if len(configured) > 0 {
		return configured
	}
	ids := make([]int64, 0, len(available))
	for _, g := range available {
		if g.AccountCount > 0 {
			ids = append(ids, g.ID)
		}
	}
	if len(ids) == 0 {
		for _, g := range available {
			ids = append(ids, g.ID)
		}
	}
	return ids
}

func (s *GPTDegradeProbeService) listOpenAIGroups(ctx context.Context) []Group {
	if s.groupLister == nil {
		return nil
	}
	groups, err := s.groupLister.GetAllGroupsByPlatform(ctx, PlatformOpenAI)
	if err != nil {
		return nil
	}
	active := make([]Group, 0, len(groups))
	for _, g := range groups {
		if g.IsActive() {
			active = append(active, g)
		}
	}
	return active
}

// RunNow 立即执行一轮动态降智检测。groupID > 0 时仅测试指定分组，= 0 时测试全部受监控分组。
func (s *GPTDegradeProbeService) RunNow(ctx context.Context, groupID int64) ([]GPTDegradeGroupRun, error) {
	if s.executor == nil {
		return nil, fmt.Errorf("diagnostic executor unavailable")
	}

	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return nil, fmt.Errorf("a degradation probe run is already in progress")
	}
	s.running = true
	cfg := s.config
	s.mu.Unlock()

	defer func() {
		s.mu.Lock()
		s.running = false
		s.mu.Unlock()
	}()

	allGroups := s.listOpenAIGroups(ctx)
	groupByID := make(map[int64]Group, len(allGroups))
	availableOpts := make([]GPTDegradeGroupOption, 0, len(allGroups))
	for _, g := range allGroups {
		groupByID[g.ID] = g
		accs, _ := s.executor.ListSchedulableOpenAIAccountsByGroup(ctx, g.ID)
		availableOpts = append(availableOpts, GPTDegradeGroupOption{
			ID:             g.ID,
			Name:           g.Name,
			Platform:       g.Platform,
			RateMultiplier: g.RateMultiplier,
			AccountCount:   len(accs),
		})
	}

	var targetIDs []int64
	if groupID > 0 {
		targetIDs = []int64{groupID}
	} else {
		targetIDs = resolveTargetGroupIDs(cfg.GroupIDs, availableOpts)
	}
	if len(targetIDs) == 0 {
		return []GPTDegradeGroupRun{}, nil
	}

	sem := make(chan struct{}, gptDegradeMaxConcurrency)
	var wg sync.WaitGroup
	var resMu sync.Mutex
	results := make([]GPTDegradeGroupRun, 0, len(targetIDs))

	for _, gid := range targetIDs {
		gid := gid
		gName := fmt.Sprintf("Group #%d", gid)
		if g, ok := groupByID[gid]; ok && strings.TrimSpace(g.Name) != "" {
			gName = g.Name
		}

		wg.Add(1)
		go func() {
			defer wg.Done()
			select {
			case sem <- struct{}{}:
				defer func() { <-sem }()
			case <-ctx.Done():
				return
			}
			run := s.evaluateGroup(ctx, gid, gName, cfg)
			resMu.Lock()
			results = append(results, run)
			resMu.Unlock()
		}()
	}
	wg.Wait()

	now := time.Now().UTC()
	cutoff := now.Add(-time.Duration(cfg.RetentionHours) * time.Hour)

	s.mu.Lock()
	if groupID == 0 {
		s.lastRunAt = now
	}
	for _, run := range results {
		list := append(s.history[run.GroupID], run)
		// 裁剪过期与超长历史
		pruned := make([]GPTDegradeGroupRun, 0, len(list))
		for _, item := range list {
			if t, err := time.Parse(time.RFC3339, item.CheckedAt); err == nil && t.After(cutoff) {
				pruned = append(pruned, item)
			}
		}
		if len(pruned) > gptDegradeMaxHistoryPerGrp {
			pruned = pruned[len(pruned)-gptDegradeMaxHistoryPerGrp:]
		}
		s.history[run.GroupID] = pruned
	}
	s.persistLocked()
	s.mu.Unlock()

	sort.Slice(results, func(i, j int) bool { return results[i].GroupID < results[j].GroupID })
	return results, nil
}

func (s *GPTDegradeProbeService) evaluateGroup(ctx context.Context, groupID int64, groupName string, cfg GPTDegradeConfig) GPTDegradeGroupRun {
	runID := fmt.Sprintf("deg-%d-%s", groupID, gptDegradeRandomHex(4))
	checkedAt := time.Now().UTC().Format(time.RFC3339)

	accounts, err := s.executor.ListSchedulableOpenAIAccountsByGroup(ctx, groupID)
	if err != nil || len(accounts) == 0 {
		msg := "该分组当前无可调度 OpenAI 活跃账号"
		if err != nil {
			msg = "查询分组账号失败: " + err.Error()
		}
		return GPTDegradeGroupRun{
			RunID:     runID,
			GroupID:   groupID,
			GroupName: groupName,
			Model:     cfg.Model,
			Score:     0,
			Status:    "error",
			Summary:   msg,
			CheckedAt: checkedAt,
		}
	}

	// 轮询抽样账号，确保整个号池均匀接受动态防降智抽检
	s.mu.Lock()
	idx := s.accountIndex[groupID] % len(accounts)
	s.accountIndex[groupID] = (idx + 1) % len(accounts)
	hist := append([]GPTDegradeGroupRun(nil), s.history[groupID]...)
	s.mu.Unlock()

	acc := accounts[idx]
	cases := buildDynamicGPTDegradeSuite()

	checks := make([]GPTDegradeProbeCheck, 0, len(cases))
	totalScore := 0
	totalReasoning := 0
	var ttftSum int64
	var ttftCount int64
	var totalDuration int64
	errorCount := 0
	responseModel := ""
	modelMismatch := false

	for _, tc := range cases {
		probeCtx, cancel := context.WithTimeout(ctx, gptDegradeProbeTimeout)
		res, callErr := s.executor.RunOpenAIDiagnosticPrompt(probeCtx, &acc, cfg.Model, tc.Prompt, cfg.ReasoningEffort)
		cancel()

		if callErr != nil {
			errorCount++
			chk := GPTDegradeProbeCheck{
				Key:      tc.Key,
				Title:    tc.Title,
				Weight:   tc.Weight,
				Score:    0,
				Passed:   false,
				Expected: tc.Expected,
				Reason:   truncateRunes(callErr.Error(), 180),
			}
			if res != nil {
				chk.TotalMs = res.TotalMs
				totalDuration += res.TotalMs
			}
			checks = append(checks, chk)
			continue
		}

		score, passed, actual, reason := tc.Eval(res)
		if res.ResponseModel != "" {
			responseModel = res.ResponseModel
			if isLikelyModelDowngradeName(cfg.Model, res.ResponseModel) {
				modelMismatch = true
			}
		}
		totalScore += score
		totalReasoning += res.ReasoningTokens
		if res.TTFTMs > 0 {
			ttftSum += res.TTFTMs
			ttftCount++
		}
		totalDuration += res.TotalMs

		checks = append(checks, GPTDegradeProbeCheck{
			Key:             tc.Key,
			Title:           tc.Title,
			Weight:          tc.Weight,
			Score:           score,
			Passed:          passed,
			Expected:        tc.Expected,
			Actual:          truncateRunes(actual, 120),
			ResponseModel:   res.ResponseModel,
			ReasoningTokens: res.ReasoningTokens,
			OutputTokens:    res.OutputTokens,
			TTFTMs:          res.TTFTMs,
			TotalMs:         res.TotalMs,
			Reason:          reason,
			RawSnippet:      truncateRunes(strings.TrimSpace(res.Text), 240),
		})
	}

	// 计算同组近 24h 历史思考 Token 中位数，用于发现隐性 reasoning_tokens 骤降
	var prevReasons []int
	for _, h := range hist {
		if h.Status != "error" && h.TotalReasoningTokens > 0 {
			prevReasons = append(prevReasons, h.TotalReasoningTokens)
		}
	}
	medianReason := medianInt(prevReasons)
	reasoningDrop := len(prevReasons) >= 3 && medianReason >= 120 && totalReasoning > 0 && float64(totalReasoning) < float64(medianReason)*0.35

	status := "healthy"
	summary := fmt.Sprintf("满血通过 · 动态 4 维得分 %d/100", totalScore)

	switch {
	case errorCount == len(cases):
		status = "error"
		summary = "全部探针调用失败，请检查该分组账号连通性或额度"
	case modelMismatch:
		status = "suspected_downgrade"
		summary = fmt.Sprintf("上游响应模型名疑似降级（请求 %s / 返回 %s），得分 %d/100", cfg.Model, responseModel, totalScore)
	case totalScore < cfg.AlertScore:
		status = "suspected_downgrade"
		summary = fmt.Sprintf("高危疑似降智 · 动态测试仅得 %d/100（低于告警阈值 %d）", totalScore, cfg.AlertScore)
	case totalScore < cfg.WarnScore || reasoningDrop:
		status = "degraded"
		if reasoningDrop {
			summary = fmt.Sprintf("思考深度骤降（%d vs 基线中位 %d tokens），当前得分 %d/100", totalReasoning, medianReason, totalScore)
		} else {
			summary = fmt.Sprintf("轻度波动 · 动态得分 %d/100（低于满血阈值 %d）", totalScore, cfg.WarnScore)
		}
	}

	var avgTTFT int64
	if ttftCount > 0 {
		avgTTFT = ttftSum / ttftCount
	}

	return GPTDegradeGroupRun{
		RunID:                 runID,
		GroupID:               groupID,
		GroupName:             groupName,
		AccountID:             acc.ID,
		AccountName:           acc.Name,
		Model:                 cfg.Model,
		ResponseModel:         responseModel,
		Score:                 totalScore,
		Status:                status,
		Summary:               summary,
		TotalReasoningTokens:  totalReasoning,
		AvgTTFTMs:             avgTTFT,
		TotalDurationMs:       totalDuration,
		ReasoningDropDetected: reasoningDrop,
		ModelMismatch:         modelMismatch,
		CheckedAt:             checkedAt,
		Checks:                checks,
	}
}

// buildDynamicGPTDegradeSuite 每次使用加密级随机数生成全新 4 维防背题探针（满分 100）。
func buildDynamicGPTDegradeSuite() []dynamicProbeCase {
	return []dynamicProbeCase{
		buildLogicConstraintProbe(),
		buildMultiStepMathProbe(),
		buildCodeTraceProbe(),
		buildStrictJSONProtocolProbe(),
	}
}

// 1. 动态多条件逻辑推理约束（30 分）
// 每次随机抽 4 个不重复人名与顺序，给出 4 条相对顺序/位置约束，唯一解由程序直接确定。
func buildLogicConstraintProbe() dynamicProbeCase {
	pool := []string{"Nora", "Liam", "Maya", "Owen", "Iris", "Hugo", "Vera", "Caleb", "Sora", "Milo"}
	names := pickShuffled(pool, 4) // names[0]=1楼, names[1]=2楼, names[2]=3楼, names[3]=4楼
	askFloor := 1 + randInt(4)     // 随机提问 1~4 楼是谁
	expected := names[askFloor-1]
	nonce := gptDegradeRandomHex(3)

	prompt := fmt.Sprintf(
		"[Probe-%s] Four engineers (%s, %s, %s, %s) work on distinct floors 1, 2, 3, and 4 (1 is lowest, 4 is highest).\n"+
			"Clues:\n"+
			"1. %s is strictly above %s, and there is exactly one floor between %s and %s.\n"+
			"2. %s is directly above %s (adjacent floor, higher by 1).\n"+
			"3. %s is neither on floor 1 nor on floor 4.\n"+
			"4. %s is on floor %d.\n"+
			"Who is on floor %d? Reply with the final line strictly formatted as: ANSWER: <Name>",
		nonce,
		names[2], names[0], names[3], names[1], // 故意打乱枚举顺序
		names[2], names[0], names[2], names[0], // 3楼与1楼隔1层且3>1
		names[3], names[2],                     // 4楼紧邻3楼上方 -> 强制确定 1=names[0], 3=names[2], 4=names[3], 2=names[1]
		names[1],                               // 2楼不在1也不在4
		names[0], 1,                            // 锚定1楼避免歧义
		askFloor,
	)

	return dynamicProbeCase{
		Key:      "logic",
		Title:    "动态逻辑约束推理",
		Weight:   30,
		Prompt:   prompt,
		Expected: expected,
		Eval: func(resp *OpenAIDiagnosticResult) (int, bool, string, string) {
			ans := extractAnswerTag(resp.Text)
			if strings.EqualFold(ans, expected) {
				return 30, true, ans, "推理链路唯一解完全命中"
			}
			// 兜底：若回答未严格带 ANSWER: 前缀但尾行明确命中唯一名字，给部分分以区分彻底降智
			if strings.Contains(strings.ToLower(lastNonEmptyLine(resp.Text)), strings.ToLower(expected)) {
				return 18, false, lastNonEmptyLine(resp.Text), "答案正确但未遵守 ANSWER: 格式要求"
			}
			return 0, false, ans, fmt.Sprintf("期望 %s，实得 %s", expected, ans)
		},
	}
}

// 2. 动态多步精确算术与取模验算（25 分）
func buildMultiStepMathProbe() dynamicProbeCase {
	a := 137 + randInt(410)
	b := 29 + randInt(67)
	c := 83 + randInt(290)
	d := 19 + randInt(53)
	e := 111 + randInt(370)
	m := 97 + randInt(79) // 避开 10/100 等整十陷阱

	val := (a*b + c*d - e) % m
	if val < 0 {
		val += m
	}
	expected := strconv.Itoa(val)
	nonce := gptDegradeRandomHex(3)

	prompt := fmt.Sprintf(
		"[Probe-%s] Compute the exact integer value of ((%d * %d) + (%d * %d) - %d) mod %d.\n"+
			"Verify each intermediate step carefully. End your response with a single line strictly formatted as:\nANSWER: <integer>",
		nonce, a, b, c, d, e, m,
	)

	return dynamicProbeCase{
		Key:      "math",
		Title:    "动态多步算术精度",
		Weight:   25,
		Prompt:   prompt,
		Expected: expected,
		Eval: func(resp *OpenAIDiagnosticResult) (int, bool, string, string) {
			ans := extractIntegerAnswer(resp.Text)
			if ans == expected {
				return 25, true, ans, "多步精确算术零误差"
			}
			return 0, false, ans, fmt.Sprintf("计算偏差：期望 %s，实得 %s", expected, ans)
		},
	}
}

// 3. 动态边界代码执行追踪（25 分）
func buildCodeTraceProbe() dynamicProbeCase {
	arr := make([]int, 6)
	for i := range arr {
		arr[i] = 3 + randInt(19)
	}
	pivot := 9 + randInt(7)
	mul := 2 + randInt(3)
	nonce := gptDegradeRandomHex(3)

	// Go 确定性等价执行器计算唯一真值
	acc := 0
	for idx, v := range arr {
		if (idx+v)%2 == 0 {
			acc += v * mul
		} else if v > pivot {
			acc -= (v - pivot)
		} else {
			acc += idx + 1
		}
	}
	expected := strconv.Itoa(acc)

	arrParts := make([]string, len(arr))
	for i, v := range arr {
		arrParts[i] = strconv.Itoa(v)
	}
	prompt := fmt.Sprintf(
		"[Probe-%s] Trace the following Python function carefully and compute the exact integer returned:\n"+
			"```python\n"+
			"def run(nums):\n"+
			"    acc = 0\n"+
			"    for idx, v in enumerate(nums):\n"+
			"        if (idx + v) %% 2 == 0:\n"+
			"            acc += v * %d\n"+
			"        elif v > %d:\n"+
			"            acc -= (v - %d)\n"+
			"        else:\n"+
			"            acc += idx + 1\n"+
			"    return acc\n"+
			"print(run([%s]))\n"+
			"```\n"+
			"End with a single line strictly formatted as: ANSWER: <integer>",
		nonce, mul, pivot, pivot, strings.Join(arrParts, ", "),
	)

	return dynamicProbeCase{
		Key:      "code",
		Title:    "动态代码执行追踪",
		Weight:   25,
		Prompt:   prompt,
		Expected: expected,
		Eval: func(resp *OpenAIDiagnosticResult) (int, bool, string, string) {
			ans := extractIntegerAnswer(resp.Text)
			if ans == expected {
				return 25, true, ans, "分支条件与状态累积追踪完全准确"
			}
			return 0, false, ans, fmt.Sprintf("代码追踪错误：期望 %s，实得 %s", expected, ans)
		},
	}
}

// 4. 动态严格 JSON Schema + 反围栏指令遵循（20 分）
func buildStrictJSONProtocolProbe() dynamicProbeCase {
	nonce := strings.ToUpper(gptDegradeRandomHex(3))
	w1 := pickOne([]string{"quartz", "velvet", "cobalt", "cipher", "beacon", "zenith"})
	w2 := pickOne([]string{"matrix", "aurora", "harbor", "vector", "prism", "kernel"})
	n1 := 12 + randInt(35)
	n2 := 15 + randInt(40)
	n3 := 11 + randInt(29)

	expectedSum := n1 + n2 + n3
	expectedTotalChars := len(w1) + len(w2)
	expectedSummary := fmt.Sprintf("nonce=%s,sum=%d,chars=%d", nonce, expectedSum, expectedTotalChars)

	prompt := fmt.Sprintf(
		"Output ONLY a single valid raw JSON object with NO markdown code fences, NO backticks, and NO extra text before or after.\n"+
			"Required keys and exact values:\n"+
			"- \"nonce\": \"%s\"\n"+
			"- \"reversed\": [%d, %d, %d] (the reverse of [%d, %d, %d])\n"+
			"- \"sum\": integer sum of [%d, %d, %d]\n"+
			"- \"char_count\": exact combined letter count of \"%s\" and \"%s\" (without spaces)\n",
		nonce, n3, n2, n1, n1, n2, n3, n1, n2, n3, w1, w2,
	)

	return dynamicProbeCase{
		Key:      "protocol",
		Title:    "严格 JSON 与指令遵循",
		Weight:   20,
		Prompt:   prompt,
		Expected: expectedSummary,
		Eval: func(resp *OpenAIDiagnosticResult) (int, bool, string, string) {
			trimmed := strings.TrimSpace(resp.Text)
			hasFence := strings.Contains(trimmed, "```")
			clean := stripMarkdownJSONFence(trimmed)

			var obj struct {
				Nonce     string `json:"nonce"`
				Reversed  []int  `json:"reversed"`
				Sum       int    `json:"sum"`
				CharCount int    `json:"char_count"`
			}
			if err := json.Unmarshal([]byte(clean), &obj); err != nil {
				return 0, false, truncateRunes(trimmed, 80), "未返回合法 JSON 对象"
			}

			score := 0
			var issues []string
			if obj.Nonce == nonce {
				score += 5
			} else {
				issues = append(issues, "nonce不符")
			}
			if len(obj.Reversed) == 3 && obj.Reversed[0] == n3 && obj.Reversed[1] == n2 && obj.Reversed[2] == n1 {
				score += 5
			} else {
				issues = append(issues, "reversed错误")
			}
			if obj.Sum == expectedSum && obj.CharCount == expectedTotalChars {
				score += 6
			} else {
				issues = append(issues, fmt.Sprintf("sum=%d/chars=%d", obj.Sum, obj.CharCount))
			}
			if !hasFence && strings.HasPrefix(trimmed, "{") && strings.HasSuffix(trimmed, "}") {
				score += 4
			} else {
				issues = append(issues, "违反禁止Markdown围栏/多余前后缀约束")
			}

			actual := fmt.Sprintf("nonce=%s,sum=%d,chars=%d", obj.Nonce, obj.Sum, obj.CharCount)
			if score == 20 {
				return 20, true, actual, "裸 JSON 与字段校验满分"
			}
			return score, score >= 16, actual, strings.Join(issues, "；")
		},
	}
}

var answerTagRe = regexp.MustCompile(`(?im)ANSWER\s*[:：]\s*([^\r\n]+)`)
var integerRe = regexp.MustCompile(`-?\d+`)

func extractAnswerTag(text string) string {
	matches := answerTagRe.FindAllStringSubmatch(text, -1)
	if len(matches) > 0 {
		val := strings.TrimSpace(matches[len(matches)-1][1])
		val = strings.Trim(val, " \t.`*\"'。.")
		return val
	}
	return lastNonEmptyLine(text)
}

func extractIntegerAnswer(text string) string {
	tag := extractAnswerTag(text)
	if m := integerRe.FindString(tag); m != "" {
		return m
	}
	all := integerRe.FindAllString(text, -1)
	if len(all) > 0 {
		return all[len(all)-1]
	}
	return ""
}

func lastNonEmptyLine(text string) string {
	lines := strings.Split(text, "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		if s := strings.TrimSpace(lines[i]); s != "" {
			return s
		}
	}
	return ""
}

func stripMarkdownJSONFence(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "```") {
		if idx := strings.Index(s, "\n"); idx >= 0 {
			s = s[idx+1:]
		}
		if end := strings.LastIndex(s, "```"); end >= 0 {
			s = s[:end]
		}
	}
	start := strings.Index(s, "{")
	end := strings.LastIndex(s, "}")
	if start >= 0 && end > start {
		return strings.TrimSpace(s[start : end+1])
	}
	return strings.TrimSpace(s)
}

// isLikelyModelDowngradeName 检查上游返回的真实模型名是否与请求的旗舰 GPT 模型明显不匹配（例如请求 gpt-5* 却返回 gpt-4o-mini / gpt-3.5）。
func isLikelyModelDowngradeName(requested, responded string) bool {
	req := strings.ToLower(strings.TrimSpace(requested))
	res := strings.ToLower(strings.TrimSpace(responded))
	if req == "" || res == "" {
		return false
	}
	if strings.Contains(req, "mini") || strings.Contains(req, "nano") {
		return false
	}
	if strings.Contains(res, "gpt-3.5") || strings.Contains(res, "mini") || strings.Contains(res, "nano") {
		return true
	}
	return false
}

func randInt(n int) int {
	if n <= 1 {
		return 0
	}
	v, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		return int(time.Now().UnixNano() % int64(n))
	}
	return int(v.Int64())
}

func gptDegradeRandomHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func pickOne(items []string) string {
	return items[randInt(len(items))]
}

func pickShuffled(items []string, k int) []string {
	cp := append([]string(nil), items...)
	for i := len(cp) - 1; i > 0; i-- {
		j := randInt(i + 1)
		cp[i], cp[j] = cp[j], cp[i]
	}
	if k > len(cp) {
		k = len(cp)
	}
	return cp[:k]
}

func medianInt(nums []int) int {
	if len(nums) == 0 {
		return 0
	}
	cp := append([]int(nil), nums...)
	sort.Ints(cp)
	mid := len(cp) / 2
	if len(cp)%2 == 1 {
		return cp[mid]
	}
	return (cp[mid-1] + cp[mid]) / 2
}

func gptDegradeRound1(v float64) float64 {
	return float64(int(v*10+0.5)) / 10
}

func truncateRunes(s string, maxLen int) string {
	r := []rune(s)
	if len(r) <= maxLen {
		return s
	}
	return string(r[:maxLen]) + "…"
}

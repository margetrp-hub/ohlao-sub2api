package service

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeGPTDegradeGroupLister struct {
	groups []Group
}

func (f *fakeGPTDegradeGroupLister) GetAllGroupsByPlatform(_ context.Context, platform string) ([]Group, error) {
	if platform != PlatformOpenAI {
		return nil, nil
	}
	return f.groups, nil
}

type fakeGPTDegradeExecutor struct {
	mu        sync.Mutex
	accounts  map[int64][]Account
	responder func(acc *Account, modelID, prompt, effort string) (*OpenAIDiagnosticResult, error)
	calls     int
}

func (f *fakeGPTDegradeExecutor) ListSchedulableOpenAIAccountsByGroup(_ context.Context, groupID int64) ([]Account, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]Account(nil), f.accounts[groupID]...), nil
}

func (f *fakeGPTDegradeExecutor) RunOpenAIDiagnosticPrompt(_ context.Context, account *Account, modelID string, prompt string, reasoningEffort string) (*OpenAIDiagnosticResult, error) {
	f.mu.Lock()
	f.calls++
	fn := f.responder
	f.mu.Unlock()
	return fn(account, modelID, prompt, reasoningEffort)
}

// solveDynamicProbePrompt 按确定性算法解答 4 维动态题目，用于模拟“满血 GPT”完美作答。
func solveDynamicProbePrompt(prompt string) string {
	// 1. 逻辑推理题：解析 4 条线索中的锚点与相对位置
	if strings.Contains(prompt, "work on distinct floors 1, 2, 3, and 4") {
		reClue1 := regexp.MustCompile(`1\.\s+([A-Za-z]+)\s+is strictly above\s+([A-Za-z]+)`)
		reClue2 := regexp.MustCompile(`2\.\s+([A-Za-z]+)\s+is directly above\s+([A-Za-z]+)`)
		reClue3 := regexp.MustCompile(`3\.\s+([A-Za-z]+)\s+is neither on floor 1 nor on floor 4`)
		reAsk := regexp.MustCompile(`Who is on floor (\d)\?`)
		m1 := reClue1.FindStringSubmatch(prompt)
		m2 := reClue2.FindStringSubmatch(prompt)
		m3 := reClue3.FindStringSubmatch(prompt)
		mAsk := reAsk.FindStringSubmatch(prompt)
		if len(m1) == 3 && len(m2) == 3 && len(m3) == 2 && len(mAsk) == 2 {
			floors := map[string]string{
				"1": m1[2],
				"2": m3[1],
				"3": m1[1],
				"4": m2[1],
			}
			return "ANSWER: " + floors[mAsk[1]]
		}
	}

	// 2. 多步精确算术题
	if strings.Contains(prompt, "Compute the exact integer value of") {
		reMath := regexp.MustCompile(`\(\((\d+) \* (\d+)\) \+ \((\d+) \* (\d+)\) - (\d+)\) mod (\d+)`)
		m := reMath.FindStringSubmatch(prompt)
		if len(m) == 7 {
			a, _ := strconv.Atoi(m[1])
			b, _ := strconv.Atoi(m[2])
			c, _ := strconv.Atoi(m[3])
			d, _ := strconv.Atoi(m[4])
			e, _ := strconv.Atoi(m[5])
			mod, _ := strconv.Atoi(m[6])
			val := (a*b + c*d - e) % mod
			if val < 0 {
				val += mod
			}
			return fmt.Sprintf("ANSWER: %d", val)
		}
	}

	// 3. Python 代码追踪题
	if strings.Contains(prompt, "def run(nums):") {
		reMul := regexp.MustCompile(`acc \+= v \* (\d+)`)
		rePivot := regexp.MustCompile(`elif v > (\d+):`)
		reArr := regexp.MustCompile(`print\(run\(\[([^\]]+)\]\)\)`)
		mm := reMul.FindStringSubmatch(prompt)
		mp := rePivot.FindStringSubmatch(prompt)
		ma := reArr.FindStringSubmatch(prompt)
		if len(mm) == 2 && len(mp) == 2 && len(ma) == 2 {
			mul, _ := strconv.Atoi(mm[1])
			pivot, _ := strconv.Atoi(mp[1])
			parts := strings.Split(ma[1], ",")
			acc := 0
			for idx, p := range parts {
				v, _ := strconv.Atoi(strings.TrimSpace(p))
				if (idx+v)%2 == 0 {
					acc += v * mul
				} else if v > pivot {
					acc -= (v - pivot)
				} else {
					acc += idx + 1
				}
			}
			return fmt.Sprintf("ANSWER: %d", acc)
		}
	}

	// 4. 严格裸 JSON 协议题
	if strings.Contains(prompt, "Output ONLY a single valid raw JSON object") {
		reNonce := regexp.MustCompile(`"nonce": "([^"]+)"`)
		reRev := regexp.MustCompile(`"reversed": \[(\d+), (\d+), (\d+)\]`)
		reChars := regexp.MustCompile(`combined letter count of "([^"]+)" and "([^"]+)"`)
		mn := reNonce.FindStringSubmatch(prompt)
		mr := reRev.FindStringSubmatch(prompt)
		mc := reChars.FindStringSubmatch(prompt)
		if len(mn) == 2 && len(mr) == 4 && len(mc) == 3 {
			r0, _ := strconv.Atoi(mr[1])
			r1, _ := strconv.Atoi(mr[2])
			r2, _ := strconv.Atoi(mr[3])
			raw, _ := json.Marshal(map[string]any{
				"nonce":      mn[1],
				"reversed":   []int{r0, r1, r2},
				"sum":        r0 + r1 + r2,
				"char_count": len(mc[1]) + len(mc[2]),
			})
			return string(raw)
		}
	}
	return ""
}

func TestGPTDegradeDynamicSuiteAntiMemorization(t *testing.T) {
	s1 := buildDynamicGPTDegradeSuite()
	s2 := buildDynamicGPTDegradeSuite()
	if len(s1) != 4 || len(s2) != 4 {
		t.Fatalf("expected 4 probes, got %d / %d", len(s1), len(s2))
	}
	totalWeight := 0
	identicalPrompts := 0
	for i := range s1 {
		totalWeight += s1[i].Weight
		if s1[i].Prompt == s2[i].Prompt {
			identicalPrompts++
		}
		// 满分解答器必须 100% 拿满每一题
		ans := solveDynamicProbePrompt(s1[i].Prompt)
		score, passed, _, reason := s1[i].Eval(&OpenAIDiagnosticResult{Text: ans})
		if score != s1[i].Weight || !passed {
			t.Fatalf("probe %s failed perfect answer: score=%d/%d passed=%v reason=%s ans=%s",
				s1[i].Key, score, s1[i].Weight, passed, reason, ans)
		}
	}
	if totalWeight != 100 {
		t.Fatalf("expected total weight 100, got %d", totalWeight)
	}
	if identicalPrompts == len(s1) {
		t.Fatalf("expected crypto-random dynamic prompts to differ across runs")
	}
}

func TestGPTDegradeProbeServiceHealthyAndPersist(t *testing.T) {
	dir := t.TempDir()
	lister := &fakeGPTDegradeGroupLister{
		groups: []Group{
			{ID: 101, Name: "GPT-5.4 标准组", Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 1.0},
		},
	}
	exec := &fakeGPTDegradeExecutor{
		accounts: map[int64][]Account{
			101: {{ID: 11, Name: "openai-acc-1", Platform: PlatformOpenAI}},
		},
		responder: func(_ *Account, modelID, prompt, _ string) (*OpenAIDiagnosticResult, error) {
			return &OpenAIDiagnosticResult{
				Text:            solveDynamicProbePrompt(prompt),
				RequestedModel:  modelID,
				ResponseModel:   "gpt-5.4-2026-08-01",
				ReasoningTokens: 180,
				OutputTokens:    42,
				TTFTMs:          320,
				TotalMs:         980,
			}, nil
		},
	}

	svc := NewGPTDegradeProbeService(dir, lister, exec)
	defer svc.Stop()

	// 默认关闭（不对外、零后台消耗）
	if svc.GetConfig().Enabled {
		t.Fatalf("expected default config enabled=false")
	}
	if !svc.GetConfig().ShowInOps {
		t.Fatalf("expected default show_in_ops=true")
	}

	updated := svc.UpdateConfig(GPTDegradeConfig{
		Enabled:         true,
		ShowInOps:       false,
		IntervalMinutes: 30,
		Model:           "gpt-5.4",
		ReasoningEffort: "medium",
		WarnScore:       85,
		AlertScore:      60,
	})
	if !updated.Enabled || updated.ShowInOps || updated.IntervalMinutes != 30 {
		t.Fatalf("unexpected updated config: %+v", updated)
	}

	runs, err := svc.RunNow(context.Background(), 0)
	if err != nil {
		t.Fatalf("RunNow failed: %v", err)
	}
	if len(runs) != 1 {
		t.Fatalf("expected 1 group run, got %d", len(runs))
	}
	if runs[0].Score != 100 || runs[0].Status != "healthy" || runs[0].ModelMismatch || runs[0].ReasoningDropDetected {
		t.Fatalf("expected healthy 100 run, got %+v", runs[0])
	}

	// 验证磁盘原子持久化与重启恢复
	svc2 := NewGPTDegradeProbeService(dir, lister, exec)
	defer svc2.Stop()
	ov, err := svc2.GetOverview(context.Background())
	if err != nil {
		t.Fatalf("GetOverview failed: %v", err)
	}
	if !ov.Config.Enabled || ov.Config.ShowInOps || ov.Summary.HealthyGroups != 1 || ov.Summary.AvgScore != 100 {
		t.Fatalf("unexpected reloaded overview: cfg=%+v summary=%+v", ov.Config, ov.Summary)
	}
}

func TestGPTDegradeDetectsDowngradeModelAndReasoningDrop(t *testing.T) {
	dir := t.TempDir()
	lister := &fakeGPTDegradeGroupLister{
		groups: []Group{
			{ID: 201, Name: "GPT-5.4 低价组", Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 0.5},
		},
	}

	reasoningTokens := 220
	responseModel := "gpt-5.4"
	answerCorrectly := true

	exec := &fakeGPTDegradeExecutor{
		accounts: map[int64][]Account{
			201: {{ID: 21, Name: "acc-21", Platform: PlatformOpenAI}},
		},
		responder: func(_ *Account, modelID, prompt, _ string) (*OpenAIDiagnosticResult, error) {
			text := "ANSWER: WRONG"
			if answerCorrectly {
				text = solveDynamicProbePrompt(prompt)
			}
			return &OpenAIDiagnosticResult{
				Text:            text,
				RequestedModel:  modelID,
				ResponseModel:   responseModel,
				ReasoningTokens: reasoningTokens,
				OutputTokens:    40,
				TTFTMs:          210,
				TotalMs:         600,
			}, nil
		},
	}

	svc := NewGPTDegradeProbeService(dir, lister, exec)
	defer svc.Stop()

	// 先建立 3 次满血基线（total reasoning = 220 * 4 = 880）
	for i := 0; i < 3; i++ {
		if _, err := svc.RunNow(context.Background(), 201); err != nil {
			t.Fatalf("baseline run %d failed: %v", i, err)
		}
	}

	// 第 4 次：分数虽仍满分，但思考深度骤降到 20 * 4 = 80（< 880 * 0.35）-> 触发 degraded
	reasoningTokens = 20
	runs, err := svc.RunNow(context.Background(), 201)
	if err != nil {
		t.Fatalf("reasoning drop run failed: %v", err)
	}
	if !runs[0].ReasoningDropDetected || runs[0].Status != "degraded" {
		t.Fatalf("expected reasoning drop degraded, got %+v", runs[0])
	}

	// 第 5 次：上游偷偷返回 gpt-4o-mini -> 触发 suspected_downgrade
	reasoningTokens = 150
	responseModel = "gpt-4o-mini-2024-07-18"
	runs, err = svc.RunNow(context.Background(), 201)
	if err != nil {
		t.Fatalf("model mismatch run failed: %v", err)
	}
	if !runs[0].ModelMismatch || runs[0].Status != "suspected_downgrade" {
		t.Fatalf("expected model mismatch suspected_downgrade, got %+v", runs[0])
	}

	// 第 6 次：模型名一致但全部胡乱作答 -> 得分 0，触发 suspected_downgrade
	responseModel = "gpt-5.4"
	answerCorrectly = false
	runs, err = svc.RunNow(context.Background(), 201)
	if err != nil {
		t.Fatalf("bad answer run failed: %v", err)
	}
	if runs[0].Score != 0 || runs[0].Status != "suspected_downgrade" {
		t.Fatalf("expected low score suspected_downgrade, got %+v", runs[0])
	}
}

func TestGPTDegradeStrictJSONMarkdownFencePenalty(t *testing.T) {
	probe := buildStrictJSONProtocolProbe()
	perfect := solveDynamicProbePrompt(probe.Prompt)
	fenced := "```json\n" + perfect + "\n```"

	score, passed, _, reason := probe.Eval(&OpenAIDiagnosticResult{Text: fenced})
	if score != 16 || !passed || !strings.Contains(reason, "Markdown") {
		t.Fatalf("expected fence penalty score=16, got score=%d passed=%v reason=%s", score, passed, reason)
	}
}

func TestGPTDegradeRunNowConcurrentGuard(t *testing.T) {
	dir := t.TempDir()
	lister := &fakeGPTDegradeGroupLister{
		groups: []Group{{ID: 301, Name: "Slow Group", Platform: PlatformOpenAI, Status: StatusActive}},
	}
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	exec := &fakeGPTDegradeExecutor{
		accounts: map[int64][]Account{301: {{ID: 31, Name: "acc-31", Platform: PlatformOpenAI}}},
		responder: func(_ *Account, modelID, prompt, _ string) (*OpenAIDiagnosticResult, error) {
			select {
			case started <- struct{}{}:
			default:
			}
			<-release
			return &OpenAIDiagnosticResult{
				Text:          solveDynamicProbePrompt(prompt),
				ResponseModel: modelID,
			}, nil
		},
	}

	svc := NewGPTDegradeProbeService(dir, lister, exec)
	defer svc.Stop()

	done := make(chan error, 1)
	go func() {
		_, err := svc.RunNow(context.Background(), 301)
		done <- err
	}()

	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for first run to start")
	}

	if _, err := svc.RunNow(context.Background(), 301); err == nil {
		t.Fatalf("expected concurrent RunNow to return conflict error")
	}

	close(release)
	if err := <-done; err != nil {
		t.Fatalf("first RunNow failed: %v", err)
	}
}

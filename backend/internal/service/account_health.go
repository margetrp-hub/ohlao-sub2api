package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
)

const SettingKeyAccountHealthSettings = "account_health_settings"
const accountHealthReasonPrefix = "health:"

var ErrAccountHealthConflict = errors.New("account cooldown changed or belongs to another controller; refresh before retrying")

// Enabled controls observation, independently of the opt-in write policy.
type AccountHealthSettings struct {
	Enabled         bool    `json:"enabled"`
	AutoIsolate     bool    `json:"auto_isolate"`
	WindowMinutes   int     `json:"window_minutes"`
	MinSamples      int     `json:"min_samples"`
	IsolateErrRate  float64 `json:"isolate_err_rate"`
	RecoverErrRate  float64 `json:"recover_err_rate"`
	CooldownMinutes int     `json:"cooldown_minutes"`
	IntervalSeconds int     `json:"interval_seconds"`
}

func DefaultAccountHealthSettings() AccountHealthSettings {
	return AccountHealthSettings{Enabled: true, AutoIsolate: false, WindowMinutes: 10,
		MinSamples: 10, IsolateErrRate: .5, RecoverErrRate: .2, CooldownMinutes: 30, IntervalSeconds: 60}
}

// Observation describes the sampled requests; State gives persisted scheduling
// restrictions priority. Neither claims that every model/route is usable.
type AccountHealthSnapshot struct {
	AccountID         int64      `json:"account_id"`
	Name              string     `json:"name"`
	Platform          string     `json:"platform"`
	Score             *int       `json:"score"`
	ErrRate           *float64   `json:"err_rate"`
	AvgLatencyMs      *int       `json:"avg_latency_ms,omitempty"`
	Total             int64      `json:"total"`
	Errors            int64      `json:"errors"`
	State             string     `json:"state"`
	Observation       string     `json:"observation_state"`
	ObservationReason string     `json:"observation_reason,omitempty"`
	BlockedReasons    []string   `json:"blocked_reasons"`
	Isolated          bool       `json:"isolated"`
	IsolateReason     string     `json:"isolate_reason,omitempty"`
	IsolatedUntil     *time.Time `json:"isolated_until,omitempty"`
	EvaluatedAt       time.Time  `json:"evaluated_at"`
	Stale             bool       `json:"stale"`
}

type AccountHealthReport struct {
	Items         []AccountHealthSnapshot `json:"items"`
	Count         int                     `json:"count"`
	LastAttemptAt *time.Time              `json:"last_attempt_at"`
	LastSuccessAt *time.Time              `json:"last_success_at"`
	Stale         bool                    `json:"stale"`
	Enabled       bool                    `json:"enabled"`
}

// Exact expected values prevent health recovery from clearing a newer cooldown.
type AccountHealthCooldown struct {
	Until  *time.Time
	Reason *string
}

// This optional capability avoids broadening AccountRepository for unrelated
// callers. Implementations must commit scheduler outbox changes with the CAS.
type AccountHealthAccountStore interface {
	SetHealthIsolation(context.Context, int64, AccountHealthCooldown, time.Time, string) (bool, error)
	ClearHealthIsolation(context.Context, int64, AccountHealthCooldown) (bool, error)
}

type accountHealthDB interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

type AccountHealthService struct {
	db                      accountHealthDB
	accountRepo             AccountHealthAccountStore
	settingRepo             SettingRepository
	mu                      sync.RWMutex
	snapshot                map[int64]AccountHealthSnapshot
	updated                 time.Time
	attempted               time.Time
	failed                  bool
	opsEnabled              bool
	telemetrySince          time.Time
	telemetrySettingVersion time.Time
	runMu                   sync.Mutex
	stopCh                  chan struct{}
	refreshCh               chan struct{}
	startOnce               sync.Once
	stopOnce                sync.Once
	wg                      sync.WaitGroup
}

func NewAccountHealthService(db accountHealthDB, accountRepo AccountHealthAccountStore, settingRepo SettingRepository) *AccountHealthService {
	return &AccountHealthService{db: db, accountRepo: accountRepo, settingRepo: settingRepo,
		opsEnabled: true, telemetrySince: time.Now(), snapshot: make(map[int64]AccountHealthSnapshot), stopCh: make(chan struct{}), refreshCh: make(chan struct{}, 1)}
}

func ProvideAccountHealthService(db *sql.DB, accountRepo AccountRepository, settingRepo SettingRepository, cfg *config.Config) *AccountHealthService {
	store, _ := accountRepo.(AccountHealthAccountStore)
	var queryDB accountHealthDB
	if db != nil {
		queryDB = db
	}
	svc := NewAccountHealthService(queryDB, store, settingRepo)
	svc.opsEnabled = cfg == nil || cfg.Ops.Enabled
	svc.Start()
	return svc
}

func (s *AccountHealthService) Start() {
	if s == nil || s.db == nil {
		return
	}
	s.startOnce.Do(func() {
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			for {
				select {
				case <-s.stopCh:
					return
				default:
				}
				s.runOnce()
				timer := time.NewTimer(time.Duration(s.currentSettings().IntervalSeconds) * time.Second)
				select {
				case <-timer.C:
				case <-s.refreshCh:
					timer.Stop()
				case <-s.stopCh:
					timer.Stop()
					return
				}
			}
		}()
	})
}

func (s *AccountHealthService) Stop() {
	if s == nil {
		return
	}
	s.stopOnce.Do(func() { close(s.stopCh) })
	s.wg.Wait()
}

func (s *AccountHealthService) requestRefresh() {
	select {
	case s.refreshCh <- struct{}{}:
	default:
	}
}

func (s *AccountHealthService) currentSettings() AccountHealthSettings {
	cfg := DefaultAccountHealthSettings()
	if s == nil || s.settingRepo == nil {
		return cfg
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	raw, err := s.settingRepo.GetValue(ctx, SettingKeyAccountHealthSettings)
	if err != nil {
		// A settings outage must never turn an opt-in policy on.
		return cfg
	}
	if strings.TrimSpace(raw) == "" {
		return cfg
	}
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		slog.Warn("account_health.bad_settings", "error", err)
		return DefaultAccountHealthSettings()
	}
	return normalizeAccountHealthSettings(cfg)
}

func normalizeAccountHealthSettings(in AccountHealthSettings) AccountHealthSettings {
	d := DefaultAccountHealthSettings()
	if in.WindowMinutes <= 0 {
		in.WindowMinutes = d.WindowMinutes
	}
	in.WindowMinutes = min(in.WindowMinutes, 1440)
	if in.MinSamples <= 0 {
		in.MinSamples = d.MinSamples
	}
	in.MinSamples = min(in.MinSamples, 100000)
	if math.IsNaN(in.IsolateErrRate) || in.IsolateErrRate <= 0 || in.IsolateErrRate > 1 {
		in.IsolateErrRate = d.IsolateErrRate
	}
	if math.IsNaN(in.RecoverErrRate) || in.RecoverErrRate < 0 || in.RecoverErrRate >= in.IsolateErrRate {
		in.RecoverErrRate = min(d.RecoverErrRate, in.IsolateErrRate/2)
	}
	if in.CooldownMinutes <= 0 {
		in.CooldownMinutes = d.CooldownMinutes
	}
	in.CooldownMinutes = min(in.CooldownMinutes, 1440)
	if in.IntervalSeconds < 10 {
		in.IntervalSeconds = d.IntervalSeconds
	}
	in.IntervalSeconds = min(in.IntervalSeconds, 3600)
	return in
}

func (s *AccountHealthService) GetSettings(context.Context) AccountHealthSettings {
	return s.currentSettings()
}

func (s *AccountHealthService) UpdateSettings(ctx context.Context, in AccountHealthSettings) (AccountHealthSettings, error) {
	norm := normalizeAccountHealthSettings(in)
	if s == nil || s.settingRepo == nil {
		return norm, errors.New("account health settings unavailable")
	}
	// Once an update returns, no evaluation using the previous write policy can
	// still mutate an account. It also prevents an older snapshot replacing a
	// manual action's stale marker.
	s.runMu.Lock()
	defer s.runMu.Unlock()
	if norm.AutoIsolate && s.accountRepo == nil {
		return norm, errors.New("account health isolation unavailable")
	}
	raw, err := json.Marshal(norm)
	if err != nil {
		return norm, err
	}
	if err = s.settingRepo.Set(ctx, SettingKeyAccountHealthSettings, string(raw)); err == nil {
		s.requestRefresh()
	}
	return norm, err
}

func (s *AccountHealthService) Report() AccountHealthReport {
	cfg := s.currentSettings()
	out := AccountHealthReport{Items: []AccountHealthSnapshot{}, Stale: true, Enabled: cfg.Enabled}
	if s == nil {
		return out
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	telemetryReason := s.telemetryObservationReason(ctx, cfg, time.Now())
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.attempted.IsZero() {
		v := s.attempted
		out.LastAttemptAt = &v
	}
	if !s.updated.IsZero() {
		v := s.updated
		out.LastSuccessAt = &v
	}
	out.Stale = !cfg.Enabled || telemetryReason != "" || s.failed || s.updated.IsZero() || time.Since(s.updated) > time.Duration(max(3*cfg.IntervalSeconds, 90))*time.Second
	for _, v := range s.snapshot {
		if telemetryReason != "" {
			invalidateHealthObservation(&v, telemetryReason)
		}
		v.Stale = v.Stale || out.Stale
		out.Items = append(out.Items, v)
	}
	sort.Slice(out.Items, func(i, j int) bool { return out.Items[i].AccountID < out.Items[j].AccountID })
	out.Count = len(out.Items)
	return out
}

func (s *AccountHealthService) Snapshot() []AccountHealthSnapshot { return s.Report().Items }

type accountHealthRow struct {
	id                                  int64
	name, platform, status, accountType string
	ok, err                             int64
	wsSamples                           int64
	avgMs                               sql.NullFloat64
	until, rateLimit, overload, expires sql.NullTime
	reason                              sql.NullString
	schedulable, autoPause              bool
	extra                               map[string]any
}

func (r accountHealthRow) cooldown() AccountHealthCooldown {
	v := AccountHealthCooldown{}
	if r.until.Valid {
		t := r.until.Time
		v.Until = &t
	}
	if r.reason.Valid {
		reason := r.reason.String
		v.Reason = &reason
	}
	return v
}

func (s *AccountHealthService) runOnce() {
	if s == nil || s.db == nil {
		return
	}
	s.runMu.Lock()
	defer s.runMu.Unlock()
	cfg := s.currentSettings()
	if !cfg.Enabled {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	now := time.Now()
	telemetryReason := s.telemetryObservationReason(ctx, cfg, now)
	rows, err := s.queryWindowStats(ctx, cfg.WindowMinutes)
	s.mu.Lock()
	s.attempted = now
	if err != nil {
		s.failed = true
	}
	s.mu.Unlock()
	if err != nil {
		slog.Warn("account_health.query_failed", "error", err)
		return
	}
	telemetryReason = s.telemetryObservationReason(ctx, cfg, time.Now())
	next := make(map[int64]AccountHealthSnapshot, len(rows))
	for _, r := range rows {
		snap := decideAccountHealth(r, cfg, now)
		if telemetryReason != "" {
			invalidateHealthObservation(&snap, telemetryReason)
		}
		if cfg.AutoIsolate && !snap.Stale && s.accountRepo != nil {
			if snap.Observation == "unhealthy" && len(snap.BlockedReasons) == 0 {
				until := now.Add(time.Duration(cfg.CooldownMinutes) * time.Minute)
				reason := accountHealthReasonPrefix + "auto err_rate=" + formatRate(*snap.ErrRate)
				changed, err := s.accountRepo.SetHealthIsolation(ctx, r.id, r.cooldown(), until, reason)
				if err != nil {
					slog.Warn("account_health.isolate_failed", "account_id", r.id, "error", err)
				}
				if changed {
					r.until = sql.NullTime{Time: until, Valid: true}
					r.reason = sql.NullString{String: reason, Valid: true}
				}
				if err != nil || !changed {
					snap.Stale = true
				}
			} else if r.isHealthIsolated(now) && strings.HasPrefix(r.reason.String, "health:auto ") && r.hasEnoughSamples(cfg) && snap.ErrRate != nil && *snap.ErrRate <= cfg.RecoverErrRate {
				changed, err := s.accountRepo.ClearHealthIsolation(ctx, r.id, r.cooldown())
				if err != nil {
					slog.Warn("account_health.recover_failed", "account_id", r.id, "error", err)
				}
				if changed {
					r.until = sql.NullTime{}
					r.reason = sql.NullString{}
				}
				if err != nil || !changed {
					snap.Stale = true
				}
			}
		}
		updated := decideAccountHealth(r, cfg, now)
		if telemetryReason != "" {
			invalidateHealthObservation(&updated, telemetryReason)
		}
		updated.Stale = snap.Stale
		next[r.id] = updated
	}
	s.mu.Lock()
	s.snapshot, s.updated = next, now
	s.failed = false
	for _, item := range next {
		if item.Stale {
			s.failed = true
			break
		}
	}
	s.mu.Unlock()
}

func (r accountHealthRow) isHealthIsolated(now time.Time) bool {
	return r.until.Valid && r.until.Time.After(now) && r.reason.Valid && strings.HasPrefix(r.reason.String, accountHealthReasonPrefix)
}

func (r accountHealthRow) hasEnoughSamples(cfg AccountHealthSettings) bool {
	return r.ok+r.err >= int64(cfg.MinSamples)
}

func decideAccountHealth(r accountHealthRow, cfg AccountHealthSettings, now time.Time) AccountHealthSnapshot {
	s := AccountHealthSnapshot{AccountID: r.id, Name: r.name, Platform: r.platform, Total: r.ok + r.err,
		Errors: r.err, Observation: "unknown", EvaluatedAt: now, BlockedReasons: []string{}}
	if s.Total > 0 {
		rate := float64(r.err) / float64(s.Total)
		s.ErrRate = &rate
		if r.hasEnoughSamples(cfg) {
			score := int(math.Round(100 * (1 - rate)))
			s.Score = &score
			s.Observation = "healthy"
			if rate >= cfg.IsolateErrRate {
				s.Observation = "unhealthy"
			} else if rate >= cfg.RecoverErrRate && rate > 0 {
				s.Observation = "degraded"
			}
		}
	}
	if r.avgMs.Valid {
		n := int(math.Round(r.avgMs.Float64))
		s.AvgLatencyMs = &n
	}
	if r.status != StatusActive {
		s.BlockedReasons = append(s.BlockedReasons, "account_status")
	}
	if !r.schedulable {
		s.BlockedReasons = append(s.BlockedReasons, "scheduling_disabled")
	}
	if r.autoPause && r.expires.Valid && !r.expires.Time.After(now) {
		s.BlockedReasons = append(s.BlockedReasons, "expired")
	}
	if r.rateLimit.Valid && r.rateLimit.Time.After(now) {
		s.BlockedReasons = append(s.BlockedReasons, "rate_limit")
	}
	if r.overload.Valid && r.overload.Time.After(now) {
		s.BlockedReasons = append(s.BlockedReasons, "overload")
	}
	account := &Account{Type: r.accountType, Extra: r.extra}
	if account.IsAPIKeyOrBedrock() && account.IsQuotaExceeded() {
		s.BlockedReasons = append(s.BlockedReasons, "quota")
	}
	if r.until.Valid && r.until.Time.After(now) {
		s.IsolateReason = r.reason.String
		u := r.until.Time
		s.IsolatedUntil = &u
		s.BlockedReasons = append(s.BlockedReasons, "cooldown")
	}
	s.Isolated = r.isHealthIsolated(now)
	s.State = s.Observation
	if len(s.BlockedReasons) > 0 {
		s.State = "restricted"
	}
	if s.Isolated {
		s.State = "isolated"
	}
	if r.wsSamples > 0 {
		invalidateHealthObservation(&s, "ws_outcome_unlinked")
	}
	return s
}

func invalidateHealthObservation(s *AccountHealthSnapshot, reason string) {
	if s.ObservationReason == "ws_outcome_unlinked" && reason == "telemetry_warming" {
		reason = s.ObservationReason
	}
	s.Observation, s.ObservationReason, s.Stale = "unknown", reason, true
	s.Score, s.ErrRate = nil, nil
	if len(s.BlockedReasons) == 0 {
		s.State = "unknown"
	}
}

// Coverage is intentionally conservative: each process starts with an empty
// observation window. A restart, observed monitoring outage, or settings update
// requires a full window before scoring resumes. The persisted setting timestamp
// detects off/on toggles between evaluations; no production schema is added.
func (s *AccountHealthService) telemetryObservationReason(ctx context.Context, cfg AccountHealthSettings, now time.Time) string {
	enabled := s.opsEnabled
	var version time.Time
	if enabled && s.settingRepo != nil {
		setting, err := s.settingRepo.Get(ctx, SettingKeyOpsMonitoringEnabled)
		if err != nil && !errors.Is(err, ErrSettingNotFound) {
			enabled = false
		}
		if setting != nil {
			enabled = enabled && parseOpsMonitoringEnabled(setting.Value)
			version = setting.UpdatedAt
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !enabled {
		s.telemetrySince = time.Time{}
		return "telemetry_disabled"
	}
	if s.telemetrySince.IsZero() || version.After(s.telemetrySettingVersion) {
		s.telemetrySince = now
	}
	s.telemetrySettingVersion = version
	if now.Sub(s.telemetrySince) < time.Duration(cfg.WindowMinutes)*time.Minute {
		return "telemetry_warming"
	}
	return ""
}

func formatRate(v float64) string {
	return strconv.FormatFloat(math.Round(v*1000)/10, 'f', 1, 64) + "%"
}

func (s *AccountHealthService) mutateIsolation(ctx context.Context, id int64, isolate bool) error {
	if s == nil || s.db == nil || s.accountRepo == nil {
		return errors.New("account health isolation unavailable")
	}
	s.runMu.Lock()
	defer s.runMu.Unlock()
	var until sql.NullTime
	var reason sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT temp_unschedulable_until, temp_unschedulable_reason FROM accounts WHERE id = $1 AND deleted_at IS NULL`, id).Scan(&until, &reason); err != nil {
		return err
	}
	expected := (accountHealthRow{until: until, reason: reason}).cooldown()
	var changed bool
	var err error
	if isolate {
		changed, err = s.accountRepo.SetHealthIsolation(ctx, id, expected, time.Now().Add(24*time.Hour), "health:manual")
	} else {
		changed, err = s.accountRepo.ClearHealthIsolation(ctx, id, expected)
	}
	if err != nil {
		return err
	}
	if !changed {
		return ErrAccountHealthConflict
	}
	// Do not present a pre-mutation snapshot as current while the refresh runs.
	s.mu.Lock()
	s.failed = true
	s.mu.Unlock()
	s.requestRefresh()
	return nil
}

func (s *AccountHealthService) Isolate(ctx context.Context, id int64) error {
	return s.mutateIsolation(ctx, id, true)
}
func (s *AccountHealthService) Resume(ctx context.Context, id int64) error {
	return s.mutateIsolation(ctx, id, false)
}

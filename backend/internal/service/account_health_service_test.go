package service

import (
	"context"
	"errors"
	sqlmock "github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
	"regexp"
	"testing"
	"time"
)

type stubHealthAccountStore struct {
	setCalls, clearCalls int
	expected             AccountHealthCooldown
	changed              bool
}

func (s *stubHealthAccountStore) SetHealthIsolation(_ context.Context, _ int64, expected AccountHealthCooldown, _ time.Time, _ string) (bool, error) {
	s.setCalls++
	s.expected = expected
	return s.changed, nil
}
func (s *stubHealthAccountStore) ClearHealthIsolation(_ context.Context, _ int64, expected AccountHealthCooldown) (bool, error) {
	s.clearCalls++
	s.expected = expected
	return s.changed, nil
}

type stubHealthSettingRepo struct {
	values  map[string]string
	updated time.Time
	getErr  error
}

func (s *stubHealthSettingRepo) Get(_ context.Context, key string) (*Setting, error) {
	return &Setting{Key: key, Value: s.values[key], UpdatedAt: s.updated}, s.getErr
}
func (s *stubHealthSettingRepo) GetValue(_ context.Context, key string) (string, error) {
	return s.values[key], nil
}
func (s *stubHealthSettingRepo) Set(_ context.Context, key, value string) error {
	if s.values == nil {
		s.values = map[string]string{}
	}
	s.values[key] = value
	return nil
}
func (*stubHealthSettingRepo) GetMultiple(context.Context, []string) (map[string]string, error) {
	return nil, nil
}
func (*stubHealthSettingRepo) SetMultiple(context.Context, map[string]string) error { return nil }
func (*stubHealthSettingRepo) GetAll(context.Context) (map[string]string, error)    { return nil, nil }
func (*stubHealthSettingRepo) Delete(context.Context, string) error                 { return nil }

var healthColumns = []string{"id", "name", "platform", "ok", "avg", "errors", "until", "reason", "status", "schedulable", "rate_limit", "overload", "expires", "auto_pause", "type", "extra", "ws_samples"}

func TestAccountHealthObservationRefreshesWithoutMutation(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	store := &stubHealthAccountStore{changed: true}
	svc := NewAccountHealthService(db, store, &stubHealthSettingRepo{})
	svc.telemetrySince = time.Now().Add(-time.Hour)
	mock.ExpectQuery(regexp.QuoteMeta(accountHealthWindowSQL)).WithArgs(10).WillReturnRows(sqlmock.NewRows(healthColumns).AddRow(1, "a", "openai", 0, nil, 20, nil, nil, "active", true, nil, nil, nil, false, "oauth", []byte(`{}`), 0))
	svc.runOnce()
	report := svc.Report()
	require.False(t, report.Stale)
	require.Equal(t, "unhealthy", report.Items[0].State)
	require.Zero(t, store.setCalls)
	require.Zero(t, store.clearCalls)
	require.NotNil(t, report.LastSuccessAt)
	mock.ExpectQuery(regexp.QuoteMeta(accountHealthWindowSQL)).WithArgs(10).WillReturnError(errors.New("database unavailable"))
	svc.runOnce()
	report = svc.Report()
	require.True(t, report.Stale)
	require.True(t, report.Items[0].Stale)
	require.Equal(t, int64(20), report.Items[0].Total)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAccountHealthManualMutationUsesFreshExpectedCooldown(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	until := time.Now().Add(time.Hour)
	store := &stubHealthAccountStore{changed: false}
	svc := NewAccountHealthService(db, store, nil)
	mock.ExpectQuery("SELECT temp_unschedulable_until, temp_unschedulable_reason").WithArgs(7).WillReturnRows(sqlmock.NewRows([]string{"until", "reason"}).AddRow(until, "health:auto err_rate=70.0%"))
	require.ErrorIs(t, svc.Resume(context.Background(), 7), ErrAccountHealthConflict)
	require.Equal(t, until, *store.expected.Until)
	require.Equal(t, "health:auto err_rate=70.0%", *store.expected.Reason)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAccountHealthSettingsWakeLoopAndKeepAutoIsolationOptIn(t *testing.T) {
	repo := &stubHealthSettingRepo{values: map[string]string{SettingKeyAccountHealthSettings: `{"enabled":true}`}}
	svc := NewAccountHealthService(nil, &stubHealthAccountStore{}, repo)
	require.False(t, svc.GetSettings(context.Background()).AutoIsolate)
	updated, err := svc.UpdateSettings(context.Background(), AccountHealthSettings{Enabled: true, IntervalSeconds: 10})
	require.NoError(t, err)
	require.False(t, updated.AutoIsolate)
	require.Equal(t, 10, svc.currentSettings().IntervalSeconds)
	select {
	case <-svc.refreshCh:
	default:
		t.Fatal("setting changes must interrupt the old interval")
	}
	svc.updated = time.Now().Add(-91 * time.Second)
	require.True(t, svc.Report().Stale)
}

type blockingHealthStore struct {
	stubHealthAccountStore
	entered chan struct{}
	release chan struct{}
}

func (s *blockingHealthStore) SetHealthIsolation(ctx context.Context, id int64, expected AccountHealthCooldown, until time.Time, reason string) (bool, error) {
	close(s.entered)
	<-s.release
	return s.stubHealthAccountStore.SetHealthIsolation(ctx, id, expected, until, reason)
}

func TestAccountHealthDisablingAutomaticPolicyWaitsForOldEvaluation(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	store := &blockingHealthStore{stubHealthAccountStore: stubHealthAccountStore{changed: true}, entered: make(chan struct{}), release: make(chan struct{})}
	repo := &stubHealthSettingRepo{values: map[string]string{SettingKeyAccountHealthSettings: `{"enabled":true,"auto_isolate":true}`}}
	svc := NewAccountHealthService(db, store, repo)
	svc.telemetrySince = time.Now().Add(-time.Hour)
	svc.failed = true
	svc.updated = time.Now()
	badRows := func() *sqlmock.Rows {
		return sqlmock.NewRows(healthColumns).AddRow(1, "a", "openai", 0, nil, 20, nil, nil, "active", true, nil, nil, nil, false, "oauth", []byte(`{}`), 0)
	}
	mock.ExpectQuery(regexp.QuoteMeta(accountHealthWindowSQL)).WithArgs(10).WillReturnRows(badRows())
	done := make(chan struct{})
	go func() { svc.runOnce(); close(done) }()
	<-store.entered
	require.True(t, svc.Report().Stale, "old observations stay stale until the replacement snapshot is committed")
	updated := make(chan error, 1)
	go func() {
		_, err := svc.UpdateSettings(context.Background(), DefaultAccountHealthSettings())
		updated <- err
	}()
	select {
	case err := <-updated:
		t.Fatalf("update returned while the old write policy was in flight: %v", err)
	case <-time.After(25 * time.Millisecond):
	}
	close(store.release)
	require.NoError(t, <-updated)
	<-done
	mock.ExpectQuery(regexp.QuoteMeta(accountHealthWindowSQL)).WithArgs(10).WillReturnRows(badRows())
	svc.runOnce()
	require.Equal(t, 1, store.setCalls, "no evaluation may write under the old policy after the update returns")
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAccountHealthTelemetryRequiresContinuousWindow(t *testing.T) {
	now := time.Now()
	repo := &stubHealthSettingRepo{values: map[string]string{SettingKeyOpsMonitoringEnabled: "true"}}
	svc := NewAccountHealthService(nil, nil, repo)
	cfg := DefaultAccountHealthSettings()
	require.Equal(t, "telemetry_warming", svc.telemetryObservationReason(context.Background(), cfg, now), "a restart does not prove previous coverage")
	svc.telemetrySince = now.Add(-time.Hour)
	require.Empty(t, svc.telemetryObservationReason(context.Background(), cfg, now))
	repo.values[SettingKeyOpsMonitoringEnabled] = "false"
	require.Equal(t, "telemetry_disabled", svc.telemetryObservationReason(context.Background(), cfg, now))
	repo.values[SettingKeyOpsMonitoringEnabled] = "true"
	repo.updated = now.Add(time.Second)
	require.Equal(t, "telemetry_warming", svc.telemetryObservationReason(context.Background(), cfg, now.Add(time.Second)))
	require.Empty(t, svc.telemetryObservationReason(context.Background(), cfg, now.Add(11*time.Minute)))
	// A quick off/on between polls still advances the persisted setting version.
	repo.updated = now.Add(12 * time.Minute)
	require.Equal(t, "telemetry_warming", svc.telemetryObservationReason(context.Background(), cfg, now.Add(12*time.Minute)))
	repo.getErr = errors.New("settings unavailable")
	require.Equal(t, "telemetry_disabled", svc.telemetryObservationReason(context.Background(), cfg, now.Add(13*time.Minute)))
	prod := ProvideAccountHealthService(nil, nil, nil, &config.Config{})
	require.Equal(t, "telemetry_disabled", prod.telemetryObservationReason(context.Background(), cfg, now))
}

func TestAccountHealthIncompleteEvidenceCannotMutate(t *testing.T) {
	for _, reason := range []string{"telemetry_disabled", "ws_outcome_unlinked"} {
		t.Run(reason, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			defer func() { _ = db.Close() }()
			store := &stubHealthAccountStore{changed: true}
			repo := &stubHealthSettingRepo{values: map[string]string{SettingKeyAccountHealthSettings: `{"enabled":true,"auto_isolate":true}`}}
			svc := NewAccountHealthService(db, store, repo)
			svc.telemetrySince = time.Now().Add(-time.Hour)
			wsSamples := 0
			if reason == "telemetry_disabled" {
				repo.values[SettingKeyOpsMonitoringEnabled] = "false"
			} else {
				wsSamples = 10
			}
			until := time.Now().Add(time.Hour)
			rows := sqlmock.NewRows(healthColumns).
				AddRow(1, "bad", "openai", 0, nil, 20, nil, nil, "active", true, nil, nil, nil, false, "oauth", []byte(`{}`), wsSamples).
				AddRow(2, "isolated", "openai", 20, 100, 0, until, "health:auto err_rate=80.0%", "active", true, nil, nil, nil, false, "oauth", []byte(`{}`), wsSamples)
			mock.ExpectQuery(regexp.QuoteMeta(accountHealthWindowSQL)).WithArgs(10).WillReturnRows(rows)
			svc.runOnce()
			report := svc.Report()
			require.True(t, report.Stale)
			require.Zero(t, store.setCalls)
			require.Zero(t, store.clearCalls)
			for _, item := range report.Items {
				require.Equal(t, "unknown", item.Observation)
				require.Equal(t, reason, item.ObservationReason)
				require.Nil(t, item.Score)
				require.Nil(t, item.ErrRate)
			}
			require.Equal(t, "isolated", report.Items[1].State, "real cooldown evidence remains visible")
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}

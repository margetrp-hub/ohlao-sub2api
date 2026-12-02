//go:build integration

package repository

import (
	"context"
	"database/sql"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func insertHealthTestAccount(t *testing.T, tx *sql.Tx, name string) int64 {
	t.Helper()
	var id int64
	require.NoError(t, tx.QueryRow(`INSERT INTO accounts (name, platform, type, status, schedulable) VALUES ($1, 'openai', 'oauth', 'active', true) RETURNING id`, name).Scan(&id))
	return id
}

func TestAccountHealthPostgresFinalOutcomes(t *testing.T) {
	tx := testTx(t)
	ctx := context.Background()
	accountID := insertHealthTestAccount(t, tx, "health-outcomes")
	emptyID := insertHealthTestAccount(t, tx, "health-empty")
	var userID, keyID int64
	require.NoError(t, tx.QueryRow(`INSERT INTO users (email, password_hash) VALUES ($1, 'fixture') RETURNING id`, fmt.Sprintf("health-%d@example.test", accountID)).Scan(&userID))
	require.NoError(t, tx.QueryRow(`INSERT INTO api_keys (user_id, key, name) VALUES ($1, $2, 'health-test') RETURNING id`, userID, fmt.Sprintf("health-fixture-%d", accountID)).Scan(&keyID))
	usage := func(request string, duration int) {
		t.Helper()
		_, err := tx.Exec(`INSERT INTO usage_logs (user_id, api_key_id, account_id, request_id, model, duration_ms) VALUES ($1,$2,$3,$4,'health-test',$5)`, userID, keyID, accountID, request, duration)
		require.NoError(t, err)
	}
	failure := func(request, client, owner, phase string, status int, business bool) {
		t.Helper()
		_, err := tx.Exec(`INSERT INTO ops_error_logs (account_id, api_key_id, request_id, client_request_id, error_owner, error_phase, error_type, status_code, is_business_limited) VALUES ($1,$2,$3,$4,$5,$6,'upstream_error',$7,$8)`, accountID, keyID, request, client, owner, phase, status, business)
		require.NoError(t, err)
	}
	// A recovered retry is recorded with final status 200 even when its upstream
	// attempt failed. It contributes one successful request, no failed sample.
	usage("local:recovered", 200)
	failure("recovered", "", "provider", "upstream", 200, false)
	// Partial output was billed, but the terminal SSE failed: one failure only.
	usage("local:partial", 500)
	failure("partial", "", "provider", "upstream", 502, false)
	failure("partial", "", "provider", "upstream", 502, false)
	// The billing request id uses the client prefix when a client id was present.
	usage("client:client-partial", 800)
	failure("trace-client", "client-partial", "provider", "upstream", 503, false)
	// Another user's same client id cannot cancel this account/key's success.
	usage("client:scoped", 100)
	_, err := tx.Exec(`INSERT INTO ops_error_logs (account_id, api_key_id, request_id, client_request_id, error_owner, error_phase, error_type, status_code) VALUES ($1,NULL,'other','scoped','provider','upstream','upstream_error',500)`, accountID)
	require.NoError(t, err)
	failure("client-bad", "", "client", "request", 400, false)
	failure("business", "", "provider", "upstream", 429, true)
	failure("gateway", "", "platform", "internal", 500, false)
	failure("policy", "", "provider", "upstream", 400, false)
	// Standalone upstream failure is a separate failed sample.
	failure("terminal", "", "provider", "account_auth", 503, false)

	svc := service.NewAccountHealthService(tx, nil, nil)
	svc.Start()
	defer svc.Stop()
	var report service.AccountHealthReport
	require.Eventually(t, func() bool { report = svc.Report(); return report.LastSuccessAt != nil }, 5*time.Second, 10*time.Millisecond)
	byID := map[int64]service.AccountHealthSnapshot{}
	for _, item := range report.Items {
		byID[item.AccountID] = item
	}
	observed := byID[accountID]
	require.Equal(t, int64(6), observed.Total, "2 successes + 4 distinct final failures")
	require.Equal(t, int64(4), observed.Errors)
	require.Equal(t, 150, *observed.AvgLatencyMs, "failed partial bills must not skew successful request duration")
	require.Equal(t, "unknown", observed.State, "six samples are below the default minimum")
	require.Nil(t, observed.Score)
	require.Equal(t, "unknown", byID[emptyID].State)
	require.Nil(t, byID[emptyID].ErrRate)
	var cooldown sql.NullTime
	require.NoError(t, tx.QueryRowContext(ctx, `SELECT temp_unschedulable_until FROM accounts WHERE id=$1`, accountID).Scan(&cooldown))
	require.False(t, cooldown.Valid, "observation cannot write isolation by default")
}

func TestAccountHealthPostgresCASAndOutbox(t *testing.T) {
	tx := testTx(t)
	ctx := context.Background()
	id := insertHealthTestAccount(t, tx, "health-cas")
	repo := newAccountRepositoryWithSQL(nil, tx, nil)
	until := time.Now().UTC().Add(time.Hour).Truncate(time.Microsecond)
	changed, err := repo.SetHealthIsolation(ctx, id, service.AccountHealthCooldown{}, until, "health:auto err_rate=80.0%")
	require.NoError(t, err)
	require.True(t, changed)
	var count int
	require.NoError(t, tx.QueryRow(`SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1`, id).Scan(&count))
	require.Equal(t, 1, count)
	previous := "health:auto err_rate=80.0%"
	expected := service.AccountHealthCooldown{Until: &until, Reason: &previous}
	// A different controller writes after the health snapshot was observed.
	_, err = tx.Exec(`UPDATE accounts SET temp_unschedulable_reason='refresh:failed' WHERE id=$1`, id)
	require.NoError(t, err)
	changed, err = repo.ClearHealthIsolation(ctx, id, expected)
	require.NoError(t, err)
	require.False(t, changed)
	foreign := "refresh:failed"
	changed, err = repo.SetHealthIsolation(ctx, id, service.AccountHealthCooldown{Until: &until, Reason: &foreign}, until.Add(time.Hour), "health:manual")
	require.NoError(t, err)
	require.False(t, changed)
	var actual string
	require.NoError(t, tx.QueryRow(`SELECT temp_unschedulable_reason FROM accounts WHERE id=$1`, id).Scan(&actual))
	require.Equal(t, foreign, actual)
	require.NoError(t, tx.QueryRow(`SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1`, id).Scan(&count))
	require.Equal(t, 1, count, "failed ownership CAS must not enqueue scheduler changes")
	// The same owner and exact timestamp can clear its own later cooldown.
	_, err = tx.Exec(`UPDATE accounts SET temp_unschedulable_reason=$1 WHERE id=$2`, previous, id)
	require.NoError(t, err)
	changed, err = repo.ClearHealthIsolation(ctx, id, expected)
	require.NoError(t, err)
	require.True(t, changed)
	require.NoError(t, tx.QueryRow(`SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1`, id).Scan(&count))
	require.Equal(t, 2, count)
}

func TestAccountHealthPostgresOutboxFailureRollsBackCooldown(t *testing.T) {
	tx := testTx(t)
	id := insertHealthTestAccount(t, tx, "health-atomic")
	// A savepoint lets us inspect state after the expected statement failure.
	_, err := tx.Exec(`SAVEPOINT health_mutation`)
	require.NoError(t, err)
	repo := newAccountRepositoryWithSQL(nil, &failAtomicSchedulerOutboxSQLExecutor{sqlExecutor: tx}, nil)
	changed, err := repo.SetHealthIsolation(context.Background(), id, service.AccountHealthCooldown{}, time.Now().Add(time.Hour), "health:manual")
	require.Error(t, err)
	require.False(t, changed)
	_, err = tx.Exec(`ROLLBACK TO SAVEPOINT health_mutation`)
	require.NoError(t, err)
	var until sql.NullTime
	var count int
	require.NoError(t, tx.QueryRow(`SELECT temp_unschedulable_until FROM accounts WHERE id=$1`, id).Scan(&until))
	require.False(t, until.Valid)
	require.NoError(t, tx.QueryRow(`SELECT COUNT(*) FROM scheduler_outbox WHERE account_id=$1`, id).Scan(&count))
	require.Zero(t, count)
}

func TestAccountHealthPostgresWSPartialBillsAreNotSuccessSamples(t *testing.T) {
	tx := testTx(t)
	legacyID := insertHealthTestAccount(t, tx, "health-ws-legacy")
	typedID := insertHealthTestAccount(t, tx, "health-ws-typed")
	var userID, keyID int64
	require.NoError(t, tx.QueryRow(`INSERT INTO users (email,password_hash) VALUES ($1,'fixture') RETURNING id`, fmt.Sprintf("health-ws-%d@example.test", legacyID)).Scan(&userID))
	require.NoError(t, tx.QueryRow(`INSERT INTO api_keys (user_id,key,name) VALUES ($1,$2,'health-ws') RETURNING id`, userID, fmt.Sprintf("health-ws-fixture-%d", legacyID)).Scan(&keyID))
	for _, id := range []int64{legacyID, typedID} {
		legacy, requestType := id == legacyID, 3
		if legacy {
			requestType = 0
		}
		for turn := 0; turn < 10; turn++ {
			_, err := tx.Exec(`INSERT INTO usage_logs (user_id,api_key_id,account_id,request_id,model,openai_ws_mode,request_type) VALUES ($1,$2,$3,$4,'health-ws',$5,$6)`, userID, keyID, id, fmt.Sprintf("resp_partial_%d_%d", id, turn), legacy, requestType)
			require.NoError(t, err)
		}
		// WS errors correlate to the ingress connection, not each billed response id.
		_, err := tx.Exec(`INSERT INTO ops_error_logs (account_id,api_key_id,request_id,error_owner,error_phase,error_type,status_code,request_type) VALUES ($1,$2,$3,'provider','upstream','upstream_error',502,3)`, id, keyID, fmt.Sprintf("ingress_%d", id))
		require.NoError(t, err)
	}
	svc := service.NewAccountHealthService(tx, nil, nil)
	svc.Start()
	defer svc.Stop()
	var report service.AccountHealthReport
	require.Eventually(t, func() bool { report = svc.Report(); return report.LastSuccessAt != nil }, 5*time.Second, 10*time.Millisecond)
	found := 0
	for _, item := range report.Items {
		if item.AccountID != legacyID && item.AccountID != typedID {
			continue
		}
		found++
		require.Equal(t, int64(1), item.Total, "ten partial WS bills must contribute zero success samples")
		require.Equal(t, int64(1), item.Errors)
		require.Equal(t, "ws_outcome_unlinked", item.ObservationReason)
		require.Equal(t, "unknown", item.Observation)
		require.True(t, item.Stale)
		require.Nil(t, item.Score)
		require.Nil(t, item.ErrRate)
	}
	require.Equal(t, 2, found, "both WS representations must be present in the report")
}

type healthSQLSettings struct {
	service.SettingRepository
	db *sql.DB
}

func (r healthSQLSettings) Get(ctx context.Context, key string) (*service.Setting, error) {
	v := &service.Setting{Key: key}
	err := r.db.QueryRowContext(ctx, `SELECT value,updated_at FROM settings WHERE key=$1`, key).Scan(&v.Value, &v.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, service.ErrSettingNotFound
	}
	return v, err
}
func (r healthSQLSettings) GetValue(ctx context.Context, key string) (string, error) {
	v, err := r.Get(ctx, key)
	if err != nil {
		return "", err
	}
	return v.Value, nil
}

func TestAccountHealthPostgresMonitoringGapInvalidatesSuccessOnlyWindow(t *testing.T) {
	tx := testTx(t)
	id := insertHealthTestAccount(t, tx, "health-telemetry")
	var userID, keyID int64
	require.NoError(t, tx.QueryRow(`INSERT INTO users (email,password_hash) VALUES ($1,'fixture') RETURNING id`, fmt.Sprintf("health-gap-%d@example.test", id)).Scan(&userID))
	require.NoError(t, tx.QueryRow(`INSERT INTO api_keys (user_id,key,name) VALUES ($1,$2,'health-gap') RETURNING id`, userID, fmt.Sprintf("health-gap-%d", id)).Scan(&keyID))
	_, err := tx.Exec(`INSERT INTO usage_logs (user_id,api_key_id,account_id,request_id,model) SELECT $1,$2,$3,'local:gap-'||n::text,'health-test' FROM generate_series(1,20) n`, userID, keyID, id)
	require.NoError(t, err)
	// Production reads settings through the connection pool. Keep that separate
	// from the fixture transaction: Report can read settings while the background
	// snapshot query still has an open cursor on the transaction's connection.
	var originalValue string
	var originalUpdatedAt time.Time
	err = integrationDB.QueryRow(`SELECT value,updated_at FROM settings WHERE key=$1`, service.SettingKeyOpsMonitoringEnabled).Scan(&originalValue, &originalUpdatedAt)
	originalExists := err != sql.ErrNoRows
	if originalExists {
		require.NoError(t, err)
	}
	t.Cleanup(func() {
		var restoreErr error
		if originalExists {
			_, restoreErr = integrationDB.Exec(`INSERT INTO settings (key,value,updated_at) VALUES ($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=EXCLUDED.updated_at`, service.SettingKeyOpsMonitoringEnabled, originalValue, originalUpdatedAt)
		} else {
			_, restoreErr = integrationDB.Exec(`DELETE FROM settings WHERE key=$1`, service.SettingKeyOpsMonitoringEnabled)
		}
		require.NoError(t, restoreErr)
	})
	_, err = integrationDB.Exec(`INSERT INTO settings (key,value,updated_at) VALUES ($1,'false',clock_timestamp()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=EXCLUDED.updated_at`, service.SettingKeyOpsMonitoringEnabled)
	require.NoError(t, err)
	svc := service.NewAccountHealthService(tx, newAccountRepositoryWithSQL(nil, tx, nil), healthSQLSettings{db: integrationDB})
	svc.Start()
	defer svc.Stop()
	var report service.AccountHealthReport
	require.Eventually(t, func() bool { report = svc.Report(); return report.LastSuccessAt != nil }, 5*time.Second, 10*time.Millisecond)
	find := func() service.AccountHealthSnapshot {
		for _, v := range report.Items {
			if v.AccountID == id {
				return v
			}
		}
		t.Fatal("account missing")
		return service.AccountHealthSnapshot{}
	}
	item := find()
	require.Equal(t, int64(20), item.Total)
	require.Equal(t, "telemetry_disabled", item.ObservationReason)
	require.Equal(t, "unknown", item.State)
	require.Nil(t, item.Score)
	require.Nil(t, item.ErrRate)
	_, err = integrationDB.Exec(`UPDATE settings SET value='true',updated_at=clock_timestamp() WHERE key=$1`, service.SettingKeyOpsMonitoringEnabled)
	require.NoError(t, err)
	report = svc.Report()
	item = find()
	require.Equal(t, "telemetry_warming", item.ObservationReason, "restoring logs does not repair missing historical failures")
	require.True(t, report.Stale)
	require.Nil(t, item.Score)
}

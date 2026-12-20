package service

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"sync"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// Explicit opt-in, isolated local database only. Never runs against a production
// DSN and never drops a schema it did not create.
func TestUnifiedPointsPostgres(t *testing.T) {
	dsn := os.Getenv("OHLAO_POINTS_TEST_DSN")
	if dsn == "" {
		t.Skip("isolated PostgreSQL DSN required")
	}
	require.Contains(t, dsn, "127.0.0.1:55465/points_test")
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	db.SetMaxOpenConns(12)
	ctx := context.Background()
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS users(id BIGINT PRIMARY KEY,status text NOT NULL DEFAULT 'active',subsite_id BIGINT,deleted_at timestamptz); CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY,value text,updated_at timestamptz DEFAULT now()); CREATE TABLE IF NOT EXISTS subsites(id BIGINT PRIMARY KEY,owner_user_id BIGINT,status text NOT NULL DEFAULT 'active',allow_game BOOLEAN NOT NULL DEFAULT true,game_enabled BOOLEAN NOT NULL DEFAULT true); CREATE TABLE IF NOT EXISTS user_points_consumption_accrual(user_id BIGINT PRIMARY KEY,pending_micros BIGINT NOT NULL DEFAULT 0,total_rewarded_points BIGINT NOT NULL DEFAULT 0,updated_at timestamptz DEFAULT now());`)
	require.NoError(t, err)
	raw, err := os.ReadFile("../../migrations/255_ohlao_points.sql")
	require.NoError(t, err)
	_, err = db.Exec(string(raw))
	require.NoError(t, err)
	_, err = db.Exec(`TRUNCATE user_points_binding_events,user_points_binding_codes,user_points_orders,user_points_checkins,user_points_entries,user_points_identities,user_points_accounts,users,settings CASCADE;INSERT INTO users(id) VALUES(1),(2),(3)`)
	require.NoError(t, err)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	s := NewUsageService(nil, nil, client, nil)
	_, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.ErrorIs(t, err, ErrPointsAccountRequired)
	a, _, err := s.UserPoints(ctx, 1, "register", 20, 0)
	require.NoError(t, err)
	require.Zero(t, a.Balance)
	var wg sync.WaitGroup
	awards := make(chan bool, 12)
	failures := make(chan error, 12)
	for n := 0; n < 12; n++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, awarded, e := s.UserPoints(ctx, 1, "checkin", 20, 0)
			awards <- awarded
			failures <- e
		}()
	}
	wg.Wait()
	close(awards)
	close(failures)
	count := 0
	for x := range awards {
		if x {
			count++
		}
	}
	for e := range failures {
		require.NoError(t, e)
	}
	require.Equal(t, 1, count)
	a, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 10, a.Balance)
	require.Len(t, a.Entries, 1)
	identity := PointsIdentity{"qq_official", "qq_official", "fixture-qq"}
	ext, _, err := s.ExternalPoints(ctx, identity, "register", 20, 0)
	require.NoError(t, err)
	_, awarded, err := s.ExternalPoints(ctx, identity, "checkin", 20, 0)
	require.NoError(t, err)
	require.True(t, awarded)
	// Also grant a non-checkin bonus on ext: same-day duplicate checkin must be dropped on merge,
	// while the distinct +10 bonus merges cleanly (10 main + 10 bonus = 20, not 30).
	_, err = db.Exec(`INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES('ext-bonus-1',$1,'manual_bonus',10,'ext-bonus-1','bonus')`, ext.AccountID)
	require.NoError(t, err)
	code, err := s.CreatePointsBindingCode(ctx, 1)
	require.NoError(t, err)
	require.NoError(t, s.BindPointsIdentity(ctx, code.Code, identity))
	require.NoError(t, s.BindPointsIdentity(ctx, code.Code, identity))
	a, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 20, a.Balance)
	require.Len(t, a.Entries, 2)
	extAfter, awarded, err := s.ExternalPoints(ctx, identity, "checkin", 20, 0)
	require.NoError(t, err)
	require.False(t, awarded)
	require.Equal(t, a.AccountID, extAfter.AccountID)
	var moved string
	require.NoError(t, db.QueryRow(`SELECT merged_into FROM user_points_accounts WHERE id=$1`, ext.AccountID).Scan(&moved))
	require.Equal(t, a.AccountID, moved)
	code2, err := s.CreatePointsBindingCode(ctx, 2)
	require.NoError(t, err)
	require.ErrorContains(t, s.BindPointsIdentity(ctx, code2.Code, identity), "IDENTITY_ALREADY_BOUND")
	order := PointsOrder{AccountID: a.AccountID, Source: "test", ExternalRef: "recoverable-1", Kind: "lottery", Points: 15, Note: "test reservation"}
	reserved, err := s.ReservePointsOrder(ctx, order)
	require.NoError(t, err)
	again, err := s.ReservePointsOrder(ctx, order)
	require.NoError(t, err)
	require.Equal(t, reserved.ID, again.ID)
	order.Points = 16
	_, err = s.ReservePointsOrder(ctx, order)
	require.ErrorContains(t, err, "points_idempotency_conflict")
	a, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 5, a.Balance)
	_, err = s.ResolvePointsOrder(ctx, reserved.ID, "refunded", "confirmed unfulfilled")
	require.NoError(t, err)
	_, err = s.ResolvePointsOrder(ctx, reserved.ID, "refunded", "replayed response")
	require.NoError(t, err)
	_, err = s.ResolvePointsOrder(ctx, reserved.ID, "committed", "too late")
	require.ErrorContains(t, err, "points_order_finalized")
	require.NoError(t, s.RevokePointsBinding(ctx, 2, identity))
	linked, err := s.ListPointsBindings(ctx, 1)
	require.NoError(t, err)
	require.Len(t, linked, 1)
	require.NoError(t, s.RevokePointsBinding(ctx, 1, identity))
	require.Error(t, s.BindPointsIdentity(ctx, code.Code, identity))
	a, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 20, a.Balance)
	fresh, _, err := s.ExternalPoints(ctx, identity, "register", 20, 0)
	require.NoError(t, err)
	require.Zero(t, fresh.Balance)
	_, awarded, err = s.ExternalPoints(ctx, identity, "checkin", 20, 0)
	require.NoError(t, err)
	require.False(t, awarded)
	code, err = s.CreatePointsBindingCode(ctx, 1)
	require.NoError(t, err)
	_, err = db.Exec(`UPDATE user_points_binding_codes SET expires_at=now()-interval '1 second'`)
	require.NoError(t, err)
	require.ErrorContains(t, s.BindPointsIdentity(ctx, code.Code, identity), "BINDING_CODE_EXPIRED")
	// Failure after inserting the day marker must roll back the marker as well.
	_, _, err = s.UserPoints(ctx, 3, "register", 20, 0)
	require.NoError(t, err)
	_, err = db.Exec(`CREATE OR REPLACE FUNCTION fail_points_test() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'injected points failure'; END$$; CREATE TRIGGER fail_points_test BEFORE INSERT ON user_points_entries FOR EACH ROW EXECUTE FUNCTION fail_points_test()`)
	require.NoError(t, err)
	_, _, err = s.UserPoints(ctx, 3, "checkin", 20, 0)
	require.ErrorContains(t, err, "injected points failure")
	_, err = db.Exec(`DROP TRIGGER fail_points_test ON user_points_entries;DROP FUNCTION fail_points_test()`)
	require.NoError(t, err)
	a, _, err = s.UserPoints(ctx, 3, "read", 20, 0)
	require.NoError(t, err)
	require.False(t, a.CheckedIn)
	require.Zero(t, a.Balance)
	_, awarded, err = s.UserPoints(ctx, 3, "checkin", 20, 0)
	require.NoError(t, err)
	require.True(t, awarded)
	_, _, err = s.UserPoints(ctx, 1, "unknown", 20, 0)
	require.Error(t, err)
	_, _, err = s.UserPoints(ctx, 1, "read", -1, 0)
	require.Error(t, err)
	other := PointsIdentity{"qq_official", "qq_official", "fixture-invite"}
	_, _, err = s.ExternalPoints(ctx, other, "register", 20, 0)
	require.NoError(t, err)
	for _, inviteCount := range []int64{2, 2, 1, 3} {
		require.NoError(t, s.CreditPointsInvite(ctx, other, "AB_12-xy", inviteCount, 100))
	}
	require.Error(t, s.CreditPointsInvite(ctx, other, "AB:bad", 3, 100))
	prior, _, err := s.ExternalPoints(ctx, other, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 300, prior.Balance)
	require.Len(t, prior.Entries, 2)
	debit, err := s.ReservePointsOrder(ctx, PointsOrder{AccountID: prior.AccountID, Source: "test", ExternalRef: "bind-pending", Kind: "redemption", Points: 30, Note: "pending delivery"})
	require.NoError(t, err)
	code2, err = s.CreatePointsBindingCode(ctx, 2)
	require.NoError(t, err)
	require.ErrorContains(t, s.BindPointsIdentity(ctx, code2.Code, other), "POINTS_PENDING_ORDERS")
	resolved, err := s.ResolvePointsOrder(ctx, debit.ID, "refunded", "delivery failed")
	require.NoError(t, err)
	require.Equal(t, prior.AccountID, resolved.AccountID)
	require.NoError(t, s.BindPointsIdentity(ctx, code2.Code, other))
	merged, _, err := s.UserPoints(ctx, 2, "read", 20, 0)
	require.NoError(t, err)
	require.EqualValues(t, 300, merged.Balance)
	detail, err := s.PointsManagement(ctx, "accounts/"+prior.AccountID, 25, 0, "", "", "")
	require.NoError(t, err)
	detailMap, ok := detail.(map[string]any)
	require.True(t, ok)
	require.Equal(t, merged.AccountID, detailMap["id"])
	require.Equal(t, "delivery failed", merged.Entries[0].Note)
	require.NoError(t, s.SavePointsPolicy(ctx, PointsPolicy{CheckInEnabled: false, CheckInPoints: 20}))
	_, _, err = s.UserPoints(ctx, 2, "checkin", 20, 0)
	require.ErrorContains(t, err, "checkin_disabled")
	require.Error(t, s.SavePointsPolicy(ctx, PointsPolicy{CheckInEnabled: true, CheckInPoints: 0}))
	require.NoError(t, s.SavePointsPolicy(ctx, PointsPolicy{CheckInEnabled: true, CheckInPoints: 20}))
	_, awarded, err = s.UserPoints(ctx, 2, "checkin", 20, 0)
	require.NoError(t, err)
	require.True(t, awarded)
	_, err = db.Exec(`UPDATE users SET status='disabled' WHERE id=1`)
	require.NoError(t, err)
	_, _, err = s.UserPoints(ctx, 1, "read", 20, 0)
	require.Error(t, err)
	require.False(t, strings.Contains(code.Code, " "))
}

package service

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestValidateLotteryPolicy_SupportsSubscriptionPassInPrizesAndRedeem(t *testing.T) {
	p := defaultLotteryPolicy()
	p.Prizes = append(p.Prizes, LotteryPrizeConfig{
		ID:            "pass-12h",
		Label:         "活动专属 12h",
		Detail:        "免余额畅用",
		Kind:          LotteryPrizeKindSubscriptionPass,
		GroupID:       136,
		DurationHours: 12,
		Weight:        10,
	})
	p.RedeemItems = append(p.RedeemItems, PointsRedeemItemConfig{
		ID:            "redeem-pass-24h",
		Label:         "20积分换24h",
		Detail:        "活动专属分组",
		Kind:          PointsRedeemKindSubscriptionPass,
		CostPoints:    20,
		GroupID:       136,
		DurationHours: 24,
	})
	require.NoError(t, validateLotteryPolicy(&p))
	require.Equal(t, 0.0, p.Prizes[len(p.Prizes)-1].Value)
	require.Equal(t, 0.0, p.RedeemItems[len(p.RedeemItems)-1].RewardUSD)
	require.Equal(t, PointsRedeemKindBalance, p.RedeemItems[0].Kind)

	// 缺失 group_id 必须拦截
	badPrize := p
	badPrize.Prizes = []LotteryPrizeConfig{{
		ID: "bad-pass", Label: "缺分组", Kind: LotteryPrizeKindSubscriptionPass, DurationHours: 12, Weight: 10,
	}}
	require.Error(t, validateLotteryPolicy(&badPrize))

	// 非法 duration_hours 必须拦截
	badRedeem := p
	badRedeem.RedeemItems = []PointsRedeemItemConfig{{
		ID: "bad-hrs", Label: "非法时长", Kind: PointsRedeemKindSubscriptionPass, CostPoints: 20, GroupID: 136, DurationHours: 0,
	}}
	require.Error(t, validateLotteryPolicy(&badRedeem))
}

func TestGrantSubscriptionPassTx_NewExtendResetAndSuspended(t *testing.T) {
	t.Run("creates new subscription when none exists", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

		exp := time.Now().Add(24 * time.Hour).UTC()
		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
		mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).
			WithArgs(int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
		mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).
			WithArgs(int64(7), int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}))
		mock.ExpectQuery(`INSERT INTO user_subscriptions`).
			WithArgs(int64(7), int64(136), 24, "积分直兑: +24小时").
			WillReturnRows(sqlmock.NewRows([]string{"expires_at"}).AddRow(exp))

		name, gotExp, err := grantSubscriptionPassTx(context.Background(), client, 7, 136, 24, "积分直兑: +24小时")
		require.NoError(t, err)
		require.Equal(t, "活动专属", name)
		require.Equal(t, exp, gotExp)
		require.NoError(t, mock.ExpectationsWereMet())
	})

	t.Run("stacks hours on active unexpired subscription", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

		curExp := time.Now().Add(5 * time.Hour).UTC()
		newExp := curExp.Add(12 * time.Hour)
		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
		mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).
			WithArgs(int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
		mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).
			WithArgs(int64(7), int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}).AddRow(int64(99), SubscriptionStatusActive, curExp, "首兑"))
		mock.ExpectQuery(`UPDATE user_subscriptions\s+SET expires_at = expires_at \+`).
			WithArgs(12, "首兑; 抽奖+12h", int64(99)).
			WillReturnRows(sqlmock.NewRows([]string{"expires_at"}).AddRow(newExp))

		_, gotExp, err := grantSubscriptionPassTx(context.Background(), client, 7, 136, 12, "抽奖+12h")
		require.NoError(t, err)
		require.Equal(t, newExp, gotExp)
		require.NoError(t, mock.ExpectationsWereMet())
	})

	t.Run("resets period usage and reactivates expired subscription", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

		expiredAt := time.Now().Add(-2 * time.Hour).UTC()
		newExp := time.Now().Add(24 * time.Hour).UTC()
		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
		mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).
			WithArgs(int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
		mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).
			WithArgs(int64(7), int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}).AddRow(int64(99), SubscriptionStatusExpired, expiredAt, "旧记录"))
		mock.ExpectQuery(`UPDATE user_subscriptions\s+SET starts_at = NOW\(\)`).
			WithArgs(24, "旧记录; 续兑+24h", int64(99)).
			WillReturnRows(sqlmock.NewRows([]string{"expires_at"}).AddRow(newExp))

		_, gotExp, err := grantSubscriptionPassTx(context.Background(), client, 7, 136, 24, "续兑+24h")
		require.NoError(t, err)
		require.Equal(t, newExp, gotExp)
		require.NoError(t, mock.ExpectationsWereMet())
	})

	t.Run("rejects suspended subscription and standard group", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
		mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).
			WithArgs(int64(173)).
			WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("普通分组", SubscriptionTypeStandard, StatusActive))

		_, _, err = grantSubscriptionPassTx(context.Background(), client, 7, 173, 12, "test")
		require.Error(t, err)
		require.Contains(t, err.Error(), "订阅制分组")

		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
		mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).
			WithArgs(int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
		mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).
			WithArgs(int64(7), int64(136)).
			WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}).AddRow(int64(99), SubscriptionStatusSuspended, time.Now().Add(time.Hour), ""))

		_, _, err = grantSubscriptionPassTx(context.Background(), client, 7, 136, 12, "test")
		require.Error(t, err)
		require.Contains(t, err.Error(), "暂停")
		require.NoError(t, mock.ExpectationsWereMet())
	})

	t.Run("rejects subsite user", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

		mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, int64(2)))

		_, _, err = grantSubscriptionPassTx(context.Background(), client, 7, 136, 12, "test")
		require.Error(t, err)
		require.Contains(t, err.Error(), "分站账号")
		require.NoError(t, mock.ExpectationsWereMet())
	})
}

type authCacheInvalidatorRecorder struct {
	userIDs []int64
}

func (r *authCacheInvalidatorRecorder) InvalidateAuthCacheByKey(context.Context, string) {}
func (r *authCacheInvalidatorRecorder) InvalidateAuthCacheByUserID(_ context.Context, userID int64) {
	r.userIDs = append(r.userIDs, userID)
}
func (r *authCacheInvalidatorRecorder) InvalidateAuthCacheByGroupID(context.Context, int64) {}

func TestRedeemPointsForBalance_SubscriptionPassAtomicAndInvalidatesCache(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

	authInvalidator := &authCacheInvalidatorRecorder{}
	svc := NewUsageService(nil, nil, client, authInvalidator)
	var invalidatedPairs [][2]int64
	svc.SetSubscriptionCacheInvalidator(func(_ context.Context, userID, groupID int64) {
		invalidatedPairs = append(invalidatedPairs, [2]int64{userID, groupID})
	})

	policy := defaultLotteryPolicy()
	policy.RedeemEnabled = true
	policy.RedeemDailyLimit = 3
	policy.RedeemItems = []PointsRedeemItemConfig{{
		ID:            "pass-24h",
		Label:         "20积分换24h",
		Detail:        "活动专属",
		Kind:          PointsRedeemKindSubscriptionPass,
		CostPoints:    20,
		GroupID:       136,
		DurationHours: 24,
	}}
	policyBytes, err := json.Marshal(policy)
	require.NoError(t, err)
	policyJSON := string(policyBytes)

	exp := time.Now().Add(24 * time.Hour).UTC()

	mock.ExpectBegin()
	mock.ExpectExec(`SELECT pg_advisory_xact_lock`).WithArgs(sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectExec(`SELECT pg_advisory_xact_lock`).WithArgs(sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(0, 0))
	// resolveEffectiveGameSubsiteTx
	mock.ExpectQuery(`SELECT subsite_id FROM users WHERE id=\$1 AND deleted_at IS NULL`).
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(nil))
	// readLotteryPolicyTx + enrich
	mock.ExpectQuery(`SELECT COALESCE\(\(SELECT value FROM settings WHERE key=\$1\),''\)`).
		WithArgs(SettingKeyLotteryPolicy).
		WillReturnRows(sqlmock.NewRows([]string{"val"}).AddRow(policyJSON))
	mock.ExpectQuery(`SELECT id, name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups`).
		WithArgs(sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id", "name", "sub_type", "status"}).AddRow(int64(136), "活动专属", SubscriptionTypeSubscription, StatusActive))
	// pointsUserAccount
	mock.ExpectExec(`INSERT INTO user_points_accounts`).WithArgs(sqlmock.AnyArg(), int64(7)).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct-7"))
	// settlePendingConsumptionPointsTx
	mock.ExpectQuery(`SELECT pending_micros FROM user_points_consumption_accrual`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"pending_micros"}))
	// todayCount
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_points_redemptions`).WithArgs(int64(7), sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"cnt"}).AddRow(0))
	// pointsBalance
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).WithArgs("acct-7").WillReturnRows(sqlmock.NewRows([]string{"bal"}).AddRow(int64(50)))
	// grantSubscriptionPassTx
	mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
	mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).WithArgs(int64(136)).WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
	mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).WithArgs(int64(7), int64(136)).WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}))
	mock.ExpectQuery(`INSERT INTO user_subscriptions`).WithArgs(int64(7), int64(136), 24, sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"expires_at"}).AddRow(exp))
	// debit points + insert redemption
	mock.ExpectExec(`INSERT INTO user_points_entries`).WithArgs(sqlmock.AnyArg(), "acct-7", int64(-20), sqlmock.AnyArg(), sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`INSERT INTO user_points_redemptions`).WithArgs(sqlmock.AnyArg(), int64(7), nil, "pass-24h", int64(20), PointsRedeemKindSubscriptionPass, int64(136), 24, exp, sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(1, 1))
	// new balance
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).WithArgs("acct-7").WillReturnRows(sqlmock.NewRows([]string{"bal"}).AddRow(int64(30)))
	// buildGameEngagementTx
	mock.ExpectQuery(`SELECT subsite_id FROM users WHERE id=\$1 AND deleted_at IS NULL`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(nil))
	mock.ExpectQuery(`SELECT COALESCE\(\(SELECT value FROM settings WHERE key=\$1\),''\)`).WithArgs(SettingKeyLotteryPolicy).WillReturnRows(sqlmock.NewRows([]string{"val"}).AddRow(policyJSON))
	mock.ExpectQuery(`SELECT id, name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"id", "name", "sub_type", "status"}).AddRow(int64(136), "活动专属", SubscriptionTypeSubscription, StatusActive))
	mock.ExpectQuery(`SELECT COALESCE\(\(SELECT value FROM settings WHERE key='ohlao_points_policy'\),''\)`).WillReturnRows(sqlmock.NewRows([]string{"val"}).AddRow(""))
	mock.ExpectQuery(`SELECT id FROM user_points_accounts`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct-7"))
	mock.ExpectQuery(`SELECT EXISTS\(SELECT 1 FROM user_points_checkins`).WithArgs("acct-7", sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(draw_count\),0\) FROM user_lottery_draws`).WithArgs(int64(7), sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"cnt"}).AddRow(0))
	mock.ExpectQuery(`SELECT to_regclass`).WithArgs("user_game_daily_quests").WillReturnRows(sqlmock.NewRows([]string{"reg"}).AddRow(nil))
	mock.ExpectQuery(`SELECT to_regclass`).WithArgs("user_game_kudos").WillReturnRows(sqlmock.NewRows([]string{"reg"}).AddRow(nil))
	mock.ExpectQuery(`SELECT to_regclass`).WithArgs("user_game_practice_scores").WillReturnRows(sqlmock.NewRows([]string{"reg"}).AddRow(nil))
	mock.ExpectQuery(`SELECT to_regclass`).WithArgs("user_points_redemptions").WillReturnRows(sqlmock.NewRows([]string{"reg"}).AddRow("user_points_redemptions"))
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_points_redemptions`).WithArgs(int64(7), sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"cnt"}).AddRow(1))
	mock.ExpectCommit()

	res, err := svc.RedeemPointsForBalance(context.Background(), 7, nil, "pass-24h")
	require.NoError(t, err)
	require.Equal(t, PointsRedeemKindSubscriptionPass, res.Kind)
	require.Equal(t, int64(136), res.GroupID)
	require.Equal(t, "活动专属", res.GroupName)
	require.Equal(t, 24, res.DurationHours)
	require.Equal(t, int64(30), res.Points)
	require.Equal(t, 0.0, res.RewardUSD)
	require.Equal(t, [][2]int64{{7, 136}}, invalidatedPairs)
	require.Equal(t, []int64{7}, authInvalidator.userIDs)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestDrawLottery_SubscriptionPassGrantsAndInvalidatesCache(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

	authInvalidator := &authCacheInvalidatorRecorder{}
	svc := NewUsageService(nil, nil, client, authInvalidator)
	var invalidatedPairs [][2]int64
	svc.SetSubscriptionCacheInvalidator(func(_ context.Context, userID, groupID int64) {
		invalidatedPairs = append(invalidatedPairs, [2]int64{userID, groupID})
	})

	policy := defaultLotteryPolicy()
	policy.Enabled = true
	policy.CostPoints = 20
	policy.FiveDrawCostPoints = 90
	policy.PityThreshold = 0
	policy.Prizes = []LotteryPrizeConfig{{
		ID:            "pass-12h",
		Label:         "活动专属 12h",
		Detail:        "免余额畅用",
		Kind:          LotteryPrizeKindSubscriptionPass,
		GroupID:       136,
		DurationHours: 12,
		Weight:        100,
	}}
	policyBytes, err := json.Marshal(policy)
	require.NoError(t, err)
	policyJSON := string(policyBytes)
	exp := time.Now().Add(12 * time.Hour).UTC()

	mock.ExpectBegin()
	mock.ExpectExec(`SELECT pg_advisory_xact_lock`).WithArgs(sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectExec(`SELECT pg_advisory_xact_lock`).WithArgs(sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(`SELECT subsite_id FROM users WHERE id=\$1 AND deleted_at IS NULL`).
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(nil))
	mock.ExpectQuery(`SELECT COALESCE\(\(SELECT value FROM settings WHERE key=\$1\),''\)`).
		WithArgs(SettingKeyLotteryPolicy).
		WillReturnRows(sqlmock.NewRows([]string{"val"}).AddRow(policyJSON))
	mock.ExpectQuery(`SELECT id, name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups`).
		WithArgs(sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id", "name", "sub_type", "status"}).AddRow(int64(136), "活动专属", SubscriptionTypeSubscription, StatusActive))
	mock.ExpectExec(`INSERT INTO user_points_accounts`).WithArgs(sqlmock.AnyArg(), int64(7)).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct-7"))
	mock.ExpectQuery(`SELECT pending_micros FROM user_points_consumption_accrual`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"pending_micros"}))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(draw_count\),0\) FROM user_lottery_draws`).WithArgs(int64(7), sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"cnt"}).AddRow(0))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).WithArgs("acct-7").WillReturnRows(sqlmock.NewRows([]string{"bal"}).AddRow(int64(100)))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(reward_usd\),0\)::float8 FROM user_lottery_draws`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"usd"}).AddRow(0.0))
	mock.ExpectQuery(`SELECT COALESCE\(elem->>'id',''\), COUNT\(\*\) FROM user_lottery_draws`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"id", "cnt"}))
	mock.ExpectQuery(`SELECT to_regclass`).WithArgs("user_points_redemptions").WillReturnRows(sqlmock.NewRows([]string{"reg"}).AddRow(nil))
	mock.ExpectQuery(`SELECT results_json FROM user_lottery_draws`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"results_json"}))
	// grantSubscriptionPassTx
	mock.ExpectQuery(`SELECT COALESCE\(status<>'active' OR deleted_at IS NOT NULL, false\), subsite_id FROM users WHERE id=\$1`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"disabled", "subsite_id"}).AddRow(false, nil))
	mock.ExpectQuery(`SELECT name, COALESCE\(subscription_type,''\), COALESCE\(status,''\) FROM groups WHERE id=\$1`).WithArgs(int64(136)).WillReturnRows(sqlmock.NewRows([]string{"name", "sub_type", "status"}).AddRow("活动专属", SubscriptionTypeSubscription, StatusActive))
	mock.ExpectQuery(`SELECT id, COALESCE\(status,''\), expires_at, COALESCE\(notes,''\) FROM user_subscriptions`).WithArgs(int64(7), int64(136)).WillReturnRows(sqlmock.NewRows([]string{"id", "status", "expires_at", "notes"}))
	mock.ExpectQuery(`INSERT INTO user_subscriptions`).WithArgs(int64(7), int64(136), 12, sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"expires_at"}).AddRow(exp))
	// debit points + record draw
	mock.ExpectExec(`INSERT INTO user_points_entries`).WithArgs(sqlmock.AnyArg(), "acct-7", int64(-20), sqlmock.AnyArg(), sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`INSERT INTO user_lottery_draws`).WithArgs(sqlmock.AnyArg(), int64(7), nil, 1, int64(20), 0.0, int64(0), sqlmock.AnyArg(), sqlmock.AnyArg()).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).WithArgs("acct-7").WillReturnRows(sqlmock.NewRows([]string{"bal"}).AddRow(int64(80)))
	mock.ExpectQuery(`SELECT pending_micros FROM user_points_consumption_accrual`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"pending_micros"}))
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_lottery_draws`).WithArgs(int64(7)).WillReturnRows(sqlmock.NewRows([]string{"cnt"}).AddRow(1))
	mock.ExpectQuery(`SELECT d\.id, d\.user_id`).WithArgs(int64(7), 10, 0).WillReturnRows(sqlmock.NewRows([]string{"id", "uid", "email", "subid", "dc", "cp", "ru", "rp", "rj", "day", "ca"}))
	mock.ExpectCommit()

	res, err := svc.DrawLottery(context.Background(), 7, nil, 1)
	require.NoError(t, err)
	require.Len(t, res.Results, 1)
	require.Equal(t, LotteryPrizeKindSubscriptionPass, res.Results[0].Kind)
	require.Equal(t, int64(136), res.Results[0].GroupID)
	require.Equal(t, "活动专属", res.Results[0].GroupName)
	require.Equal(t, 12, res.Results[0].DurationHours)
	require.Equal(t, "committed", res.Results[0].GrantStatus)
	require.Equal(t, [][2]int64{{7, 136}}, invalidatedPairs)
	require.Equal(t, []int64{7}, authInvalidator.userIDs)
	require.NoError(t, mock.ExpectationsWereMet())
}

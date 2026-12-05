package service

import (
	"context"
	"errors"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestClaimDailyQuestPointsTx_IdempotentRewardAndAlreadyDone(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

	// 首次领取：确保账户存在 + 成功插入任务记录 + 写入积分流水 + 读取余额
	mock.ExpectExec(`INSERT INTO user_points_accounts`).
		WithArgs(sqlmock.AnyArg(), int64(7)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts`).
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct-7"))
	mock.ExpectExec(`INSERT INTO user_game_daily_quests`).
		WithArgs(int64(7), "2026-12-05", QuestKeyPracticeClear, int64(8), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`INSERT INTO user_points_entries`).
		WithArgs(sqlmock.AnyArg(), "acct-7", int64(8), "quest:2026-12-05:practice_clear:7", sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).
		WithArgs("acct-7").
		WillReturnRows(sqlmock.NewRows([]string{"balance"}).AddRow(int64(108)))

	awarded, alreadyDone, bal, err := claimDailyQuestPointsTx(
		context.Background(), client, 7, "2026-12-05",
		QuestKeyPracticeClear, "摸鱼达标", 8, map[string]any{"score": 620},
	)
	require.NoError(t, err)
	require.Equal(t, int64(8), awarded)
	require.False(t, alreadyDone)
	require.Equal(t, int64(108), bal)

	// 二次领取：冲突忽略 -> awarded=0, alreadyDone=true，不写积分流水
	mock.ExpectExec(`INSERT INTO user_points_accounts`).
		WithArgs(sqlmock.AnyArg(), int64(7)).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts`).
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct-7"))
	mock.ExpectExec(`INSERT INTO user_game_daily_quests`).
		WithArgs(int64(7), "2026-12-05", QuestKeyPracticeClear, int64(8), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).
		WithArgs("acct-7").
		WillReturnRows(sqlmock.NewRows([]string{"balance"}).AddRow(int64(108)))

	awarded2, alreadyDone2, bal2, err := claimDailyQuestPointsTx(
		context.Background(), client, 7, "2026-12-05",
		QuestKeyPracticeClear, "摸鱼达标", 8, map[string]any{"score": 900},
	)
	require.NoError(t, err)
	require.Equal(t, int64(0), awarded2)
	require.True(t, alreadyDone2)
	require.Equal(t, int64(108), bal2)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestEngagementService_GuardsInvalidInputs(t *testing.T) {
	svc := &UsageService{}

	_, err := svc.SubmitPracticeScore(context.Background(), 7, nil, -1)
	require.Error(t, err)
	_, err = svc.SubmitPracticeScore(context.Background(), 7, nil, PracticeMaxScore+1)
	require.Error(t, err)

	_, err = svc.ClaimBossPokeEasterEgg(context.Background(), 7, nil, 5)
	require.Error(t, err)

	_, err = svc.SendStationKudos(context.Background(), 7, nil, 7)
	require.Error(t, err)
	_, err = svc.SendStationKudos(context.Background(), 7, nil, 0)
	require.Error(t, err)

	_, err = svc.RedeemPointsForBalance(context.Background(), 7, nil, "   ")
	require.Error(t, err)

	// 未登录拦阻
	_, err = svc.GetGameEngagement(context.Background(), 0, nil)
	require.Error(t, err)
	require.False(t, errors.Is(err, nil))
}

func TestValidateLotteryPolicy_RedeemDefaultsAndValidation(t *testing.T) {
	p := defaultLotteryPolicy()
	require.False(t, p.RedeemEnabled)
	require.Equal(t, 3, p.RedeemDailyLimit)
	require.Len(t, p.RedeemItems, 3)

	// 兼容旧配置 JSON（redeem_items 为空时自动补默认值）
	p.RedeemItems = nil
	p.RedeemDailyLimit = 0
	require.NoError(t, validateLotteryPolicy(&p))
	require.Equal(t, 3, p.RedeemDailyLimit)
	require.Len(t, p.RedeemItems, 3)

	// 重复 redeem item id 必须拦截
	bad := p
	bad.RedeemItems = []PointsRedeemItemConfig{
		{ID: "dup", Label: "A", CostPoints: 100, RewardUSD: 0.1},
		{ID: "dup", Label: "B", CostPoints: 200, RewardUSD: 0.2},
	}
	require.Error(t, validateLotteryPolicy(&bad))
}

package service

import (
	"context"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestValidateLotteryPolicy_GuardsInvalidBudgetsAndPrizes(t *testing.T) {
	p := defaultLotteryPolicy()
	require.NoError(t, validateLotteryPolicy(&p))

	// 余额金额越界必须拦截
	badBal := p
	badBal.Prizes = append([]LotteryPrizeConfig{}, p.Prizes...)
	badBal.Prizes[2].Value = 999
	require.Error(t, validateLotteryPolicy(&badBal))

	// 重复 ID 必须拦截
	dup := p
	dup.Prizes = []LotteryPrizeConfig{
		{ID: "dup", Label: "A", Kind: LotteryPrizeKindEmpty, Weight: 1},
		{ID: "dup", Label: "B", Kind: LotteryPrizeKindPoints, Value: 10, Weight: 1},
	}
	require.Error(t, validateLotteryPolicy(&dup))

	// 启用保底但全是谢谢参与必须拦截
	onlyEmpty := p
	onlyEmpty.Enabled = true
	onlyEmpty.PityThreshold = 5
	onlyEmpty.Prizes = []LotteryPrizeConfig{{ID: "t", Label: "谢谢参与", Kind: LotteryPrizeKindEmpty, Weight: 1}}
	require.Error(t, validateLotteryPolicy(&onlyEmpty))
}

func TestSettlePendingConsumptionPointsTx_CarriesRemainderAndCreditsEntries(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

	// 2,500,000 micros => 2 积分入账 + 500,000 micros 保留
	mock.ExpectQuery(`SELECT pending_micros FROM user_points_consumption_accrual WHERE user_id=\$1 FOR UPDATE`).
		WithArgs(int64(42)).
		WillReturnRows(sqlmock.NewRows([]string{"pending_micros"}).AddRow(int64(2_500_000)))
	mock.ExpectExec(`UPDATE user_points_consumption_accrual SET pending_micros=\$2, total_rewarded_points=total_rewarded_points\+\$3, updated_at=NOW\(\) WHERE user_id=\$1`).
		WithArgs(int64(42), int64(500_000), int64(2)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(`INSERT INTO user_points_entries`).
		WithArgs(sqlmock.AnyArg(), "acct-42", int64(2), sqlmock.AnyArg(), "API/创作消费自动返积分").
		WillReturnResult(sqlmock.NewResult(1, 1))

	award, rem, err := settlePendingConsumptionPointsTx(context.Background(), client, 42, "acct-42")
	require.NoError(t, err)
	require.Equal(t, int64(2), award)
	require.Equal(t, int64(500_000), rem)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestPickWeightedLotteryPrize_RespectsPool(t *testing.T) {
	pool := []LotteryPrizeConfig{
		{ID: "a", Kind: LotteryPrizeKindPoints, Weight: 10},
		{ID: "b", Kind: LotteryPrizeKindBalance, Weight: 20},
	}
	for i := 0; i < 20; i++ {
		got, err := pickWeightedLotteryPrize(pool)
		require.NoError(t, err)
		require.True(t, got.ID == "a" || got.ID == "b")
	}
}

type lotterySettingRepoStub struct {
	SettingRepository
	values map[string]string
}

func (s *lotterySettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	return s.values[key], nil
}

func TestEffectiveStudioAndGameEnabled_SubsiteRequiresPlatformAllow(t *testing.T) {
	repo := &lotterySettingRepoStub{values: map[string]string{
		SettingKeyStudioEnabled: "true",
		SettingKeyGameEnabled:   "true",
	}}
	svc := NewSettingService(repo, nil)

	// 主站默认开启
	require.True(t, EffectiveStudioEnabled(context.Background(), svc))
	require.True(t, EffectiveGameEnabled(context.Background(), svc))

	// 分站未获总站授权 -> false
	ctxNoAllow := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID: 1, Status: SubsiteStatusActive, AllowStudio: false, StudioEnabled: true, AllowGame: false, GameEnabled: true,
	})
	require.False(t, EffectiveStudioEnabled(ctxNoAllow, svc))
	require.False(t, EffectiveGameEnabled(ctxNoAllow, svc))

	// 分站已授权且分站开启 -> true
	ctxAllowed := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID: 1, Status: SubsiteStatusActive, AllowStudio: true, StudioEnabled: true, AllowGame: true, GameEnabled: true,
	})
	require.True(t, EffectiveStudioEnabled(ctxAllowed, svc))
	require.True(t, EffectiveGameEnabled(ctxAllowed, svc))

	// 总站强制关闭 -> 分站同步失效
	repo.values[SettingKeyStudioEnabled] = "false"
	require.False(t, EffectiveStudioEnabled(ctxAllowed, svc))

	// 验证 PointsIdentity 允许通用 bot_webhook
	id := PointsIdentity{Transport: "bot_webhook", Instance: "default", Subject: "12345"}
	require.True(t, id.valid())
	require.False(t, strings.Contains(id.Transport, " "))
}

package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestTransferCommissionToBalanceAtomic_SharedDailyLimit(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("SELECT subsite_id, frozen_commission, available_commission").
		WithArgs(int64(1)).
		WillReturnRows(sqlmock.NewRows([]string{
			"subsite_id", "frozen_commission", "available_commission",
			"total_earned", "total_withdrawn", "total_service_fees", "debt_balance", "updated_at",
		}).AddRow(int64(1), 0.0, 200.0, 200.0, 0.0, 0.0, 0.0, time.Now().UTC()))

	// 当日已通过 sub_user_transfer 转出 80，再转 30 到余额应触发日限额 100 拦截
	mock.ExpectQuery(`source_type IN \('transfer_to_balance', 'sub_user_transfer'\)`).
		WithArgs(int64(1)).
		WillReturnRows(sqlmock.NewRows([]string{"coalesce"}).AddRow(80.0))
	mock.ExpectRollback()

	_, _, err = repo.TransferCommissionToBalanceAtomic(context.Background(), 1, 10, 30.0, 100.0, "ref-1", "test")
	require.ErrorIs(t, err, service.ErrSubsiteDailyTransferLimit)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestRecordSubsiteRechargeStatsAtomic_IdempotentClaim(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}

	mock.ExpectBegin()
	// 第二次重放：ON CONFLICT DO NOTHING 不返回行
	mock.ExpectQuery("INSERT INTO subsite_order_stats_claims").
		WithArgs(int64(9001), int64(2), 100.0).
		WillReturnRows(sqlmock.NewRows([]string{"order_id"}))
	mock.ExpectRollback()

	err = repo.RecordSubsiteRechargeStatsAtomic(context.Background(), 9001, 2, 100.0)
	require.NoError(t, err)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestThawDueCommissionsAtomic_LeavesUnfundedDueRowsFrozen(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status FROM subsites").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow(service.SubsiteStatusActive))
	mock.ExpectQuery("SELECT frozen_commission::float8").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"frozen_commission"}).AddRow(5.0))
	mock.ExpectQuery("SELECT id, GREATEST\\(0, spread_amount - reversed_amount - COALESCE\\(absorbed_amount, 0\\)\\)::float8").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "net_amount"}).
			AddRow(int64(101), 7.0).
			AddRow(int64(102), 3.0))
	// The 7-unit row remains frozen; only the fully covered 3-unit row transitions.
	mock.ExpectExec("UPDATE subsite_commission_ledger").
		WithArgs(int64(102)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE subsite_wallets").
		WithArgs(int64(10), 3.0, 3.0).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	count, amount, err := repo.ThawDueCommissionsAtomic(context.Background(), 10)
	require.NoError(t, err)
	require.EqualValues(t, 1, count)
	require.InDelta(t, 3.0, amount, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestForceThawCommissionsAtomic_ReleasesImmatureWithinWalletCap(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status FROM subsites").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow(service.SubsiteStatusActive))
	mock.ExpectQuery("SELECT frozen_commission::float8").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"frozen_commission"}).AddRow(6.5))
	mock.ExpectQuery("SELECT id, GREATEST\\(0, spread_amount - reversed_amount - COALESCE\\(absorbed_amount, 0\\)\\)::float8\\s+FROM subsite_commission_ledger\\s+WHERE subsite_id = \\$1 AND status = 'frozen'\\s+ORDER BY").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "net_amount"}).
			AddRow(int64(201), 4.0).
			AddRow(int64(202), 5.0). // exceeds remaining 2.5 -> stays frozen
			AddRow(int64(203), 2.5))
	mock.ExpectExec("UPDATE subsite_commission_ledger").
		WithArgs(int64(201)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE subsite_commission_ledger").
		WithArgs(int64(203)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE subsite_wallets").
		WithArgs(int64(10), 6.5, 6.5).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	count, amount, err := repo.ForceThawCommissionsAtomic(context.Background(), 10)
	require.NoError(t, err)
	require.EqualValues(t, 2, count)
	require.InDelta(t, 6.5, amount, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestForceThawCommissionsAtomic_SkipsClosedSubsite(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status FROM subsites").
		WithArgs(int64(11)).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow(service.SubsiteStatusClosed))
	mock.ExpectRollback()

	count, amount, err := repo.ForceThawCommissionsAtomic(context.Background(), 11)
	require.NoError(t, err)
	require.Zero(t, count)
	require.Zero(t, amount)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestListEffectiveSubsiteRatesForUser_SeparatesSubsiteAndCustomRates(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	cols := []string{
		"id", "name", "platform", "raw_base_rate", "subsite_discount_rate", "max_markup_ratio",
		"enabled", "display_name", "description", "has_custom_display_name", "has_custom_description",
		"pricing_mode", "markup_value", "sgc_rate", "ugr_rate", "sort_order",
	}
	mock.ExpectQuery("SELECT g.id, g.name, g.platform").
		WithArgs(int64(2), int64(2001)).
		WillReturnRows(sqlmock.NewRows(cols).
			// Group 109: 普通分站用户无专属价，分站售价 0.06，平台底价 0.045
			AddRow(int64(109), "ChatGPT 特价", "openai", 0.045, 1.0, 3.0, true, "特价专线", "分站描述", true, true, "fixed", 0.0, 0.06, nil, 1).
			// Group 110: VIP 专属价 0.05，分站标准售价 0.08，平台底价 0.045
			AddRow(int64(110), "Claude Pro", "anthropic", 0.045, 1.0, 3.0, true, "Claude Pro", "平台描述", false, false, "fixed", 0.0, 0.08, 0.05, 2).
			// Group 111: 已下架但曾有分站配置，保留 RateMultiplier=0.09 供旧 Key 隔离，Enabled=false
			AddRow(int64(111), "旧分组", "openai", 0.045, 1.0, 3.0, false, "分站旧分组", "", true, false, "fixed", 0.0, 0.09, nil, 3))

	got, err := repo.ListEffectiveSubsiteRatesForUser(context.Background(), 2, 2001)
	require.NoError(t, err)
	require.Len(t, got, 3)

	g109 := got[109]
	require.True(t, g109.Enabled)
	require.Equal(t, service.SubsitePricingModeFixed, g109.PricingMode)
	require.InDelta(t, 0.06, g109.RateMultiplier, 1e-9)
	require.Nil(t, g109.UserRateMultiplier)
	require.InDelta(t, 0.06, g109.EffectiveRateMultiplier, 1e-9)
	require.True(t, g109.HasCustomDisplayName)
	require.True(t, g109.HasCustomDescription)

	g110 := got[110]
	require.True(t, g110.Enabled)
	require.InDelta(t, 0.08, g110.RateMultiplier, 1e-9)
	require.NotNil(t, g110.UserRateMultiplier)
	require.InDelta(t, 0.05, *g110.UserRateMultiplier, 1e-9)
	require.InDelta(t, 0.05, g110.EffectiveRateMultiplier, 1e-9)
	require.False(t, g110.HasCustomDisplayName)
	require.False(t, g110.HasCustomDescription)

	g111 := got[111]
	require.False(t, g111.Enabled)
	require.InDelta(t, 0.09, g111.RateMultiplier, 1e-9)

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestResolveSubsiteGroupPricing_ReadsCustomFlags(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	cols := []string{
		"id", "owner_user_id", "status", "max_markup_ratio", "commission_freeze_days",
		"rebate_mode", "invite_rebate_enabled", "invite_rebate_rate_percent",
		"subsite_distributable", "raw_base_rate", "subsite_discount_rate", "enabled",
		"display_name", "description", "has_custom_display_name", "has_custom_description",
		"pricing_mode", "markup_value", "sgc_rate", "ugr_rate",
	}
	mock.ExpectQuery("SELECT s.id, s.owner_user_id, s.status").
		WithArgs(int64(2), int64(2001), int64(109)).
		WillReturnRows(sqlmock.NewRows(cols).
			AddRow(int64(2), int64(20), "active", 3.0, 7, "spread_only", nil, nil, true, 0.045, 1.0, true, "特价专线", "分站说明", true, true, "fixed", 0.0, 0.06, nil))

	res, err := repo.ResolveSubsiteGroupPricing(context.Background(), 2, 2001, 109)
	require.NoError(t, err)
	require.NotNil(t, res)
	require.Equal(t, service.SubsitePricingModeFixed, res.PricingMode)
	require.Equal(t, "spread_only", res.RebateMode)
	require.InDelta(t, 0.06, res.SubsiteRate, 1e-9)
	require.InDelta(t, 0.06, res.EffectiveRate, 1e-9)
	require.True(t, res.HasCustomDisplayName)
	require.True(t, res.HasCustomDescription)
	require.Equal(t, "特价专线", res.DisplayName)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestOL15_ConsumeFrozenCommissionLedgerTx_PreservesOtherUsersReversedAmount(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	mock.ExpectBegin()
	// Two frozen rows belonging to other users (e.g. User B: 10.0, User C: 8.0), debiting 14.0 total:
	// - Row 301 (10.0) is fully absorbed -> transitions to status='settled' with absorbed_amount=10.0 WITHOUT touching reversed_amount.
	// - Row 302 (8.0) is partially absorbed (4.0) -> remains 'frozen' with absorbed_amount=4.0 WITHOUT touching reversed_amount.
	mock.ExpectQuery("SELECT id, spread_amount::float8, reversed_amount::float8, COALESCE\\(absorbed_amount, 0\\)::float8\\s+FROM subsite_commission_ledger").
		WithArgs(int64(2)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "spread_amount", "reversed_amount", "absorbed_amount"}).
			AddRow(int64(301), 10.0, 0.0, 0.0).
			AddRow(int64(302), 8.0, 0.0, 0.0))
	mock.ExpectExec("UPDATE subsite_commission_ledger\\s+SET absorbed_amount = \\$2, status = 'settled', thawed_at = COALESCE\\(thawed_at, NOW\\(\\)\\)\\s+WHERE id = \\$1").
		WithArgs(int64(301), 10.0).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE subsite_commission_ledger\\s+SET absorbed_amount = \\$2\\s+WHERE id = \\$1").
		WithArgs(int64(302), 4.0).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	tx, err := db.Begin()
	require.NoError(t, err)
	consumed, err := consumeFrozenCommissionLedgerTx(context.Background(), tx, 2, 14.0)
	require.NoError(t, err)
	require.InDelta(t, 14.0, consumed, 1e-9)
	require.NoError(t, tx.Commit())
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSyncFixedSubsitePricesOnMainRateIncrease_RollsBackOnUserRateError(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	dbErr := errors.New("deadlock updating subsite_user_group_rates")

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE subsite_group_configs sgc").
		WithArgs(int64(10), 0.10, 0.12).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id", "old_rate", "new_rate"}).
			AddRow(int64(2), 0.15, 0.17))
	mock.ExpectExec("UPDATE subsite_user_group_rates ugr").
		WithArgs(int64(10), 0.10, 0.12).
		WillReturnError(dbErr)
	mock.ExpectRollback()

	changes, err := repo.SyncFixedSubsitePricesOnMainRateIncrease(context.Background(), 10, 0.10, 0.12)
	require.ErrorIs(t, err, dbErr)
	require.Nil(t, changes)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSyncFixedSubsitePricesOnMainRateIncrease_CommitsBothUpdatesAtomically(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE subsite_group_configs sgc").
		WithArgs(int64(10), 0.10, 0.12).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id", "old_rate", "new_rate"}).
			AddRow(int64(2), 0.15, 0.17))
	mock.ExpectExec("UPDATE subsite_user_group_rates ugr").
		WithArgs(int64(10), 0.10, 0.12).
		WillReturnResult(sqlmock.NewResult(0, 3))
	mock.ExpectCommit()

	changes, err := repo.SyncFixedSubsitePricesOnMainRateIncrease(context.Background(), 10, 0.10, 0.12)
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, int64(2), changes[0].SubsiteID)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSyncFixedSubsitePricesOnDistributionFloorIncrease_RollsBackOnUserRateError(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}
	dbErr := errors.New("connection reset updating subsite_user_group_rates")

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE subsite_group_configs sgc").
		WithArgs(int64(10), 0.10, 0.15).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id", "old_rate", "new_rate"}).
			AddRow(int64(3), 0.14, 0.19))
	mock.ExpectExec("UPDATE subsite_user_group_rates ugr").
		WithArgs(int64(10), 0.10, 0.15).
		WillReturnError(dbErr)
	mock.ExpectRollback()

	changes, err := repo.SyncFixedSubsitePricesOnDistributionFloorIncrease(context.Background(), 10, 0.10, 0.15)
	require.ErrorIs(t, err, dbErr)
	require.Nil(t, changes)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSyncFixedSubsitePricesOnDistributionFloorIncrease_CommitsBothUpdatesAtomically(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &subsiteRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE subsite_group_configs sgc").
		WithArgs(int64(10), 0.10, 0.15).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id", "old_rate", "new_rate"}).
			AddRow(int64(3), 0.14, 0.19))
	mock.ExpectExec("UPDATE subsite_user_group_rates ugr").
		WithArgs(int64(10), 0.10, 0.15).
		WillReturnResult(sqlmock.NewResult(0, 2))
	mock.ExpectCommit()

	changes, err := repo.SyncFixedSubsitePricesOnDistributionFloorIncrease(context.Background(), 10, 0.10, 0.15)
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, int64(3), changes[0].SubsiteID)
	require.NoError(t, mock.ExpectationsWereMet())
}

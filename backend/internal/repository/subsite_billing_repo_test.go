package repository

import (
	"context"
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
			"total_earned", "total_withdrawn", "debt_balance", "updated_at",
		}).AddRow(int64(1), 0.0, 200.0, 200.0, 0.0, 0.0, time.Now().UTC()))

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

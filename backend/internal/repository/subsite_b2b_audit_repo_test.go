package repository

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestSubsiteRepo_PartialRefundIncrementalReversal(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &subsiteRepository{db: db}

	// Simulate second partial refund: order=100, origSpread=10, previously reversed=4.0, new cumulative refund=70 -> delta=3.0
	// Canonical lock order: subsite_wallets MUST be locked BEFORE subsite_commission_ledger FOR UPDATE.
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT subsite_id\\s+FROM subsite_commission_ledger").
		WithArgs("order:55").
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(int64(10)))
	mock.ExpectExec("INSERT INTO subsite_wallets").
		WithArgs(int64(10)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("SELECT subsite_id FROM subsite_wallets WHERE subsite_id = \\$1 FOR UPDATE").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(int64(10)))
	mock.ExpectQuery("SELECT id, subsite_id, user_id, spread_amount, reversed_amount, COALESCE\\(absorbed_amount, 0\\)::float8, status").
		WithArgs("order:55").
		WillReturnRows(sqlmock.NewRows([]string{"id", "subsite_id", "user_id", "spread_amount", "reversed_amount", "absorbed_amount", "status"}).
			AddRow(int64(1), int64(10), int64(200), 10.0, 4.0, 0.0, "settled"))
	mock.ExpectQuery("INSERT INTO subsite_commission_ledger").
		WithArgs(int64(10), "order_refund:55:rev:7.0000", sqlmock.AnyArg(), int64(55), 70.0, -3.0, "partial refund 2").
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(int64(99)))
	mock.ExpectExec("UPDATE subsite_commission_ledger").
		WithArgs(int64(1), 7.0, "settled").
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("SELECT owner_user_id FROM subsites").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"owner_user_id"}).AddRow(int64(88)))
	mock.ExpectExec("INSERT INTO subsite_wallets").
		WithArgs(int64(10)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("SELECT frozen_commission, available_commission, debt_balance").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"frozen", "available", "debt"}).AddRow(0.0, 20.0, 0.0))
	mock.ExpectExec("UPDATE subsite_wallets").
		WithArgs(int64(10), 0.0, 17.0, 0.0, 3.0).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	subsiteID, reversed, err := repo.ReverseOrderRebateOnRefundAtomic(ctx, 55, 100.0, 70.0, "partial refund 2")
	require.NoError(t, err)
	require.Equal(t, int64(10), subsiteID)
	require.InDelta(t, 3.0, reversed, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSubsiteRepo_WalletRedeemIssueChecksDailyTransferLimit(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &subsiteRepository{db: db}

	now := time.Now().UTC()
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT subsite_id, frozen_commission, available_commission").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id", "frozen_commission", "available_commission", "total_earned", "total_withdrawn", "total_service_fees", "debt_balance", "updated_at"}).
			AddRow(int64(10), 0.0, 500.0, 500.0, 0.0, 0.0, 0.0, now))
	mock.ExpectQuery("SELECT daily_transfer_limit FROM subsites").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"daily_transfer_limit"}).AddRow(100.0))
	mock.ExpectQuery("redeem_code_issue").
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"coalesce"}).AddRow(80.0))
	mock.ExpectRollback()

	_, _, err = repo.IssueSubsiteRedeemCodesAtomic(ctx, 10, 1, service.SubsiteRedeemFundingWallet, []service.RedeemCode{{Code: "SW-TEST"}}, 30.0, "ref-1", "test")
	require.ErrorIs(t, err, service.ErrSubsiteDailyTransferLimit)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSubsiteRepo_SetPrimaryDomain_RequiresActiveStatus(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &subsiteRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status FROM subsite_domains WHERE id = \\$1 AND subsite_id = \\$2 FOR UPDATE").
		WithArgs(int64(5), int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow(service.SubsiteDomainStatusPendingDNS))
	mock.ExpectRollback()

	_, err = repo.SetPrimaryDomain(ctx, 10, 5)
	require.ErrorIs(t, err, service.ErrSubsiteInvalidInput)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_AddMemberAtomic_LocksUserAndChecksSubsiteConflict(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("SELECT subsite_id FROM users WHERE id = \\$1 AND deleted_at IS NULL FOR UPDATE").
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(nil))
	mock.ExpectQuery("subsite_applications").
		WithArgs(int64(77), sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"conflict"}).AddRow(true))
	mock.ExpectRollback()

	_, err = repo.AddMemberAtomic(ctx, 1, 77, service.TeamRoleMember, 0, 0, "")
	require.ErrorIs(t, err, service.ErrTeamSubsiteConflict)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_UpdateMember_BlocksOwnerEscalation(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	ownerRole := service.TeamRoleOwner
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT role, status FROM enterprise_team_members WHERE team_id = \\$1 AND user_id = \\$2 FOR UPDATE").
		WithArgs(int64(1), int64(88)).
		WillReturnRows(sqlmock.NewRows([]string{"role", "status"}).AddRow(service.TeamRoleAdmin, service.TeamMemberStatusActive))
	mock.ExpectRollback()

	_, _, err = repo.UpdateMemberAndSyncKeys(ctx, 1, 88, &ownerRole, nil, nil, nil, nil)
	require.ErrorIs(t, err, service.ErrTeamForbidden)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_RemoveMember_DisablesAndDeletesKeysAtomically(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery("SELECT k\\.id, k\\.key").
		WithArgs(int64(1), int64(88)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "key"}).AddRow(int64(501), "sk-team-secret-key"))
	mock.ExpectExec("UPDATE api_keys").
		WithArgs(int64(501), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("DELETE FROM enterprise_team_keys").
		WithArgs(int64(1), int64(88)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("DELETE FROM enterprise_team_members").
		WithArgs(int64(1), int64(88)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	rawKeys, err := repo.RemoveMemberAndCollectKeys(ctx, 1, 88)
	require.NoError(t, err)
	require.Equal(t, []string{"sk-team-secret-key"}, rawKeys)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_GetTeamMemberQuotaByAPIKeyID_IncludesSoftDeletedKeys(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	now := time.Date(2026, 12, 4, 15, 0, 0, 0, time.UTC)
	mock.ExpectQuery("FROM enterprise_team_keys cur").
		WithArgs(int64(9001), time.Date(2026, 12, 4, 0, 0, 0, 0, time.UTC), time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "member_user_id", "status", "mstatus", "daily_quota", "monthly_quota", "today_used", "month_used",
		}).AddRow(int64(3), int64(88), "active", "active", 20.0, 200.0, 19.5, 120.0))

	snap, err := repo.GetTeamMemberQuotaByAPIKeyID(ctx, 9001, now)
	require.NoError(t, err)
	require.NotNil(t, snap)
	require.Equal(t, int64(3), snap.TeamID)
	require.Equal(t, int64(88), snap.MemberUserID)
	require.InDelta(t, 19.5, snap.TodayUsed, 1e-9)
	require.InDelta(t, 120.0, snap.MonthUsed, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

//go:build unit

package repository

import (
	"context"
	"database/sql"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func TestTicketRepo_ResolvedAtPreventsInvoiceOrderReleaseOnClose(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &ticketRepository{db: db}
	now := time.Now().UTC()
	closed := service.TicketStatusClosed

	// Simulate an invoice ticket whose status was somehow open, yet resolved_at is already populated.
	// Closing it MUST NOT execute UPDATE support_ticket_invoice_orders SET status = 'released'.
	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT category, status, resolved_at FROM support_tickets WHERE id = \$1 FOR UPDATE`).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"category", "status", "resolved_at"}).
			AddRow(service.TicketCategoryInvoice, service.TicketStatusOpen, now))
	mock.ExpectExec(`UPDATE support_tickets SET`).
		WithArgs(closed, int64(77)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	// GetTicketByID after commit (minimal mock to return ticket cleanly)
	mock.ExpectQuery(`SELECT\s+st\.id, st\.ticket_no`).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "ticket_no", "user_id", "email", "username",
			"subsite_id", "site_name", "handler_scope",
			"escalated_at", "escalated_by", "escalation_note",
			"category", "priority", "status", "subject",
			"related_order_no", "related_request_id",
			"last_reply_at", "last_reply_role", "user_unread", "staff_unread",
			"resolved_at", "closed_at", "created_at", "updated_at",
		}).AddRow(
			int64(77), "TK-77", int64(10), "u@test.com", "u",
			nil, "", service.TicketHandlerScopeAdmin,
			nil, nil, "",
			service.TicketCategoryInvoice, service.TicketPriorityNormal, closed, "开票",
			"", "",
			now, service.TicketRoleUser, false, false,
			now, now, now, now,
		))
	mock.ExpectQuery(`SELECT\s+m\.id, m\.ticket_id, m\.sender_user_id`).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "ticket_id", "sender_user_id", "sender_role", "name", "email", "body", "is_internal_note", "created_at"}))
	mock.ExpectQuery(`SELECT id, ticket_id, message_id[\s\S]+FROM support_ticket_attachments`).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "ticket_id", "message_id", "uploader_user_id", "original_filename", "storage_key", "mime_type", "size_bytes", "created_at"}))
	mock.ExpectQuery(`SELECT\s+invoice_type, item_name`).
		WithArgs(int64(77)).
		WillReturnError(sql.ErrNoRows)

	got, err := repo.UpdateTicketStatusOrPriority(ctx, 77, &closed, nil)
	require.NoError(t, err)
	require.Equal(t, closed, got.Status)
	require.NoError(t, mock.ExpectationsWereMet())

	// HasActiveOrIssuedInvoiceForOrder checks st.resolved_at IS NOT NULL.
	mock.ExpectQuery(`st\.status = 'resolved' OR st\.resolved_at IS NOT NULL`).
		WithArgs(int64(900)).
		WillReturnRows(sqlmock.NewRows([]string{"ticket_no", "status"}).AddRow("TK-77", closed))
	hasInv, tNo, st, err := repo.HasActiveOrIssuedInvoiceForOrder(ctx, 900)
	require.NoError(t, err)
	require.True(t, hasInv)
	require.Equal(t, "TK-77", tNo)
	require.Equal(t, closed, st)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_AdminUpdateTeam_DisablesDisallowedAndReenablesSuspended(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	activeStatus := service.TeamStatusActive
	allowed := []int64{10, 20}
	now := time.Now().UTC()

	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT status, allowed_group_ids FROM enterprise_teams WHERE id = \$1 FOR UPDATE`).
		WithArgs(int64(5)).
		WillReturnRows(sqlmock.NewRows([]string{"status", "allowed_group_ids"}).
			AddRow(service.TeamStatusSuspended, pq.Int64Array{10, 20, 30}))
	mock.ExpectExec(`UPDATE enterprise_teams SET`).
		WithArgs(activeStatus, pq.Array(allowed), int64(5)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	// Disables keys bound to newly disallowed group 30
	mock.ExpectQuery(`UPDATE api_keys k\s+SET status = 'disabled'`).
		WithArgs(int64(5), pq.Array(allowed)).
		WillReturnRows(sqlmock.NewRows([]string{"key"}).AddRow("sk-disallowed-30"))
	// Re-enables active member keys in allowed groups on suspended -> active
	mock.ExpectQuery(`UPDATE api_keys k\s+SET status = 'active'`).
		WithArgs(int64(5), pq.Array(allowed)).
		WillReturnRows(sqlmock.NewRows([]string{"key"}).AddRow("sk-restored-10"))
	mock.ExpectCommit()

	mock.ExpectQuery(`SELECT\s+t\.id, t\.name`).
		WithArgs(int64(5)).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "name", "description", "owner_user_id", "owner_email", "owner_username", "owner_balance",
			"status", "discount_rate", "max_members", "allowed_group_ids", "invite_code",
			"qualification_type", "fee_amount", "member_count", "created_at", "updated_at",
		}).AddRow(
			int64(5), "Acme", "", int64(100), "o@test.com", "owner", 500.0,
			activeStatus, 0.9, 20, pq.Int64Array(allowed), "TM-ABC",
			service.TeamQualRecharge, 0.0, 3, now, now,
		))

	updated, invalidated, err := repo.AdminUpdateTeam(ctx, 5, &activeStatus, nil, nil, &allowed)
	require.NoError(t, err)
	require.Equal(t, activeStatus, updated.Status)
	require.ElementsMatch(t, []string{"sk-disallowed-30", "sk-restored-10"}, invalidated)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTeamRepo_BindTeamKey_EnforcesCapUnderRowLock(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &teamRepository{db: db}

	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT status FROM enterprise_team_members WHERE team_id = \$1 AND user_id = \$2 FOR UPDATE`).
		WithArgs(int64(5), int64(200)).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow(service.TeamMemberStatusActive))
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM enterprise_team_keys tk`).
		WithArgs(int64(5), int64(200)).
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(service.TeamMaxKeysPerMember))
	mock.ExpectRollback()

	err = repo.BindTeamKey(ctx, 5, 200, 999, "overflow-key")
	require.ErrorIs(t, err, service.ErrTeamKeyLimit)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSubsiteRepo_ReverseOrderRefundCascadeAtomic_LocksWalletBeforeLedgerInIDAscOrder(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &subsiteRepository{db: db}
	now := time.Now().UTC()

	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT subsite_id FROM payment_orders WHERE id = \$1`).
		WithArgs(int64(88)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(int64(10)))
	// Canonical lock order: subsite_wallets FIRST
	mock.ExpectExec(`INSERT INTO subsite_wallets`).
		WithArgs(int64(10)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT subsite_id FROM subsite_wallets WHERE subsite_id = \$1 FOR UPDATE`).
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"subsite_id"}).AddRow(int64(10)))
	// Step 1: invite_rebate (none)
	mock.ExpectQuery(`SELECT id, user_id, spread_amount, reversed_amount, COALESCE\(absorbed_amount, 0\)::float8, status\s+FROM subsite_commission_ledger`).
		WithArgs("order:88").
		WillReturnError(sql.ErrNoRows)
	// Step 2: usage rows locked in deterministic ORDER BY id ASC FOR UPDATE
	mock.ExpectQuery(`SELECT id FROM subsite_commission_ledger\s+WHERE source_type = 'refund_reversal'`).
		WithArgs("order_usage_rev:88:seq:1").
		WillReturnError(sql.ErrNoRows)
	mock.ExpectQuery(`SELECT id, source_type, billed_amount::float8, spread_amount::float8, reversed_amount::float8, COALESCE\(absorbed_amount, 0\)::float8, status, created_at\s+FROM subsite_commission_ledger[\s\S]+ORDER BY id ASC\s+FOR UPDATE`).
		WithArgs(int64(10), int64(200)).
		WillReturnRows(sqlmock.NewRows([]string{"id", "source_type", "billed", "spread", "reversed", "absorbed", "status", "created_at"}).
			AddRow(int64(1), "usage", 10.0, 2.0, 0.0, 0.0, "frozen", now.Add(-time.Hour)).
			AddRow(int64(2), "usage", 10.0, 2.0, 0.0, 0.0, "frozen", now))
	// Processed in reverse chronological order: id=2 reversed first (uncollected=10 covers all of id=2 only)
	mock.ExpectExec(`UPDATE subsite_commission_ledger\s+SET reversed_amount = \$2, status = \$3\s+WHERE id = \$1`).
		WithArgs(int64(2), 2.0, "reversed").
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`INSERT INTO subsite_commission_ledger`).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(int64(500)))
	// Wallet cascade
	mock.ExpectQuery(`SELECT owner_user_id FROM subsites WHERE id = \$1`).
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"owner_user_id"}).AddRow(int64(50)))
	mock.ExpectExec(`INSERT INTO subsite_wallets`).
		WithArgs(int64(10)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT frozen_commission, available_commission, debt_balance\s+FROM subsite_wallets WHERE subsite_id = \$1 FOR UPDATE`).
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"frozen", "available", "debt"}).AddRow(4.0, 0.0, 0.0))
	mock.ExpectExec(`UPDATE subsite_wallets`).
		WithArgs(int64(10), 2.0, 0.0, 0.0, 2.0).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(`UPDATE subsite_usage_daily`).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	res, err := repo.ReverseOrderRefundCascadeAtomic(ctx, service.SubsiteOrderRefundReversalInput{
		OrderID:              88,
		UserID:               200,
		OrderAmount:          10.0,
		DeltaRefundAmount:    10.0,
		TotalRefundAmount:    10.0,
		DeltaBalanceDeducted: 0,
		RefundSeq:            1,
		Reason:               "chargeback",
	})
	require.NoError(t, err)
	require.InDelta(t, 2.0, res.UsageSpreadReversed, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSubsiteRepo_AdminAdjustWallet_ScansTotalServiceFees(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &subsiteRepository{db: db}
	now := time.Now().UTC()

	mock.ExpectBegin()
	mock.ExpectExec(`INSERT INTO subsite_wallets`).
		WithArgs(int64(7)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	cols := []string{"subsite_id", "frozen_commission", "available_commission", "total_earned", "total_withdrawn", "total_service_fees", "debt_balance", "updated_at"}
	mock.ExpectQuery(`SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE\(total_service_fees, 0\)::float8, debt_balance, updated_at`).
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(int64(7), 0.0, 10.0, 10.0, 0.0, 4.25, 0.0, now))
	mock.ExpectQuery(`UPDATE subsite_wallets[\s\S]+RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE\(total_service_fees, 0\)::float8, debt_balance, updated_at`).
		WithArgs(int64(7), 0.0, 15.0, 15.0, 0.0).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(int64(7), 0.0, 15.0, 15.0, 0.0, 4.25, 0.0, now))
	mock.ExpectQuery(`INSERT INTO subsite_commission_ledger`).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(int64(101)))
	mock.ExpectCommit()

	w, err := repo.AdminAdjustSubsiteWalletAtomic(ctx, 7, service.SubsiteWalletAdjustCreditAvailable, 5.0, "ref-adj-1", "bonus")
	require.NoError(t, err)
	require.InDelta(t, 4.25, w.TotalServiceFees, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAffiliateRepo_NetRebateSubtractsReversalsAndClampsPerInviteeCapUnderLock(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	repo := &affiliateRepository{client: client}

	mock.ExpectQuery(`WHEN action = 'accrue' THEN amount\s+WHEN action = 'reverse' THEN -amount`).
		WithArgs(int64(10), int64(20)).
		WillReturnRows(sqlmock.NewRows([]string{"total"}).AddRow(6.0))
	net, err := repo.GetAccruedRebateFromInvitee(ctx, 10, 20)
	require.NoError(t, err)
	require.InDelta(t, 6.0, net, 1e-9)

	// AccrueQuotaWithCap locks inviter row FOR UPDATE and clamps 8.0 to remaining 4.0 (cap 10 - existing 6).
	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT user_id FROM user_affiliates WHERE user_id = \$1 FOR UPDATE`).
		WithArgs(int64(10)).
		WillReturnRows(sqlmock.NewRows([]string{"user_id"}).AddRow(int64(10)))
	mock.ExpectQuery(`WHEN action = 'accrue' THEN amount\s+WHEN action = 'reverse' THEN -amount`).
		WithArgs(int64(10), int64(20)).
		WillReturnRows(sqlmock.NewRows([]string{"total"}).AddRow(6.0))
	mock.ExpectExec(`UPDATE user_affiliates SET aff_quota = aff_quota \+ \$1`).
		WithArgs(4.0, int64(10)).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(`INSERT INTO user_affiliate_ledger`).
		WithArgs(int64(10), 4.0, int64(20), nil).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	accrued, applied, err := repo.AccrueQuotaWithCap(ctx, 10, 20, 8.0, 10.0, 0, nil)
	require.NoError(t, err)
	require.True(t, applied)
	require.InDelta(t, 4.0, accrued, 1e-9)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestUserPersonalAPIKeyRepo_CreateWithLimit_EnforcesCapUnderLock(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &userPersonalAPIKeyRepository{db: db}

	key := &service.UserPersonalAPIKey{
		ID: "k1", UserID: 42, Name: "test", KeyPrefix: "uak_k1...", KeyHash: "hash",
		Scopes: []string{service.PersonalScopeProfileRead}, AllowedIPs: []string{},
		Enabled: true, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	}

	mock.ExpectBegin()
	mock.ExpectQuery(`SELECT id FROM users WHERE id = \$1 AND deleted_at IS NULL FOR UPDATE`).
		WithArgs(int64(42)).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(int64(42)))
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_personal_api_keys WHERE user_id = \$1 AND revoked_at IS NULL`).
		WithArgs(int64(42)).
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(service.MaxPersonalAPIKeysPerUser))
	mock.ExpectRollback()

	err = repo.CreateWithLimit(ctx, key, service.MaxPersonalAPIKeysPerUser)
	require.ErrorIs(t, err, service.ErrPersonalAPIKeyLimitExceeded)
	require.NoError(t, mock.ExpectationsWereMet())
}

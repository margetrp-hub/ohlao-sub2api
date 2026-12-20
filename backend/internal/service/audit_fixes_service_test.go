//go:build unit

package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

// --- Bug #3 & #14 (Tickets): Invoice reply+close lock, verified related_order_no, subsite internal notes ---

func TestTicketService_InvoiceReplyAndCloseNeverReleasesIssuedLock(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
	}}, nil)
	repo := newStubTicketRepo()
	now := time.Now().UTC()
	repo.orders[901] = &InvoiceableOrder{
		OrderID: 901, OrderNo: "PAY20261220001", OrderType: "balance",
		PayAmount: 100, InvoiceableAmt: 100, PaidAt: &now, CreatedAt: now,
	}
	svc := NewTicketService(repo, settingSvc, nil, nil, &config.Config{})

	invTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   100,
		Subject:  "开票工单",
		Category: TicketCategoryInvoice,
		Body:     "申请发票",
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypePersonalNormal,
			Title:        "张三",
			ReceiveEmail: "z@example.com",
			OrderIDs:     []int64{901},
		},
	})
	require.NoError(t, err)

	// Admin resolves invoice ticket -> sets resolved_at and marks invoice issued.
	resolved := TicketStatusResolved
	_, err = svc.UpdateAdminTicket(ctx, invTicket.ID, &resolved, nil)
	require.NoError(t, err)

	// User replies on resolved invoice ticket -> status MUST stay resolved (NOT reopen to open).
	_, err = svc.ReplyAsUser(ctx, 100, invTicket.ID, "谢谢", nil)
	require.NoError(t, err)
	afterReply, err := svc.GetAdminTicket(ctx, invTicket.ID)
	require.NoError(t, err)
	require.Equal(t, TicketStatusResolved, afterReply.Status)

	// User closes invoice ticket -> invoice order lock MUST remain active/issued.
	_, err = svc.CloseAsUser(ctx, 100, invTicket.ID)
	require.NoError(t, err)
	hasInv, _, _, err := svc.HasActiveOrIssuedInvoiceForOrder(ctx, 901)
	require.NoError(t, err)
	require.True(t, hasInv)
}

func TestTicketService_MinBalanceRelatedOrderMustBelongToUser(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
		SettingKeyTicketMinBalance:         "20",
	}}, nil)
	repo := newStubTicketRepo()
	repo.userBalances[100] = 0.0
	repo.ownedOrderNos[100] = map[string]bool{"PAY-REAL-100": true}
	svc := NewTicketService(repo, settingSvc, nil, nil, &config.Config{})

	// Arbitrary fake order number must NOT bypass min balance.
	_, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:         100,
		Subject:        "伪造订单号绕过",
		Category:       TicketCategoryBilling,
		Body:           "测试",
		RelatedOrderNo: "FAKE-999999",
	})
	require.Error(t, err)
	require.Equal(t, "TICKET_MIN_BALANCE_REQUIRED", infraerrors.Reason(err))

	// Verified owned order number DOES exempt min balance.
	okTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:         100,
		Subject:        "真实订单申诉",
		Category:       TicketCategoryBilling,
		Body:           "测试",
		RelatedOrderNo: "PAY-REAL-100",
	})
	require.NoError(t, err)
	require.NotNil(t, okTicket)
}

func TestTicketService_SubsiteOwnerReadsAndDownloadsOwnInternalNotes(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetStorageDir(t.TempDir())

	tk, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站内部备注附件",
		Category: TicketCategoryAPIError,
		Body:     "用户求助",
	})
	require.NoError(t, err)

	pngHeader := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0}
	ownerAtt, err := svc.UploadScreenshot(ctx, 1000, "owner-note.png", pngHeader)
	require.NoError(t, err)
	adminAtt, err := svc.UploadScreenshot(ctx, 1, "admin-note.png", pngHeader)
	require.NoError(t, err)

	_, err = svc.ReplyAsSubsiteOwner(ctx, 10, 1000, tk.ID, "分站站长内部备忘", true, []int64{ownerAtt.ID}, "")
	require.NoError(t, err)
	_, err = svc.ReplyAsAdmin(ctx, 1, tk.ID, "平台管理员绝密备忘", true, []int64{adminAtt.ID}, "")
	require.NoError(t, err)

	// Subsite owner sees their own internal note, NOT platform admin's internal note.
	subView, err := svc.GetSubsiteTicket(ctx, 10, tk.ID)
	require.NoError(t, err)
	var seenBodies []string
	for _, m := range subView.Messages {
		seenBodies = append(seenBodies, m.Body)
	}
	require.Contains(t, seenBodies, "分站站长内部备忘")
	require.NotContains(t, seenBodies, "平台管理员绝密备忘")

	// Subsite owner CAN download own internal note attachment, CANNOT download admin's internal note attachment.
	_, _, err = svc.OpenAttachment(ctx, 1000, false, 10, tk.ID, ownerAtt.ID)
	require.NoError(t, err)
	_, _, err = svc.OpenAttachment(ctx, 1000, false, 10, tk.ID, adminAtt.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	// Regular user CANNOT download subsite owner's internal note attachment.
	_, _, err = svc.OpenAttachment(ctx, 200, false, 0, tk.ID, ownerAtt.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
}

// --- Bug #4 & #14 (Teams + APIKey): Consent on AddMemberByEmail, Self-Leave, AdminUpdateTeam validation, PUT /keys/:id policy ---

type consentTeamRepoStub struct {
	*fakeTeamRepo
	emails map[string]int64
}

func (r *consentTeamRepoStub) FindUserByEmail(_ context.Context, email string) (int64, string, error) {
	uid, ok := r.emails[email]
	if !ok {
		return 0, "", ErrTeamUserNotFound
	}
	return uid, email, nil
}

func (r *consentTeamRepoStub) InviteMemberAtomic(_ context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error) {
	m := &EnterpriseTeamMember{
		ID: userID + 2000, TeamID: teamID, UserID: userID, Role: role,
		Status: TeamMemberStatusInvited, DailyQuota: dailyQuota, MonthlyQuota: monthlyQuota, Note: note,
	}
	r.members[memberMapKey(teamID, userID)] = m
	return m, nil
}

func (r *consentTeamRepoStub) AddMemberAtomic(ctx context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error) {
	if existing, ok := r.members[memberMapKey(teamID, userID)]; ok && existing.Status == TeamMemberStatusInvited {
		existing.Status = TeamMemberStatusActive
		return existing, nil
	}
	return r.fakeTeamRepo.AddMemberAtomic(ctx, teamID, userID, role, dailyQuota, monthlyQuota, note)
}

func TestTeamService_AddMemberRequiresConsentAllowsSelfLeaveAndValidatesAdminStatus(t *testing.T) {
	ctx := context.Background()
	settingRepo := newTeamSettingRepoStub(map[string]string{SettingKeyTeamEnabled: "true"})
	settingSvc := NewSettingService(settingRepo, &config.Config{})
	base := newFakeTeamRepo()
	repo := &consentTeamRepoStub{
		fakeTeamRepo: base,
		emails:       map[string]int64{"victim@example.com": 300},
	}
	const teamID, ownerID, victimID int64 = 77, 100, 300
	base.teamsByID[teamID] = &EnterpriseTeam{
		ID: teamID, Name: "Org", OwnerUserID: ownerID, Status: TeamStatusActive, MaxMembers: 10, InviteCode: "TM-CONSENT",
	}
	base.teamsByCode["TM-CONSENT"] = base.teamsByID[teamID]
	base.members[memberMapKey(teamID, ownerID)] = &EnterpriseTeamMember{
		TeamID: teamID, UserID: ownerID, Role: TeamRoleOwner, Status: TeamMemberStatusActive,
	}
	base.snapshots[victimID] = &TeamUserSnapshot{UserID: victimID}

	svc := NewTeamService(repo, settingRepo, settingSvc, nil, &teamBillingCacheStub{})

	// 1. AddMemberByEmail creates invited (NOT active) member.
	invited, err := svc.AddMemberByEmail(ctx, ownerID, teamID, "victim@example.com", TeamRoleMember, 10, 100, "welcome")
	require.NoError(t, err)
	require.Equal(t, TeamMemberStatusInvited, invited.Status)

	// 2. Owner cannot unilaterally flip invited -> active.
	activeStr := TeamMemberStatusActive
	_, err = svc.UpdateMember(ctx, ownerID, teamID, victimID, nil, &activeStr, nil, nil, nil)
	require.ErrorIs(t, err, ErrTeamForbidden)

	// 3. Victim opts in via JoinByInviteCode -> becomes active preserving invited quotas.
	_, err = svc.JoinByInviteCode(ctx, victimID, "TM-CONSENT")
	require.NoError(t, err)
	gotMember, err := repo.GetMember(ctx, teamID, victimID)
	require.NoError(t, err)
	require.Equal(t, TeamMemberStatusActive, gotMember.Status)
	require.InDelta(t, 10.0, gotMember.DailyQuota, 1e-9)

	// 4. Plain member can voluntarily self-leave without manager role.
	require.NoError(t, svc.RemoveMember(ctx, victimID, teamID, victimID))
	_, err = repo.GetMember(ctx, teamID, victimID)
	require.ErrorIs(t, err, ErrTeamNotFound)

	// 5. Owner still cannot self-leave.
	require.ErrorIs(t, svc.RemoveMember(ctx, ownerID, teamID, ownerID), ErrTeamForbidden)

	// 6. AdminUpdateTeam rejects invalid status.
	badStatus := "bogus"
	_, err = svc.AdminUpdateTeam(ctx, teamID, &badStatus, nil, nil, nil)
	require.ErrorIs(t, err, ErrTeamInvalidInput)
}

type teamPolicyAPIKeyRepoStub struct {
	APIKeyRepository
	key *APIKey
}

func (s *teamPolicyAPIKeyRepoStub) GetByID(_ context.Context, id int64) (*APIKey, error) {
	if s.key != nil && s.key.ID == id {
		cp := *s.key
		return &cp, nil
	}
	return nil, ErrAPIKeyNotFound
}

func (s *teamPolicyAPIKeyRepoStub) Update(_ context.Context, key *APIKey, _ APIKeyUpdateFields) error {
	cp := *key
	s.key = &cp
	return nil
}

type teamPolicyLoaderStub struct {
	policy *TeamKeyBindingPolicy
}

func (s *teamPolicyLoaderStub) GetTeamKeyBindingPolicy(_ context.Context, _ int64) (*TeamKeyBindingPolicy, error) {
	return s.policy, nil
}

func TestAPIKeyService_Update_EnforcesTeamAllowedGroupsAndActivationGuard(t *testing.T) {
	ctx := context.Background()
	gidAllowed := int64(10)
	gidForbidden := int64(99)
	repo := &teamPolicyAPIKeyRepoStub{
		key: &APIKey{
			ID: 500, UserID: 100, Key: "sk-team-500", Status: StatusDisabled, GroupID: &gidAllowed,
		},
	}
	policyStub := &teamPolicyLoaderStub{
		policy: &TeamKeyBindingPolicy{
			TeamID: 5, TeamStatus: TeamStatusActive, MemberStatus: TeamMemberStatusActive, AllowedGroupIDs: []int64{10, 20},
		},
	}
	svc := NewAPIKeyService(repo, nil, nil, nil, nil, nil, &config.Config{})
	svc.SetTeamKeyPolicyLoader(policyStub)

	// Switching to a group outside team's AllowedGroupIDs is rejected.
	_, err := svc.Update(ctx, 500, 100, UpdateAPIKeyRequest{GroupID: &gidForbidden})
	require.ErrorIs(t, err, ErrGroupNotAllowed)

	// Setting FallbackGroupIDs outside AllowedGroupIDs is rejected.
	badFallbacks := []int64{10, 99}
	_, err = svc.Update(ctx, 500, 100, UpdateAPIKeyRequest{FallbackGroupIDs: &badFallbacks})
	require.ErrorIs(t, err, ErrGroupNotAllowed)

	// Reactivating when team is suspended is rejected.
	policyStub.policy.TeamStatus = TeamStatusSuspended
	activeStr := StatusActive
	_, err = svc.Update(ctx, 500, 100, UpdateAPIKeyRequest{Status: &activeStr})
	require.ErrorIs(t, err, ErrTeamForbidden)

	// Reactivating when member is disabled is rejected.
	policyStub.policy.TeamStatus = TeamStatusActive
	policyStub.policy.MemberStatus = TeamMemberStatusDisabled
	_, err = svc.Update(ctx, 500, 100, UpdateAPIKeyRequest{Status: &activeStr})
	require.ErrorIs(t, err, ErrTeamForbidden)

	// Reactivating when team & member are active and group is allowed succeeds.
	policyStub.policy.MemberStatus = TeamMemberStatusActive
	updated, err := svc.Update(ctx, 500, 100, UpdateAPIKeyRequest{Status: &activeStr})
	require.NoError(t, err)
	require.Equal(t, StatusActive, updated.Status)
}

// --- Bug #5 (Points): BindPointsIdentity locks + reserved orders + negative balance & ReservePointsOrder FOR UPDATE ---

func TestBindPointsIdentity_RejectsReservedOrdersAndNegativeBalance(t *testing.T) {
	ctx := context.Background()
	identity := PointsIdentity{Transport: "qq_official", Instance: "qq_official", Subject: "u1"}
	code := "ABCDEF1234567890ABCDEF1234567890"

	t.Run("rejects when source account has reserved orders", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
		svc := &UsageService{entClient: client}

		mock.ExpectBegin()
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT user_id,expires_at,consumed_by FROM user_points_binding_codes`).
			WillReturnRows(sqlmock.NewRows([]string{"user_id", "expires_at", "consumed_by"}).
				AddRow(int64(7), time.Now().Add(time.Hour), nil))
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`INSERT INTO user_points_accounts`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts a`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct_b"))
		mock.ExpectQuery(`SELECT a\.id,a\.user_id FROM user_points_identities`).
			WillReturnRows(sqlmock.NewRows([]string{"id", "user_id"}).AddRow("acct_a", nil))
		// Sorted advisory locks on acct_a, acct_b
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).
			WithArgs(pointsAdvisoryLockID(pointsAccountLockKey("acct_a"))).
			WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).
			WithArgs(pointsAdvisoryLockID(pointsAccountLockKey("acct_b"))).
			WillReturnResult(sqlmock.NewResult(0, 1))
		// Sorted FOR UPDATE row locks on acct_a, acct_b
		mock.ExpectQuery(`SELECT merged_into FROM user_points_accounts WHERE id=\$1 FOR UPDATE`).
			WithArgs("acct_a").
			WillReturnRows(sqlmock.NewRows([]string{"merged_into"}).AddRow(nil))
		mock.ExpectQuery(`SELECT merged_into FROM user_points_accounts WHERE id=\$1 FOR UPDATE`).
			WithArgs("acct_b").
			WillReturnRows(sqlmock.NewRows([]string{"merged_into"}).AddRow(nil))
		mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_points_orders WHERE account_id=\$1 AND status='reserved'`).
			WithArgs("acct_a").
			WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(int64(1)))
		mock.ExpectRollback()

		err = svc.BindPointsIdentity(ctx, code, identity)
		require.Error(t, err)
		require.Equal(t, "POINTS_PENDING_ORDERS", infraerrors.Reason(err))
		require.NoError(t, mock.ExpectationsWereMet())
	})

	t.Run("rolls back when post-merge target balance is negative", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		require.NoError(t, err)
		defer func() { _ = db.Close() }()
		client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
		svc := &UsageService{entClient: client}

		mock.ExpectBegin()
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT user_id,expires_at,consumed_by FROM user_points_binding_codes`).
			WillReturnRows(sqlmock.NewRows([]string{"user_id", "expires_at", "consumed_by"}).
				AddRow(int64(7), time.Now().Add(time.Hour), nil))
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`INSERT INTO user_points_accounts`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT a\.id FROM user_points_accounts a`).
			WithArgs(int64(7)).
			WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("acct_b"))
		mock.ExpectQuery(`SELECT a\.id,a\.user_id FROM user_points_identities`).
			WillReturnRows(sqlmock.NewRows([]string{"id", "user_id"}).AddRow("acct_a", nil))
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT merged_into FROM user_points_accounts WHERE id=\$1 FOR UPDATE`).
			WithArgs("acct_a").WillReturnRows(sqlmock.NewRows([]string{"merged_into"}).AddRow(nil))
		mock.ExpectQuery(`SELECT merged_into FROM user_points_accounts WHERE id=\$1 FOR UPDATE`).
			WithArgs("acct_b").WillReturnRows(sqlmock.NewRows([]string{"merged_into"}).AddRow(nil))
		mock.ExpectQuery(`SELECT COUNT\(\*\) FROM user_points_orders WHERE account_id=\$1 AND status='reserved'`).
			WithArgs("acct_a").WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(int64(0)))
		mock.ExpectExec(`UPDATE user_points_entries`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`INSERT INTO user_points_checkins`).WillReturnResult(sqlmock.NewResult(0, 0))
		mock.ExpectExec(`UPDATE user_points_identities`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectExec(`UPDATE user_points_orders`).WillReturnResult(sqlmock.NewResult(0, 0))
		mock.ExpectExec(`UPDATE user_points_accounts SET merged_into=\$1`).WillReturnResult(sqlmock.NewResult(0, 1))
		mock.ExpectQuery(`SELECT COALESCE\(SUM\(points\),0\) FROM user_points_entries`).
			WithArgs("acct_b").WillReturnRows(sqlmock.NewRows([]string{"sum"}).AddRow(int64(-10)))
		mock.ExpectRollback()

		err = svc.BindPointsIdentity(ctx, code, identity)
		require.Error(t, err)
		require.Equal(t, "POINTS_MERGE_NEGATIVE_BALANCE", infraerrors.Reason(err))
		require.NoError(t, mock.ExpectationsWereMet())
	})
}

func TestReservePointsOrder_RejectsConcurrentlyMergedAccount(t *testing.T) {
	ctx := context.Background()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	svc := &UsageService{entClient: client}

	mock.ExpectBegin()
	mock.ExpectExec(`SELECT pg_advisory_xact_lock\(\$1\)`).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery(`SELECT a\.merged_into`).
		WithArgs("acct_src").
		WillReturnRows(sqlmock.NewRows([]string{"merged_into", "disabled"}).AddRow(nil, false))
	mock.ExpectQuery(`SELECT user_id, merged_into FROM user_points_accounts WHERE id=\$1 FOR UPDATE`).
		WithArgs("acct_src").
		WillReturnRows(sqlmock.NewRows([]string{"user_id", "merged_into"}).AddRow(nil, "acct_target"))
	mock.ExpectRollback()

	_, err = svc.ReservePointsOrder(ctx, PointsOrder{
		AccountID: "acct_src", Source: "shop", ExternalRef: "ext-1", Kind: "redemption", Points: 10, Note: "item",
	})
	require.Error(t, err)
	require.Equal(t, "POINTS_ACCOUNT_MERGED", infraerrors.Reason(err))
	require.NoError(t, mock.ExpectationsWereMet())
}

// --- Bug #8 (Payment Refund): REFUND_PENDING -> REFUND_FAILED retryable + QueryRefund gateway amount & seq ---

type captureRefundQueryProvider struct {
	refundProviderTestDouble
	queryReq    payment.RefundQueryRequest
	queryStatus string
}

func (p *captureRefundQueryProvider) Refund(context.Context, payment.RefundRequest) (*payment.RefundResponse, error) {
	return &payment.RefundResponse{RefundID: "", Status: payment.ProviderStatusPending}, nil
}

func (p *captureRefundQueryProvider) QueryRefund(_ context.Context, req payment.RefundQueryRequest) (*payment.RefundResponse, error) {
	p.queryReq = req
	return &payment.RefundResponse{RefundID: "rf_captured", Status: p.queryStatus}, nil
}

func TestRefundPendingFailed_ResetsRefundAmountForRetryAndQueriesGatewayAmountAndSeq(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	// Order: $100 USD paid 700 CNY via WxPay
	order := createCompletedRefundableOrderForTest(t, ctx, client, "retry-wx")
	order, err := client.PaymentOrder.UpdateOneID(order.ID).
		SetPaymentType(payment.TypeWxpay).
		SetPayAmount(700).
		Save(ctx)
	require.NoError(t, err)

	wallet := &refundHoldWallet{balance: 100}
	prov := &captureRefundQueryProvider{queryStatus: payment.ProviderStatusFailed}
	restore := replacePaymentProviderFactoryForTest(t, prov)
	defer restore()
	svc := &PaymentService{entClient: client, loadBalancer: &captureLoadBalancer{}, userRepo: wallet.repo(order.UserID)}

	plan, early, err := svc.PrepareRefund(ctx, order.ID, 50, "first try", false, true)
	require.NoError(t, err)
	require.Nil(t, early)
	res, err := svc.ExecuteRefund(ctx, plan)
	require.NoError(t, err)
	require.False(t, res.Success)

	// During REFUND_PENDING, order.RefundAmount reflects the pending refund amount (matching upstream contract).
	pendingOrder, err := client.PaymentOrder.Get(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusRefundPending, pendingOrder.Status)
	require.InDelta(t, 50.0, pendingOrder.RefundAmount, 1e-9)

	// QueryAndFinalizeRefund must pass converted gateway amount (350.00 CNY, not 50.00 USD) and RefundSeq=1.
	_, err = svc.QueryAndFinalizeRefund(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, "350.00", prov.queryReq.Amount)
	require.Equal(t, 1, prov.queryReq.RefundSeq)

	// After REFUND_FAILED, order.RefundAmount remains 0 and PrepareRefund can retry cleanly!
	failedOrder, err := client.PaymentOrder.Get(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusRefundFailed, failedOrder.Status)
	require.Zero(t, failedOrder.RefundAmount)

	retryPlan, retryEarly, err := svc.PrepareRefund(ctx, order.ID, 50, "second try", false, true)
	require.NoError(t, err)
	require.Nil(t, retryEarly)
	require.InDelta(t, 50.0, retryPlan.RefundAmount, 1e-9)
}

// --- Bug #10 (Cloudflare + Inbound IP): No admin rule adoption, no shared/trusted delete, DB error preserves cache ---

type failingSettingRepoStub struct {
	SettingRepository
	values map[string]string
	fail   bool
}

func (s *failingSettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	if s.fail {
		return "", context.DeadlineExceeded
	}
	if v, ok := s.values[key]; ok {
		return v, nil
	}
	return "", ErrSettingNotFound
}

func (s *failingSettingRepoStub) Set(_ context.Context, key, value string) error {
	s.values[key] = value
	return nil
}

func TestCloudflareSync_NeverAdoptsAdminRuleAndInboundIPGuardsDeleteAndCache(t *testing.T) {
	ctx := context.Background()
	cfServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"result": []cfAccessRule{
					{
						ID:    "cf-admin-rule-1",
						Mode:  "whitelist",
						Notes: cfTagSub2APIAdminWhitelist,
						Configuration: cfAccessRuleConfig{
							Target: "ip",
							Value:  "203.0.113.10",
						},
					},
				},
				"result_info": map[string]any{"page": 1, "total_pages": 1},
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "result": map[string]any{"id": "unused"}})
	}))
	defer cfServer.Close()

	cfClient := &CloudflareIPSyncClient{baseURL: cfServer.URL, httpClient: cfServer.Client()}
	settings := DefaultInboundIPAccessSettings(nil)
	settings.Cloudflare.Enabled = true
	settings.Cloudflare.ZoneID = "0123456789abcdef0123456789abcdef"
	settings.Cloudflare.apiTokenPlain = "token1"
	settings.SelfService.SyncWhitelistToCloudflare = true
	settings.TrustedIPs = []string{"203.0.113.10"}

	entries := []UserIPWhitelistEntry{
		{ID: "e1", UserID: 55, IP: "203.0.113.10", Status: UserIPWhitelistStatusApproved},
	}
	_, changed, _ := syncInboundIPAccessWithCloudflare(ctx, cfClient, settings, entries, "push", nil)
	require.False(t, changed)
	require.Empty(t, entries[0].CFRuleID, "user entry must never adopt admin CF rule ID")

	// shouldDeleteUserWhitelistCFRule refuses deletion when IP is in TrustedIPs or shared by another approved user.
	require.False(t, shouldDeleteUserWhitelistCFRule(settings, nil, "203.0.113.10", "cf-user-1"))
	settingsNoTrusted := DefaultInboundIPAccessSettings(nil)
	remainingShared := []UserIPWhitelistEntry{
		{ID: "e2", UserID: 56, IP: "198.51.100.7", Status: UserIPWhitelistStatusApproved, CFRuleID: "cf-shared"},
	}
	require.False(t, shouldDeleteUserWhitelistCFRule(settingsNoTrusted, remainingShared, "198.51.100.7", "cf-shared"))
	require.True(t, shouldDeleteUserWhitelistCFRule(settingsNoTrusted, nil, "198.51.100.7", "cf-unique"))

	// Transient DB error must preserve prior compiled user whitelist entries instead of wiping them with nil.
	repoStub := &failingSettingRepoStub{values: map[string]string{}}
	settingSvc := NewSettingService(repoStub, &config.Config{})
	enabledSettings := DefaultInboundIPAccessSettings(nil)
	enabledSettings.Enabled = true
	enabledSettings.BlockedIPs = []BlockedIPEntry{{Value: "198.51.100.0/24"}}
	settingSvc.storeInboundIPAccessCache(*enabledSettings, []UserIPWhitelistEntry{
		{ID: "u1", UserID: 9, IP: "198.51.100.77", Status: UserIPWhitelistStatusApproved},
	}, -time.Second) // expired so next lookup triggers refresh
	repoStub.fail = true

	decision := settingSvc.CheckInboundIPAccess(ctx, "198.51.100.77")
	require.True(t, decision.Allowed, "prior approved user whitelist entry must survive transient DB error")
}

// --- Bug #12 (Subsite Fallback Frozen Pricing): Honored by Gateway, OpenAI, and Inflight ---

type subsiteRateResolverRepoStub struct {
	SubsiteRepository
	userSubsite map[int64]*int64
	liveRate    float64
}

func (r *subsiteRateResolverRepoStub) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	return r.userSubsite[userID], nil
}

func (r *subsiteRateResolverRepoStub) ResolveSubsiteGroupPricing(_ context.Context, subsiteID, _, _ int64) (*SubsiteBillingResolution, error) {
	return &SubsiteBillingResolution{
		SubsiteID:        subsiteID,
		SubsiteStatus:    SubsiteStatusActive,
		Distributable:    true,
		GroupEnabled:     true,
		PlatformBaseRate: 1.0,
		EffectiveRate:    r.liveRate,
	}, nil
}

func TestSubsiteFrozenRequestGroupPricing_HonoredAcrossBillingPaths(t *testing.T) {
	sid := int64(10)
	gid := int64(20)
	subRepo := &subsiteRateResolverRepoStub{
		userSubsite: map[int64]*int64{300: &sid},
		liveRate:    2.9, // Live rate changed after fallback planning
	}
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	frozenRes := &SubsiteBillingResolution{
		SubsiteID:        sid,
		OwnerUserID:      1000,
		PlatformBaseRate: 1.0,
		EffectiveRate:    1.5,
	}
	ctx := WithRequestGroupPricing(context.Background(), RequestGroupPricing{
		UserID:         300,
		GroupID:        gid,
		BaseMultiplier: 1.5,
		PricingAt:      time.Now().UTC(),
		SubsiteBilling: frozenRes,
	})

	gwSvc := &GatewayService{subsiteService: subSvc, cfg: &config.Config{}}
	require.InDelta(t, 1.5, gwSvc.ResolveUserGroupRateMultiplier(ctx, 300, gid, 1.0), 1e-9)
	mult, _, _, subRes := gwSvc.recordUsageMultipliersWithSubsite(ctx, &APIKey{
		GroupID: &gid, Group: &Group{ID: gid, RateMultiplier: 1.0},
	}, &User{ID: 300}, time.Now().UTC())
	require.InDelta(t, 1.5, mult, 1e-9)
	require.NotNil(t, subRes)
	require.InDelta(t, 1.5, subRes.EffectiveRate, 1e-9)

	oaiSvc := &OpenAIGatewayService{subsiteService: subSvc, cfg: &config.Config{}}
	require.InDelta(t, 1.5, oaiSvc.ResolveUserGroupRateMultiplier(ctx, 300, gid, 1.0), 1e-9)

	deps := inflightEstimateDeps{subsite: subSvc, cfg: &config.Config{}}
	textRate, _, _ := deps.rates(ctx, &APIKey{
		GroupID: &gid, Group: &Group{ID: gid, RateMultiplier: 1.0}, User: &User{ID: 300},
	})
	require.InDelta(t, 1.5, textRate, 1e-9)
}

// --- Bug #13 (Batch Image): Team Member Quota + BillingCacheService.InvalidateUserBalance + IncrementTeamMemberUsage ---

type batchImageTeamBillingCacheStub struct {
	BillingCache
	invalidatedUsers []int64
	incrTeamCalls    int
	incrTeamCost     float64
	teamMapped       bool
}

func (c *batchImageTeamBillingCacheStub) InvalidateUserBalance(_ context.Context, userID int64) error {
	c.invalidatedUsers = append(c.invalidatedUsers, userID)
	return nil
}

func (c *batchImageTeamBillingCacheStub) GetAPIKeyTeamMapping(_ context.Context, _ int64) (int64, int64, bool, bool, error) {
	if c.teamMapped {
		return 5, 200, true, true, nil
	}
	return 0, 0, false, false, nil
}

func (c *batchImageTeamBillingCacheStub) SetAPIKeyTeamMapping(_ context.Context, _, _, _ int64, _ time.Duration) error {
	c.teamMapped = true
	return nil
}

func (c *batchImageTeamBillingCacheStub) GetTeamMemberQuotaCache(_ context.Context, _, _ int64, _, _ string) (*TeamMemberQuotaSnapshot, bool, error) {
	return nil, false, nil
}

func (c *batchImageTeamBillingCacheStub) SetTeamMemberQuotaCache(_ context.Context, _ *TeamMemberQuotaSnapshot, _, _ string, _ time.Duration) error {
	return nil
}

func (c *batchImageTeamBillingCacheStub) IncrTeamMemberQuotaUsageCache(_ context.Context, _, _ int64, _, _ string, delta float64, _ time.Duration) error {
	c.incrTeamCalls++
	c.incrTeamCost += delta
	return nil
}

func (c *batchImageTeamBillingCacheStub) InvalidateTeamMemberQuotaCache(_ context.Context, _, _ int64) error {
	return nil
}

func (c *batchImageTeamBillingCacheStub) InvalidateAPIKeyTeamMapping(_ context.Context, _ int64) error {
	return nil
}

type batchImageTeamQuotaLoaderStub struct {
	snap *TeamMemberQuotaSnapshot
}

func (l *batchImageTeamQuotaLoaderStub) GetTeamMemberQuotaByAPIKeyID(_ context.Context, _ int64, _ time.Time) (*TeamMemberQuotaSnapshot, error) {
	return l.snap, nil
}

func TestBatchImage_ChecksTeamMemberQuotaInvalidatesBalanceAndIncrementsUsage(t *testing.T) {
	ctx := context.Background()
	cacheStub := &batchImageTeamBillingCacheStub{teamMapped: true}
	loader := &batchImageTeamQuotaLoaderStub{
		snap: &TeamMemberQuotaSnapshot{
			TeamID: 5, MemberUserID: 200,
			TeamStatus: TeamStatusActive, MemberStatus: TeamMemberStatusActive,
			DailyQuota: 10.0, TodayUsed: 7.0,
		},
	}
	billingCacheSvc := &BillingCacheService{
		cache:           cacheStub,
		teamQuotaLoader: loader,
		cfg:             &config.Config{},
	}

	// HoldAmount $5 + TodayUsed $7 = $12 > DailyQuota $10 -> rejected
	err := billingCacheSvc.CheckTeamMemberQuotaForCost(ctx, 99, 5.0)
	require.ErrorIs(t, err, ErrTeamMemberDailyQuotaExceeded)
	// HoldAmount $2 + TodayUsed $7 = $9 <= DailyQuota $10 -> allowed
	require.NoError(t, billingCacheSvc.CheckTeamMemberQuotaForCost(ctx, 99, 2.0))

	// BatchImagePublicService.Submit enforces team member quota against HoldAmount and invalidates balance on reserve.
	pubSvc, repo, _, _, _ := newTestBatchImagePublicService(true)
	pubSvc.SetBillingCache(billingCacheSvc)
	owner := testBatchImageOwner()
	owner.APIKeyID = 99
	// Valid submit has HoldAmount=0.3; with DailyQuota=0.25 -> rejected BEFORE reserving balance!
	loader.snap.DailyQuota = 0.25
	loader.snap.TodayUsed = 0.0
	_, err = pubSvc.Submit(ctx, owner, validBatchImageSubmitRequest(), "team-quota-reject")
	require.ErrorIs(t, err, ErrTeamMemberDailyQuotaExceeded)

	// Raise DailyQuota to 10.0 -> Submit succeeds and invalidates balance cache.
	loader.snap.DailyQuota = 10.0
	cacheStub.invalidatedUsers = nil
	submitted, err := pubSvc.Submit(ctx, owner, validBatchImageSubmitRequest(), "team-quota-allow")
	require.NoError(t, err)
	require.Contains(t, cacheStub.invalidatedUsers, owner.UserID)

	// BatchImageSettlementService.Settle invalidates balance AND calls IncrementTeamMemberUsage.
	job := repo.jobs[submitted.ID]
	job.Status = BatchImageJobStatusSettling
	job.SuccessCount = 2
	billing := &fakeBatchImageBillingRepo{}
	settlement := &BatchImageSettlementService{
		Repo: repo, BillingRepo: billing, BillingCache: billingCacheSvc,
		Pricing: &fakeBatchImagePricingResolver{unitPrice: 2.5},
	}
	cacheStub.invalidatedUsers = nil
	res, err := settlement.Settle(ctx, job.BatchID)
	require.NoError(t, err)
	require.Greater(t, res.ActualCost, 0.0)
	require.Contains(t, cacheStub.invalidatedUsers, job.UserID)
	require.Equal(t, 1, cacheStub.incrTeamCalls)
	require.InDelta(t, res.ActualCost, cacheStub.incrTeamCost, 1e-9)
}

// --- Bug #15 (P2): ProxyBlastRadiusGuard survives cancelled ctx & RedactUpstreamErrorForClient redacts ws/wss ---

type blastStoreStub struct {
	accounts  []Account
	protected []int64
}

func (s *blastStoreStub) ListByPlatform(ctx context.Context, _ string) ([]Account, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return s.accounts, nil
}

func (s *blastStoreStub) SetTempUnschedulable(ctx context.Context, id int64, _ time.Time, _ string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	s.protected = append(s.protected, id)
	return nil
}

func TestP2_ProxyBlastRadiusGuardSurvivesCancelledCtxAndRedactWSS(t *testing.T) {
	guard := &ProxyBlastRadiusGuard{
		enabled:       true,
		window:        time.Minute,
		threshold:     1,
		cooldown:      2 * time.Minute,
		rearmInterval: time.Minute,
		now:           time.Now,
		events:        make(map[proxyBlastKey][]proxyBlastEvent),
		lastTrigger:   make(map[proxyBlastKey]time.Time),
	}
	proxyID := int64(7)
	store := &blastStoreStub{
		accounts: []Account{
			{ID: 1, Platform: PlatformOpenAI, ProxyID: &proxyID, Status: StatusActive, Schedulable: true},
			{ID: 2, Platform: PlatformOpenAI, ProxyID: &proxyID, Status: StatusActive, Schedulable: true},
		},
	}
	cancelledCtx, cancel := context.WithCancel(context.Background())
	cancel()

	protected := guard.ObserveAuthError(cancelledCtx, store, nil, &Account{ID: 1, Platform: PlatformOpenAI, ProxyID: &proxyID})
	require.Equal(t, 1, protected)
	require.Equal(t, []int64{2}, store.protected)

	redacted := RedactUpstreamErrorForClient("dial wss://secret-relay.internal.example/v1/responses failed; fallback ws://10.2.3.4/ws and https://api.openai.com/docs")
	require.NotContains(t, redacted, "secret-relay.internal.example")
	require.NotContains(t, redacted, "10.2.3.4")
	require.Contains(t, redacted, "[redacted-url]")
	require.Contains(t, redacted, "https://api.openai.com/docs")
}

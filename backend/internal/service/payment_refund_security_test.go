//go:build unit

package service

import (
	"context"
	"errors"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

func createRefundSecurityOrder(
	t *testing.T,
	ctx context.Context,
	client *dbent.Client,
	user *dbent.User,
	inst *dbent.PaymentProviderInstance,
	suffix string,
	amount float64,
	status string,
) *dbent.PaymentOrder {
	t.Helper()
	b := client.PaymentOrder.Create().
		SetUserID(user.ID).
		SetUserEmail(user.Email).
		SetUserName(user.Username).
		SetAmount(amount).
		SetPayAmount(amount).
		SetFeeRate(0).
		SetRechargeCode("SEC-" + suffix).
		SetOutTradeNo("sub2_sec_" + suffix).
		SetPaymentType(payment.TypeStripe).
		SetPaymentTradeNo("pi_sec_" + suffix).
		SetOrderType(payment.OrderTypeBalance).
		SetStatus(status).
		SetExpiresAt(time.Now().Add(time.Hour)).
		SetPaidAt(time.Now()).
		SetClientIP("127.0.0.1").
		SetSrcHost("api.example.com").
		SetProviderInstanceID(strconv.FormatInt(inst.ID, 10))
	if status == OrderStatusRefundRequested || status == OrderStatusRefundPending {
		b.SetRefundAmount(amount)
	}
	ord, err := b.Save(ctx)
	require.NoError(t, err)
	return ord
}

func TestRequestRefund_AggregatesInflightAndRespectsHeldPending(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("refund-inflight-agg@example.com").
		SetPasswordHash("hash").
		SetUsername("refund-inflight-agg").
		SetBalance(100).
		Save(ctx)
	require.NoError(t, err)

	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).
		SetName("stripe-agg").
		SetConfig("{}").
		SetSupportedTypes("stripe").
		SetEnabled(true).
		SetRefundEnabled(true).
		SetAllowUserRefund(true).
		Save(ctx)
	require.NoError(t, err)

	// Existing REFUND_REQUESTED order for 70 already reserves 70 of user's 100 balance.
	_ = createRefundSecurityOrder(t, ctx, client, user, inst, "req-1", 70, OrderStatusRefundRequested)
	ord2 := createRefundSecurityOrder(t, ctx, client, user, inst, "req-2", 50, OrderStatusCompleted)

	svc := &PaymentService{
		entClient: client,
		userRepo:  &mockUserRepo{getByIDUser: &User{ID: user.ID, Balance: 100}},
	}

	// 100 < 70 + 50 => rejected.
	err = svc.RequestRefund(ctx, ord2.ID, user.ID, "too much")
	require.Error(t, err)
	require.Equal(t, "BALANCE_NOT_ENOUGH", infraerrors.Reason(err))

	// A smaller order (30) fits within 100 - 70 = 30.
	ord3 := createRefundSecurityOrder(t, ctx, client, user, inst, "req-3", 30, OrderStatusCompleted)
	require.NoError(t, svc.RequestRefund(ctx, ord3.ID, user.ID, "within limit"))

	// A REFUND_PENDING order with deductionHeld=true must not double-subtract from user's current balance.
	heldOrder := createRefundSecurityOrder(t, ctx, client, user, inst, "held-1", 80, OrderStatusRefundPending)
	_, err = client.PaymentAuditLog.Create().
		SetOrderID(strconv.FormatInt(heldOrder.ID, 10)).
		SetAction("REFUND_PENDING").
		SetOperator("admin").
		SetDetail(`{"refundID":"rf_held","deductionHeld":true,"deductionType":"balance","balanceDeducted":80}`).
		Save(ctx)
	require.NoError(t, err)

	// Remaining unheld pending = 70 + 30 = 100; increase balance to 150 and verify ord2 (50) passes.
	svc.userRepo = &mockUserRepo{getByIDUser: &User{ID: user.ID, Balance: 150}}
	require.NoError(t, svc.RequestRefund(ctx, ord2.ID, user.ID, "allowed after held excluded"))
}

func TestExecuteRefund_NonForceRejectsInsufficientWithoutGatewayCall(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("refund-exact@example.com").
		SetPasswordHash("hash").
		SetUsername("refund-exact").
		Save(ctx)
	require.NoError(t, err)

	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).
		SetName("stripe-exact").
		SetConfig("{}").
		SetSupportedTypes("stripe").
		SetEnabled(true).
		SetRefundEnabled(true).
		Save(ctx)
	require.NoError(t, err)

	order := createRefundSecurityOrder(t, ctx, client, user, inst, "exact-1", 100, OrderStatusRefundRequested)

	var gwCalls atomic.Int32
	prov := &countingRefundProviderDouble{
		onRefund: func() (*payment.RefundResponse, error) {
			gwCalls.Add(1)
			return &payment.RefundResponse{Status: payment.ProviderStatusSuccess}, nil
		},
	}
	restore := replacePaymentProviderFactoryForTest(t, prov)
	defer restore()

	// TOCTOU: balance dropped to 10 after PrepareRefund.
	balance := 10.0
	repo := &mockUserRepo{
		getByIDUser: &User{ID: user.ID, Balance: balance},
		deductBalanceExactFn: func(_ context.Context, _ int64, amount float64) error {
			if balance < amount {
				return ErrBalanceNegative
			}
			balance -= amount
			return nil
		},
		deductAvailableBalanceFn: func(_ context.Context, _ int64, _ float64) (float64, error) {
			t.Fatal("non-force ExecuteRefund must never call clamping DeductAvailableBalance")
			return 0, nil
		},
	}

	svc := &PaymentService{entClient: client, loadBalancer: &captureLoadBalancer{}, userRepo: repo}
	plan := &RefundPlan{
		OrderID: order.ID, Order: order, RefundAmount: 100, GatewayAmount: 100,
		Reason: "non-force", Force: false, DeductionType: payment.DeductionTypeBalance, BalanceToDeduct: 100,
	}

	result, err := svc.ExecuteRefund(ctx, plan)
	require.Nil(t, result)
	require.Error(t, err)
	require.Equal(t, "BALANCE_NOT_ENOUGH", infraerrors.Reason(err))
	require.Zero(t, gwCalls.Load(), "gateway refund must not be called when exact balance deduction fails")
	require.Equal(t, 10.0, balance)

	reloaded, err := client.PaymentOrder.Get(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusRefundRequested, reloaded.Status)
}

type countingRefundProviderDouble struct {
	refundProviderTestDouble
	onRefund func() (*payment.RefundResponse, error)
	onQuery  func() (*payment.RefundResponse, error)
}

func (p *countingRefundProviderDouble) Refund(context.Context, payment.RefundRequest) (*payment.RefundResponse, error) {
	return p.onRefund()
}

func (p *countingRefundProviderDouble) QueryRefund(context.Context, payment.RefundQueryRequest) (*payment.RefundResponse, error) {
	return p.onQuery()
}

type subRollbackRepoStub struct {
	userSubRepoNoop
	sub     *UserSubscription
	deleted bool
}

func (r *subRollbackRepoStub) GetByID(_ context.Context, id int64) (*UserSubscription, error) {
	if r.sub == nil || r.sub.ID != id || r.deleted {
		return nil, ErrSubscriptionNotFound
	}
	cp := *r.sub
	return &cp, nil
}

func (r *subRollbackRepoStub) GetByIDForUpdate(ctx context.Context, id int64) (*UserSubscription, error) {
	return r.GetByID(ctx, id)
}

func (r *subRollbackRepoStub) GetByIDIncludeDeleted(_ context.Context, id int64) (*UserSubscription, error) {
	if r.sub == nil || r.sub.ID != id {
		return nil, ErrSubscriptionNotFound
	}
	cp := *r.sub
	if r.deleted {
		now := time.Now()
		cp.DeletedAt = &now
	}
	return &cp, nil
}

func (r *subRollbackRepoStub) GetActiveByUserIDAndGroupID(ctx context.Context, _, _ int64) (*UserSubscription, error) {
	return r.GetByID(ctx, r.sub.ID)
}

func (r *subRollbackRepoStub) ExistsActiveByUserIDAndGroupID(context.Context, int64, int64) (bool, error) {
	return !r.deleted && r.sub != nil && r.sub.ExpiresAt.After(time.Now()), nil
}

func (r *subRollbackRepoStub) Delete(_ context.Context, id int64) error {
	if r.sub == nil || r.sub.ID != id || r.deleted {
		return ErrSubscriptionNotFound
	}
	r.deleted = true
	return nil
}

func (r *subRollbackRepoStub) Restore(_ context.Context, id int64, restoredStatus string) (*UserSubscription, error) {
	if r.sub == nil || r.sub.ID != id {
		return nil, ErrSubscriptionNotFound
	}
	r.deleted = false
	r.sub.DeletedAt = nil
	r.sub.Status = restoredStatus
	cp := *r.sub
	return &cp, nil
}

func (r *subRollbackRepoStub) ExtendExpiry(_ context.Context, id int64, newExpiresAt time.Time) error {
	if r.sub == nil || r.sub.ID != id || r.deleted {
		return ErrSubscriptionNotFound
	}
	r.sub.ExpiresAt = newExpiresAt
	return nil
}

func TestSubscriptionRefundRollback_RestoresSoftDeletedOnSyncAndAsyncFailure(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("sub-rollback@example.com").
		SetPasswordHash("hash").
		SetUsername("sub-rollback").
		Save(ctx)
	require.NoError(t, err)

	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).
		SetName("stripe-sub-rb").
		SetConfig("{}").
		SetSupportedTypes("stripe").
		SetEnabled(true).
		SetRefundEnabled(true).
		Save(ctx)
	require.NoError(t, err)

	origExpiry := time.Now().Add(48 * time.Hour)
	groupID := int64(99)
	days := 30

	// Case 1: synchronous gateway failure after RevokeSubscription.
	subRepo := &subRollbackRepoStub{
		sub: &UserSubscription{
			ID: 501, UserID: user.ID, GroupID: groupID, Status: SubscriptionStatusActive, ExpiresAt: origExpiry,
		},
	}
	subSvc := NewSubscriptionService(groupRepoNoop{}, subRepo, nil, nil, &config.Config{})
	order1, err := client.PaymentOrder.Create().
		SetUserID(user.ID).SetUserEmail(user.Email).SetUserName(user.Username).
		SetAmount(50).SetPayAmount(50).SetFeeRate(0).
		SetRechargeCode("SUB-RB-SYNC").SetOutTradeNo("sub2_sub_rb_sync").
		SetPaymentType(payment.TypeStripe).SetPaymentTradeNo("pi_sub_rb_sync").
		SetOrderType(payment.OrderTypeSubscription).SetSubscriptionGroupID(groupID).SetSubscriptionDays(days).
		SetStatus(OrderStatusCompleted).SetExpiresAt(time.Now().Add(time.Hour)).
		SetPaidAt(time.Now()).SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		SetProviderInstanceID(strconv.FormatInt(inst.ID, 10)).
		Save(ctx)
	require.NoError(t, err)

	restoreSync := replacePaymentProviderFactoryForTest(t, &countingRefundProviderDouble{
		onRefund: func() (*payment.RefundResponse, error) {
			return nil, errors.New("gateway down")
		},
	})
	svc := &PaymentService{entClient: client, loadBalancer: &captureLoadBalancer{}, subscriptionSvc: subSvc}
	plan1, early1, err := svc.PrepareRefund(ctx, order1.ID, 0, "sync fail", false, true)
	require.NoError(t, err)
	require.Nil(t, early1)
	res1, err := svc.ExecuteRefund(ctx, plan1)
	restoreSync()
	require.NoError(t, err)
	require.False(t, res1.Success)
	require.Contains(t, res1.Warning, "rolled back")
	require.False(t, subRepo.deleted, "soft-deleted subscription must be restored on sync rollback")
	require.WithinDuration(t, origExpiry, subRepo.sub.ExpiresAt, time.Second, "original expiry must not be inflated")

	// Case 2: async REFUND_PENDING -> gateway QueryRefund fails -> returnHeldRefundDeduction.
	order2, err := client.PaymentOrder.Create().
		SetUserID(user.ID).SetUserEmail(user.Email).SetUserName(user.Username).
		SetAmount(50).SetPayAmount(50).SetFeeRate(0).
		SetRechargeCode("SUB-RB-ASYNC").SetOutTradeNo("sub2_sub_rb_async").
		SetPaymentType(payment.TypeStripe).SetPaymentTradeNo("pi_sub_rb_async").
		SetOrderType(payment.OrderTypeSubscription).SetSubscriptionGroupID(groupID).SetSubscriptionDays(days).
		SetStatus(OrderStatusCompleted).SetExpiresAt(time.Now().Add(time.Hour)).
		SetPaidAt(time.Now()).SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		SetProviderInstanceID(strconv.FormatInt(inst.ID, 10)).
		Save(ctx)
	require.NoError(t, err)

	restoreAsync := replacePaymentProviderFactoryForTest(t, &countingRefundProviderDouble{
		onRefund: func() (*payment.RefundResponse, error) {
			return &payment.RefundResponse{RefundID: "rf_sub_pending", Status: payment.ProviderStatusPending}, nil
		},
		onQuery: func() (*payment.RefundResponse, error) {
			return &payment.RefundResponse{RefundID: "rf_sub_pending", Status: payment.ProviderStatusFailed}, nil
		},
	})
	defer restoreAsync()

	plan2, early2, err := svc.PrepareRefund(ctx, order2.ID, 0, "async fail", false, true)
	require.NoError(t, err)
	require.Nil(t, early2)
	res2, err := svc.ExecuteRefund(ctx, plan2)
	require.NoError(t, err)
	require.False(t, res2.Success)
	require.True(t, subRepo.deleted, "revoked subscription stays deleted while REFUND_PENDING")

	finRes, err := svc.QueryAndFinalizeRefund(ctx, order2.ID)
	require.NoError(t, err)
	require.False(t, finRes.Success)
	require.NotContains(t, finRes.Warning, "rollback failed")
	require.False(t, subRepo.deleted, "soft-deleted subscription must be restored on async REFUND_PENDING failure")
	require.WithinDuration(t, origExpiry, subRepo.sub.ExpiresAt, time.Second)
	rollbackFailedCount, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(order2.ID, 10)), paymentauditlog.ActionEQ("REFUND_ROLLBACK_FAILED")).
		Count(ctx)
	require.NoError(t, err)
	require.Zero(t, rollbackFailedCount)
}

type reversalTestAffiliateRepo struct {
	AffiliateRepository
	eligibleMap map[int64]bool
	failFirst   bool
	calls       int
	reversedSum map[int64]float64
	inviterBal  float64
	shortfall   float64
}

func (r *reversalTestAffiliateRepo) IsUserEligibleForMainAffiliate(_ context.Context, userID int64) (bool, error) {
	if r.eligibleMap == nil {
		return true, nil
	}
	v, ok := r.eligibleMap[userID]
	if !ok {
		return true, nil
	}
	return v, nil
}

func (r *reversalTestAffiliateRepo) ReverseOrderRebateOnRefund(_ context.Context, orderID int64, orderAmount, refundAmount float64) (*AffiliateRebateReversalResult, error) {
	r.calls++
	if r.failFirst && r.calls <= len(subsiteRebateReversalRetryDelays) {
		return nil, errors.New("temporary affiliate db error")
	}
	origRebate := 20.0
	target := origRebate * minFloat(1, refundAmount/orderAmount)
	already := r.reversedSum[orderID]
	delta := target - already
	if delta <= 0 {
		return &AffiliateRebateReversalResult{InviterID: 77, OriginalRebate: origRebate, AlreadyReversed: already, TargetTotalReverse: target}, nil
	}
	deducted := minFloat(delta, r.inviterBal)
	r.inviterBal -= deducted
	shortfall := delta - deducted
	r.shortfall += shortfall
	r.reversedSum[orderID] = already + delta
	return &AffiliateRebateReversalResult{
		InviterID:           77,
		OriginalRebate:      origRebate,
		AlreadyReversed:     already,
		TargetTotalReverse:  target,
		DeltaReversed:       delta,
		DeductedUserBalance: deducted,
		Shortfall:           shortfall,
	}, nil
}

func minFloat(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

func TestAffiliateRebateReversal_IncrementalShortfallAndRetryCompensation(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("aff-rev@example.com").SetPasswordHash("hash").SetUsername("aff-rev").Save(ctx)
	require.NoError(t, err)
	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).SetName("aff-rev-prov").SetConfig("{}").
		SetSupportedTypes("stripe").SetEnabled(true).SetRefundEnabled(true).Save(ctx)
	require.NoError(t, err)

	// 1. Partial refund (40%) -> reverses 8, then remaining to 100% with shortfall (balance=5 < 12).
	affRepo := &reversalTestAffiliateRepo{
		reversedSum: map[int64]float64{},
		inviterBal:  13, // 8 deducted on 40%, leaving 5; remaining 12 yields shortfall 7
	}
	affSvc := NewAffiliateService(affRepo, nil, nil, nil)
	ord1 := createRefundSecurityOrder(t, ctx, client, user, inst, "aff-rev-1", 100, OrderStatusRefunding)
	paySvc := &PaymentService{entClient: client, affiliateService: affSvc}

	_, err = paySvc.markRefundOk(ctx, &RefundPlan{OrderID: ord1.ID, Order: ord1, RefundAmount: 40, Reason: "partial"})
	require.NoError(t, err)
	require.InDelta(t, 5.0, affRepo.inviterBal, 1e-9)

	// Re-apply full refund (100%): delta is 12, balance clamped at 0, shortfall=7 audited.
	_, err = paySvc.markRefundOk(ctx, &RefundPlan{OrderID: ord1.ID, Order: ord1, RefundAmount: 100, Reason: "rest"})
	require.NoError(t, err)
	require.Zero(t, affRepo.inviterBal)
	require.InDelta(t, 7.0, affRepo.shortfall, 1e-9)

	shortfallExists, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(ord1.ID, 10)), paymentauditlog.ActionEQ(auditAffiliateRebateShortfall)).
		Exist(ctx)
	require.NoError(t, err)
	require.True(t, shortfallExists)

	// 2. Retry compensation path when initial reversal fails after retries.
	origDelays := subsiteRebateReversalRetryDelays
	subsiteRebateReversalRetryDelays = []time.Duration{0, 0}
	defer func() { subsiteRebateReversalRetryDelays = origDelays }()

	affRepo2 := &reversalTestAffiliateRepo{
		reversedSum: map[int64]float64{},
		inviterBal:  50,
		failFirst:   true,
	}
	paySvc2 := &PaymentService{entClient: client, affiliateService: NewAffiliateService(affRepo2, nil, nil, nil)}
	ord2 := createRefundSecurityOrder(t, ctx, client, user, inst, "aff-rev-2", 100, OrderStatusRefunding)
	_, err = paySvc2.markRefundOk(ctx, &RefundPlan{OrderID: ord2.ID, Order: ord2, RefundAmount: 100, Reason: "retryable"})
	require.NoError(t, err)

	failedExists, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(ord2.ID, 10)), paymentauditlog.ActionEQ(auditAffiliateRebateReversalFailed)).
		Exist(ctx)
	require.NoError(t, err)
	require.True(t, failedExists)

	recovered, err := paySvc2.RetryFailedAffiliateRebateReversals(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, recovered)
	require.InDelta(t, 30.0, affRepo2.inviterBal, 1e-9)
}

func TestRefundBlockedWhenInvoiceLockedAndUnblockedWhenReleased(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	_, err := client.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS support_ticket_invoice_orders (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			ticket_id INTEGER NOT NULL,
			payment_order_id INTEGER NOT NULL,
			status TEXT NOT NULL DEFAULT 'active'
		)
	`)
	require.NoError(t, err)

	user, err := client.User.Create().
		SetEmail("invoice-lock@example.com").SetPasswordHash("hash").SetUsername("invoice-lock").SetBalance(200).Save(ctx)
	require.NoError(t, err)
	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).SetName("invoice-lock-prov").SetConfig("{}").
		SetSupportedTypes("stripe").SetEnabled(true).SetRefundEnabled(true).SetAllowUserRefund(true).Save(ctx)
	require.NoError(t, err)

	order := createRefundSecurityOrder(t, ctx, client, user, inst, "inv-1", 100, OrderStatusCompleted)
	_, err = client.ExecContext(ctx, `INSERT INTO support_ticket_invoice_orders (ticket_id, payment_order_id, status) VALUES (1, ?, 'active')`, order.ID)
	require.NoError(t, err)

	svc := &PaymentService{
		entClient: client,
		userRepo:  &mockUserRepo{getByIDUser: &User{ID: user.ID, Balance: 200}},
	}

	err = svc.RequestRefund(ctx, order.ID, user.ID, "invoiced")
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	_, _, err = svc.PrepareRefund(ctx, order.ID, 0, "invoiced", true, true)
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	_, err = svc.ExecuteRefund(ctx, &RefundPlan{OrderID: order.ID, Order: order})
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	// Releasing the invoice lock allows RequestRefund to proceed.
	_, err = client.ExecContext(ctx, `UPDATE support_ticket_invoice_orders SET status = 'released' WHERE payment_order_id = ?`, order.ID)
	require.NoError(t, err)
	require.NoError(t, svc.RequestRefund(ctx, order.ID, user.ID, "released"))
}

func TestCheckDailyLimit_IncludesUnexpiredPendingOrders(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("daily-pending@example.com").SetPasswordHash("hash").SetUsername("daily-pending").Save(ctx)
	require.NoError(t, err)
	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).SetName("daily-pending-prov").SetConfig("{}").
		SetSupportedTypes("stripe").SetEnabled(true).Save(ctx)
	require.NoError(t, err)

	// Unexpired PENDING order of 80 today counts towards daily limit 100.
	_ = createRefundSecurityOrder(t, ctx, client, user, inst, "pend-unexp", 80, OrderStatusPending)
	// Expired PENDING order of 50 should NOT block.
	_, err = client.PaymentOrder.Create().
		SetUserID(user.ID).SetUserEmail(user.Email).SetUserName(user.Username).
		SetAmount(50).SetPayAmount(50).SetFeeRate(0).
		SetRechargeCode("SEC-PEND-EXP").SetOutTradeNo("sub2_sec_pend_exp").
		SetPaymentType(payment.TypeStripe).SetPaymentTradeNo("").
		SetOrderType(payment.OrderTypeBalance).SetStatus(OrderStatusPending).
		SetExpiresAt(time.Now().Add(-time.Minute)).
		SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		Save(ctx)
	require.NoError(t, err)

	svc := &PaymentService{entClient: client}
	tx, err := client.Tx(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback() }()

	// 80 (unexpired pending) + 30 > 100 => rejected.
	err = svc.checkDailyLimit(ctx, tx, user.ID, 30, 100)
	require.Error(t, err)
	require.Equal(t, "DAILY_LIMIT_EXCEEDED", infraerrors.Reason(err))

	// 80 + 20 <= 100 => allowed.
	require.NoError(t, svc.checkDailyLimit(ctx, tx, user.ID, 20, 100))
}

func TestRedeemAffiliateRebate_ExcludesSubsiteAndTeamTracks(t *testing.T) {
	affRepo := &reversalTestAffiliateRepo{
		eligibleMap: map[int64]bool{
			101: false, // subsite / team user
			102: true,
		},
	}
	affSvc := NewAffiliateService(affRepo, nil, nil, nil)

	require.False(t, affSvc.IsUserEligibleForMainAffiliate(context.Background(), 101))
	require.True(t, affSvc.IsUserEligibleForMainAffiliate(context.Background(), 102))

	redeemSvc := &RedeemService{affiliateService: affSvc}
	// Should safely short-circuit for excluded user without panicking on missing affSvc internals.
	redeemSvc.tryAccrueAffiliateRebateForRedeem(context.Background(), 101, 100)
}

func TestPaymentResumeService_RejectsNonPositiveExpiry(t *testing.T) {
	svc := NewPaymentResumeService([]byte("0123456789abcdef0123456789abcdef"))

	// Issuing with negative ExpiresAt assigns default positive TTL rather than creating a non-expiring token.
	tok, err := svc.CreateToken(ResumeTokenClaims{OrderID: 12, ExpiresAt: -1})
	require.NoError(t, err)
	claims, err := svc.ParseToken(tok)
	require.NoError(t, err)
	require.Greater(t, claims.ExpiresAt, time.Now().Unix())

	// Manually signed token with ExpiresAt <= 0 must be rejected at verification.
	forgedZero, err := svc.createSignedToken(ResumeTokenClaims{OrderID: 12, IssuedAt: 100, ExpiresAt: 0})
	require.NoError(t, err)
	_, err = svc.ParseToken(forgedZero)
	require.Error(t, err)
	require.Equal(t, "INVALID_RESUME_TOKEN", infraerrors.Reason(err))

	forgedNeg, err := svc.createSignedToken(WeChatPaymentResumeClaims{
		TokenType: wechatPaymentResumeTokenType, OpenID: "o1", IssuedAt: 100, ExpiresAt: -10,
	})
	require.NoError(t, err)
	_, err = svc.ParseWeChatPaymentResumeToken(forgedNeg)
	require.Error(t, err)
	require.Equal(t, "INVALID_WECHAT_PAYMENT_RESUME_TOKEN", infraerrors.Reason(err))
}

func TestPointsAdvisoryLockKeysAndNormalization(t *testing.T) {
	k1 := pointsAdvisoryLockID(pointsUserLockKey(100))
	k2 := pointsAdvisoryLockID(pointsUserLockKey(101))
	require.NotEqual(t, k1, k2)
	require.NotZero(t, k1)
	require.NotZero(t, k2)

	normalized := normalizePointsLockKeys([]string{"user:1", "identity:a:b:c", "user:1", "", "acct:x"})
	require.Equal(t, []string{"acct:x", "identity:a:b:c", "user:1"}, normalized)
}

type testTicketInvoiceCheckerRepo struct {
	TicketRepository
	locked   bool
	ticketNo string
	status   string
	err      error
}

func (r *testTicketInvoiceCheckerRepo) HasActiveOrIssuedInvoiceForOrder(_ context.Context, _ int64) (bool, string, string, error) {
	return r.locked, r.ticketNo, r.status, r.err
}

func TestRefundBlockedByIssuedInvoiceViaTicketRepoChecker(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)

	user, err := client.User.Create().
		SetEmail("issued-invoice@example.com").SetPasswordHash("hash").SetUsername("issued-invoice").SetBalance(200).Save(ctx)
	require.NoError(t, err)
	inst, err := client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeStripe).SetName("issued-invoice-prov").SetConfig("{}").
		SetSupportedTypes("stripe").SetEnabled(true).SetRefundEnabled(true).SetAllowUserRefund(true).Save(ctx)
	require.NoError(t, err)

	order := createRefundSecurityOrder(t, ctx, client, user, inst, "inv-issued-1", 100, OrderStatusCompleted)
	repoStub := &testTicketInvoiceCheckerRepo{
		locked:   true,
		ticketNo: "TK-INV-1",
		status:   "resolved",
	}

	svc := &PaymentService{
		entClient: client,
		userRepo:  &mockUserRepo{getByIDUser: &User{ID: user.ID, Balance: 200}},
	}
	svc.SetInvoiceFreezeChecker(ticketRepoInvoiceFreezeChecker{repo: repoStub})

	err = svc.RequestRefund(ctx, order.ID, user.ID, "issued invoice")
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	_, _, err = svc.PrepareRefund(ctx, order.ID, 0, "issued invoice", true, true)
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	_, err = svc.ExecuteRefund(ctx, &RefundPlan{OrderID: order.ID, Order: order})
	require.Equal(t, "ORDER_INVOICED", infraerrors.Reason(err))

	repoStub.locked = false
	require.NoError(t, svc.RequestRefund(ctx, order.ID, user.ID, "invoice cancelled"))
}

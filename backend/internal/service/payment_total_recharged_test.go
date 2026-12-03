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
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

func TestPaymentOrderTotalRechargedCreditExcludesBonus(t *testing.T) {
	balance := &dbent.PaymentOrder{OrderType: payment.OrderTypeBalance, Amount: 104, BonusAmount: 4}
	require.InDelta(t, 100, paymentOrderTotalRechargedCredit(balance), 1e-9)
	require.InDelta(t, 50, paymentOrderTotalRechargedRefundDebit(balance, 52), 1e-9)
	require.InDelta(t, 100, paymentOrderTotalRechargedRefundDebit(balance, 500), 1e-9)
	require.Zero(t, paymentOrderTotalRechargedRefundDebit(balance, 0))

	sub := &dbent.PaymentOrder{OrderType: payment.OrderTypeSubscription, Amount: 30}
	require.Zero(t, paymentOrderTotalRechargedCredit(sub))
	require.Zero(t, paymentOrderTotalRechargedCredit(nil))
}

func TestUserTotalRechargedAdjustClampsAtZero(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	u, err := client.User.Create().SetEmail("tr-clamp@example.com").SetPasswordHash("hash").SetUsername("tr-clamp").Save(ctx)
	require.NoError(t, err)

	require.NoError(t, addUserTotalRechargedTx(ctx, client, u.ID, 80))
	require.NoError(t, subtractUserTotalRechargedTx(ctx, client, u.ID, 30))
	got, err := client.User.Get(ctx, u.ID)
	require.NoError(t, err)
	require.InDelta(t, 50, got.TotalRecharged, 1e-9)

	require.NoError(t, subtractUserTotalRechargedTx(ctx, client, u.ID, 999))
	got, err = client.User.Get(ctx, u.ID)
	require.NoError(t, err)
	require.Zero(t, got.TotalRecharged)
}

func TestMarkRefundOkDebitsTotalRechargedProportionally(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	u, err := client.User.Create().SetEmail("tr-refund@example.com").SetPasswordHash("hash").SetUsername("tr-refund").SetTotalRecharged(300).Save(ctx)
	require.NoError(t, err)
	order, err := client.PaymentOrder.Create().
		SetUserID(u.ID).SetUserEmail(u.Email).SetUserName(u.Username).
		SetAmount(104).SetBonusAmount(4).SetPayAmount(100).SetFeeRate(0).
		SetRechargeCode("TR-REFUND-ORDER").SetOutTradeNo("sub2_tr_refund_order").
		SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo("trade-tr-refund").
		SetOrderType(payment.OrderTypeBalance).SetStatus(OrderStatusRefunding).
		SetExpiresAt(time.Now().Add(time.Hour)).SetPaidAt(time.Now()).
		SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		Save(ctx)
	require.NoError(t, err)

	svc := &PaymentService{entClient: client}
	res, err := svc.markRefundOk(ctx, &RefundPlan{OrderID: order.ID, Order: order, RefundAmount: 52, Reason: "partial"})
	require.NoError(t, err)
	require.True(t, res.Success)

	got, err := client.User.Get(ctx, u.ID)
	require.NoError(t, err)
	require.InDelta(t, 250, got.TotalRecharged, 1e-9)

	updated, err := client.PaymentOrder.Get(ctx, order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusPartiallyRefunded, updated.Status)
	n, err := client.PaymentAuditLog.Query().Where(paymentauditlog.OrderIDEQ(itoa64(order.ID)), paymentauditlog.ActionEQ("REFUND_SUCCESS")).Count(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, n)
}

func TestMarkCompletedCreditsTotalRechargedOnceExcludingBonus(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	u, err := client.User.Create().SetEmail("tr-complete@example.com").SetPasswordHash("hash").SetUsername("tr-complete").Save(ctx)
	require.NoError(t, err)
	order, err := client.PaymentOrder.Create().
		SetUserID(u.ID).SetUserEmail(u.Email).SetUserName(u.Username).
		SetAmount(104).SetBonusAmount(4).SetPayAmount(100).SetFeeRate(0).
		SetRechargeCode("TR-COMPLETE-ORDER").SetOutTradeNo("sub2_tr_complete_order").
		SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo("trade-tr-complete").
		SetOrderType(payment.OrderTypeBalance).SetStatus(OrderStatusRecharging).
		SetExpiresAt(time.Now().Add(time.Hour)).SetPaidAt(time.Now()).
		SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		Save(ctx)
	require.NoError(t, err)

	svc := &PaymentService{entClient: client}
	lease := &paymentFulfillmentLease{version: order.UpdatedAt}
	require.NoError(t, svc.markCompleted(ctx, order, lease, "RECHARGE_SUCCESS"))
	// 重复调用不得重复累加 total_recharged
	require.NoError(t, svc.markCompleted(ctx, order, lease, "RECHARGE_SUCCESS"))

	got, err := client.User.Get(ctx, u.ID)
	require.NoError(t, err)
	require.InDelta(t, 100, got.TotalRecharged, 1e-9)
}

type flakyReversalSubsiteRepo struct {
	SubsiteRepository
	fail  atomic.Bool
	calls atomic.Int32
}

func (r *flakyReversalSubsiteRepo) ReverseOrderRebateOnRefundAtomic(_ context.Context, _ int64, _, _ float64, _ string) (int64, float64, error) {
	r.calls.Add(1)
	if r.fail.Load() {
		return 0, 0, errors.New("temporary db outage")
	}
	return 0, 0, nil
}

func TestReverseSubsiteRebateOnRefundAuditsFailureAndBackgroundRetryRecovers(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	u, err := client.User.Create().SetEmail("tr-rebate-retry@example.com").SetPasswordHash("hash").SetUsername("tr-rebate-retry").Save(ctx)
	require.NoError(t, err)
	order, err := client.PaymentOrder.Create().
		SetUserID(u.ID).SetUserEmail(u.Email).SetUserName(u.Username).
		SetAmount(200).SetPayAmount(200).SetRefundAmount(200).SetFeeRate(0).
		SetRechargeCode("TR-RETRY-ORDER").SetOutTradeNo("sub2_tr_retry_order").
		SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo("trade-tr-retry").
		SetOrderType(payment.OrderTypeBalance).SetStatus(OrderStatusRefunded).
		SetExpiresAt(time.Now().Add(time.Hour)).SetPaidAt(time.Now()).
		SetClientIP("127.0.0.1").SetSrcHost("api.example.com").
		Save(ctx)
	require.NoError(t, err)

	origDelays := subsiteRebateReversalRetryDelays
	subsiteRebateReversalRetryDelays = []time.Duration{0, 0, 0}
	t.Cleanup(func() { subsiteRebateReversalRetryDelays = origDelays })

	repo := &flakyReversalSubsiteRepo{}
	repo.fail.Store(true)
	svc := &PaymentService{
		entClient:      client,
		subsiteService: &SubsiteService{repo: repo},
	}

	svc.reverseSubsiteRebateOnRefund(ctx, &RefundPlan{OrderID: order.ID, Order: order, RefundAmount: 200, Reason: "refund"})
	require.Equal(t, int32(3), repo.calls.Load())

	failedCount, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(itoa64(order.ID)), paymentauditlog.ActionEQ(auditSubsiteRebateReversalFailed)).
		Count(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, failedCount)

	// 故障恢复后，后台周期任务应补冲回一次并写入 RECOVERED 标记
	repo.fail.Store(false)
	recovered, err := svc.RetryFailedSubsiteRebateReversals(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, recovered)
	require.Equal(t, int32(4), repo.calls.Load())

	recoveredCount, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(itoa64(order.ID)), paymentauditlog.ActionEQ(auditSubsiteRebateReversalRecovered)).
		Count(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, recoveredCount)

	// 再次运行幂等跳过
	recoveredAgain, err := svc.RetryFailedSubsiteRebateReversals(ctx)
	require.NoError(t, err)
	require.Equal(t, 0, recoveredAgain)
	require.Equal(t, int32(4), repo.calls.Load())
}

func itoa64(v int64) string {
	return strconv.FormatInt(v, 10)
}

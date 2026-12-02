//go:build unit

package service

import (
	"context"
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/stretchr/testify/require"
)

type easyPayVerificationFixture struct {
	service      *PaymentService
	client       *dbent.Client
	order        *dbent.PaymentOrder
	notification *payment.PaymentNotification
	response     map[string]any
	queries      atomic.Int32
	credited     float64
	creditCalls  int
	redeemRepo   *paymentFulfillmentRedeemRepo
}

func newEasyPayVerificationFixture(t *testing.T, handler func(http.ResponseWriter, *http.Request)) *easyPayVerificationFixture {
	t.Helper()
	f := &easyPayVerificationFixture{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.queries.Add(1)
		if err := r.ParseForm(); err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if r.Method != http.MethodPost || r.URL.Path != "/api.php" || r.Form.Get("act") != "order" ||
			r.Form.Get("out_trade_no") != f.order.OutTradeNo || r.Form.Get("pid") != "merchant-original" || r.Form.Get("key") != "test-original-key" {
			t.Error("upstream verification did not use the original order and merchant configuration")
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if handler != nil {
			handler(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(f.response)
	}))
	t.Cleanup(server.Close)
	ctx := context.Background()
	f.client = newPaymentConfigServiceTestClient(t)
	ensurePaymentAuditOrderActionUniqueIndex(t, ctx, f.client)
	instance, err := f.client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeEasyPay).
		SetName("original-merchant").
		SetConfig(encryptWebhookProviderConfig(t, map[string]string{
			"pid": "merchant-original", "pkey": "test-original-key", "apiBase": server.URL,
			"notifyUrl": "https://site.example/notify", "returnUrl": "https://site.example/payment/result",
		})).
		SetSupportedTypes(payment.TypeAlipay).
		SetEnabled(false).
		Save(ctx)
	require.NoError(t, err)
	// A different current merchant must never be selected for an old order.
	_, err = f.client.PaymentProviderInstance.Create().
		SetProviderKey(payment.TypeEasyPay).
		SetName("current-route-must-not-be-used").
		SetConfig("{}").SetSupportedTypes(payment.TypeAlipay).SetEnabled(true).Save(ctx)
	require.NoError(t, err)
	f.order = createPaymentFulfillmentSubscriptionOrder(t, ctx, f.client, OrderStatusPending, time.Now())
	f.order, err = f.client.PaymentOrder.UpdateOneID(f.order.ID).
		SetOrderType(payment.OrderTypeBalance).ClearPlanID().ClearSubscriptionGroupID().ClearSubscriptionDays().
		SetProviderKey(payment.TypeEasyPay).SetProviderInstanceID(strconv.FormatInt(instance.ID, 10)).
		SetPaymentTradeNo("").ClearPaidAt().
		SetProviderSnapshot(map[string]any{
			"schema_version": 1, "provider_instance_id": strconv.FormatInt(instance.ID, 10),
			"provider_key": payment.TypeEasyPay, "merchant_id": "merchant-original", "currency": "CNY",
		}).Save(ctx)
	require.NoError(t, err)
	f.redeemRepo = &paymentFulfillmentRedeemRepo{}
	userRepo := &mockUserRepo{getByIDUser: &User{ID: f.order.UserID}}
	userRepo.updateBalanceFn = func(_ context.Context, id int64, amount float64) error {
		require.Equal(t, f.order.UserID, id)
		f.creditCalls++
		f.credited += amount
		return nil
	}
	cache := &paymentFulfillmentRedeemCacheStub{}
	f.service = &PaymentService{
		entClient: f.client, loadBalancer: newWebhookProviderTestLoadBalancer(f.client),
		redeemService: NewRedeemService(f.redeemRepo, userRepo, nil, cache, nil, f.client, nil, nil), userRepo: userRepo,
	}
	f.notification = &payment.PaymentNotification{
		TradeNo: "verified-provider-transaction", OrderID: f.order.OutTradeNo,
		Amount: f.order.PayAmount, Status: payment.NotificationStatusSuccess,
		Metadata: map[string]string{"pid": "merchant-original"},
	}
	f.response = map[string]any{
		"code": 1, "status": 1, "pid": "merchant-original", "out_trade_no": f.order.OutTradeNo,
		"trade_no": f.notification.TradeNo, "money": strconv.FormatFloat(f.order.PayAmount, 'f', 2, 64),
	}
	return f
}

func (f *easyPayVerificationFixture) assertNotCredited(t *testing.T) {
	t.Helper()
	order, err := f.client.PaymentOrder.Get(context.Background(), f.order.ID)
	require.NoError(t, err)
	require.Equal(t, f.order.Status, order.Status)
	require.Equal(t, f.order.PaidAt, order.PaidAt)
	require.Zero(t, f.credited)
	require.Zero(t, f.creditCalls)
	require.Zero(t, f.redeemRepo.createCalls)
	require.Empty(t, f.redeemRepo.useCalls)
	count, err := f.client.PaymentAuditLog.Query().Where(
		paymentauditlog.OrderIDEQ(strconv.FormatInt(f.order.ID, 10)),
		paymentauditlog.ActionIn("ORDER_PAID", "RECHARGE_SUCCESS"),
	).Count(context.Background())
	require.NoError(t, err)
	require.Zero(t, count)
}

func TestEasyPayPaymentNotificationRejectsUnverifiedPaymentsBeforeCredit(t *testing.T) {
	cases := []struct {
		name string
		edit func(*easyPayVerificationFixture)
	}{
		{"not paid", func(f *easyPayVerificationFixture) { f.response["status"] = 0 }},
		{"order not found", func(f *easyPayVerificationFixture) { f.response = map[string]any{"code": -1, "msg": "order not found"} }},
		{"missing upstream order", func(f *easyPayVerificationFixture) { delete(f.response, "out_trade_no") }},
		{"wrong upstream order", func(f *easyPayVerificationFixture) { f.response["out_trade_no"] = "another-order" }},
		{"missing upstream merchant", func(f *easyPayVerificationFixture) { delete(f.response, "pid") }},
		{"wrong upstream merchant", func(f *easyPayVerificationFixture) { f.response["pid"] = "another-merchant" }},
		{"missing upstream transaction", func(f *easyPayVerificationFixture) { delete(f.response, "trade_no") }},
		{"forged callback transaction", func(f *easyPayVerificationFixture) { f.notification.TradeNo = "UNVERIFIED_TRANSACTION" }},
		{"empty callback transaction", func(f *easyPayVerificationFixture) { f.notification.TradeNo = "" }},
		{"missing callback merchant", func(f *easyPayVerificationFixture) { delete(f.notification.Metadata, "pid") }},
		{"wrong callback merchant", func(f *easyPayVerificationFixture) { f.notification.Metadata["pid"] = "another-merchant" }},
		{"missing upstream amount", func(f *easyPayVerificationFixture) { delete(f.response, "money") }},
		{"one cent mismatch", func(f *easyPayVerificationFixture) { f.response["money"] = "79.99" }},
		{"excess amount precision", func(f *easyPayVerificationFixture) { f.response["money"] = "80.001" }},
		{"original instance missing", func(f *easyPayVerificationFixture) {
			id, err := strconv.ParseInt(*f.order.ProviderInstanceID, 10, 64)
			require.NoError(t, err)
			require.NoError(t, f.client.PaymentProviderInstance.DeleteOneID(id).Exec(context.Background()))
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newEasyPayVerificationFixture(t, nil)
			tc.edit(f)
			require.Error(t, f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay))
			f.assertNotCredited(t)
		})
	}
}

func TestEasyPayPaymentNotificationUpstreamTransportFailureDoesNotCredit(t *testing.T) {
	f := newEasyPayVerificationFixture(t, func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "untrusted upstream detail", http.StatusBadGateway)
	})
	err := f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay)
	require.ErrorContains(t, err, "verification failed")
	require.NotContains(t, err.Error(), "untrusted upstream detail")
	f.assertNotCredited(t)
}

func TestEasyPayPaymentNotificationHonorsCallerCancellationWithoutCredit(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	release := make(chan struct{})
	f := newEasyPayVerificationFixture(t, func(w http.ResponseWriter, r *http.Request) {
		cancel()
		select {
		case <-r.Context().Done():
		case <-release:
		}
	})
	defer close(release)
	start := time.Now()
	require.Error(t, f.service.HandlePaymentNotification(ctx, f.notification, payment.TypeEasyPay))
	require.ErrorIs(t, ctx.Err(), context.Canceled)
	require.Less(t, time.Since(start), 2*time.Second)
	require.EqualValues(t, 1, f.queries.Load())
	f.assertNotCredited(t)
}

func TestEasyPayPaymentNotificationVerifiedPaymentCreditsExactlyOnce(t *testing.T) {
	f := newEasyPayVerificationFixture(t, nil)
	for i := 0; i < 2; i++ {
		require.NoError(t, f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay))
	}
	order, err := f.client.PaymentOrder.Get(context.Background(), f.order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusCompleted, order.Status)
	require.Equal(t, f.notification.TradeNo, order.PaymentTradeNo)
	require.Equal(t, f.order.Amount, f.credited)
	require.Equal(t, 1, f.creditCalls)
	require.Equal(t, 1, f.redeemRepo.createCalls)
	require.Len(t, f.redeemRepo.useCalls, 1)
	require.EqualValues(t, 1, f.queries.Load(), "completed replay does not depend on the provider or credit twice")
	paid, err := f.client.PaymentAuditLog.Query().Where(
		paymentauditlog.OrderIDEQ(strconv.FormatInt(order.ID, 10)), paymentauditlog.ActionEQ("ORDER_PAID"),
	).Count(context.Background())
	require.NoError(t, err)
	require.Equal(t, 1, paid)
}

func TestEasyPayPaymentNotificationLegacyTradePlaceholderUsesVerifiedTransaction(t *testing.T) {
	f := newEasyPayVerificationFixture(t, nil)
	var err error
	f.order, err = f.client.PaymentOrder.UpdateOneID(f.order.ID).
		SetPaymentTradeNo(f.order.OutTradeNo).Save(context.Background())
	require.NoError(t, err)
	require.NoError(t, f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay))
	order, err := f.client.PaymentOrder.Get(context.Background(), f.order.ID)
	require.NoError(t, err)
	require.Equal(t, OrderStatusCompleted, order.Status)
	require.Equal(t, f.notification.TradeNo, order.PaymentTradeNo)
	require.Equal(t, f.order.Amount, f.credited)
	require.Equal(t, 1, f.creditCalls)
	require.EqualValues(t, 1, f.queries.Load())
}

func TestEasyPayPaymentNotificationFinalizedReplayDoesNotDependOnUpstream(t *testing.T) {
	for _, status := range []string{OrderStatusCompleted, OrderStatusRefunded} {
		t.Run(status, func(t *testing.T) {
			f := newEasyPayVerificationFixture(t, func(w http.ResponseWriter, _ *http.Request) {
				http.Error(w, "provider unavailable", http.StatusServiceUnavailable)
			})
			var err error
			f.order, err = f.client.PaymentOrder.UpdateOneID(f.order.ID).
				SetStatus(status).SetPaymentTradeNo(f.notification.TradeNo).SetPaidAt(time.Now()).Save(context.Background())
			require.NoError(t, err)
			require.NoError(t, f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay))
			require.Zero(t, f.queries.Load())
			f.assertNotCredited(t)
		})
	}
}

func TestEasyPayPaymentNotificationFulfillmentRetryRequiresUpstreamVerification(t *testing.T) {
	for _, status := range []string{OrderStatusFailed, OrderStatusPaid, OrderStatusRecharging} {
		t.Run(status, func(t *testing.T) {
			f := newEasyPayVerificationFixture(t, nil)
			f.response["status"] = 0
			var err error
			f.order, err = f.client.PaymentOrder.UpdateOneID(f.order.ID).
				SetStatus(status).SetPaymentTradeNo(f.notification.TradeNo).SetPaidAt(time.Now()).Save(context.Background())
			require.NoError(t, err)
			require.Error(t, f.service.HandlePaymentNotification(context.Background(), f.notification, payment.TypeEasyPay))
			require.EqualValues(t, 1, f.queries.Load())
			f.assertNotCredited(t)
		})
	}
}

func TestValidateEasyPayVerifiedPaymentFailsClosed(t *testing.T) {
	order := &dbent.PaymentOrder{OutTradeNo: "local-order", PayAmount: 80}
	base := payment.QueryOrderResponse{
		TradeNo: "provider-trade", Amount: 80, Status: payment.ProviderStatusPaid,
		Metadata: map[string]string{"pid": "original-merchant", "out_trade_no": "local-order"},
	}
	require.NoError(t, validateEasyPayVerifiedPayment(order, "provider-trade", 80, "original-merchant", &base))
	require.Error(t, validateEasyPayVerifiedPayment(order, "provider-trade", 80, "original-merchant", nil))
	for _, invalid := range []float64{0, -1, math.NaN(), math.Inf(1), 79.99, 80.001} {
		response := base
		response.Amount = invalid
		require.Error(t, validateEasyPayVerifiedPayment(order, "provider-trade", 80, "original-merchant", &response))
	}
	order.PaymentTradeNo = order.OutTradeNo
	require.NoError(t, validateEasyPayVerifiedPayment(order, "provider-trade", 80, "original-merchant", &base))
	order.PaymentTradeNo = "different-stored-transaction"
	require.ErrorContains(t, validateEasyPayVerifiedPayment(order, "provider-trade", 80, "original-merchant", &base), "stored transaction")
}

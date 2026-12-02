//go:build unit

package handler

import (
	"context"
	"crypto/md5"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/enttest"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

// Exercise the real HTTP entry, provider, stored-order verification and balance
// fulfillment together. A second generic confirmation would either query twice
// or make finalized callback acknowledgments depend on the upstream being online.
func TestEasyPayNotifyQueriesOnceAndAcknowledgesFinalizedOrdersOffline(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, initialStatus := range []string{service.OrderStatusPending, service.OrderStatusCompleted, service.OrderStatusRefunded} {
		t.Run(initialStatus, func(t *testing.T) {
			ctx := context.Background()
			db, err := sql.Open("sqlite", "file:"+strings.ReplaceAll(t.Name(), "/", "_")+"?mode=memory&cache=shared")
			require.NoError(t, err)
			t.Cleanup(func() { _ = db.Close() })
			_, err = db.Exec("PRAGMA foreign_keys = ON")
			require.NoError(t, err)
			client := enttest.NewClient(t, enttest.WithOptions(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))))
			t.Cleanup(func() { _ = client.Close() })
			_, err = client.ExecContext(ctx, "CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_audit_logs_order_action_uniq ON payment_audit_logs(order_id, action)")
			require.NoError(t, err)

			const merchant = "test-original-merchant"
			const merchantKey = "test-only-easypay-key"
			const orderID = "sub2_webhook_original_order"
			const tradeNo = "test-upstream-transaction"
			var queries atomic.Int32
			var offline atomic.Bool
			offline.Store(initialStatus != service.OrderStatusPending)
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				queries.Add(1)
				if offline.Load() {
					http.Error(w, "provider unavailable", http.StatusServiceUnavailable)
					return
				}
				if !assert.NoError(t, r.ParseForm()) {
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				for key, value := range map[string]string{"act": "order", "pid": merchant, "key": merchantKey, "out_trade_no": orderID} {
					assert.Equal(t, value, r.URL.Query().Get(key))
					assert.Equal(t, value, r.PostForm.Get(key))
				}
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{"code": "1", "status": "1", "pid": merchant, "out_trade_no": orderID, "trade_no": tradeNo, "money": "80.00"})
			}))
			t.Cleanup(upstream.Close)
			const encryptionKey = "0123456789abcdef0123456789abcdef"
			config, err := json.Marshal(map[string]string{"pid": merchant, "pkey": merchantKey, "apiBase": upstream.URL, "notifyUrl": "https://site.example/notify", "returnUrl": "https://site.example/result"})
			require.NoError(t, err)
			encrypted, err := payment.Encrypt(string(config), []byte(encryptionKey))
			require.NoError(t, err)
			instance, err := client.PaymentProviderInstance.Create().SetProviderKey(payment.TypeEasyPay).SetName("original-merchant").SetConfig(encrypted).SetSupportedTypes(payment.TypeAlipay).SetEnabled(false).Save(ctx)
			require.NoError(t, err)
			user, err := client.User.Create().SetEmail("webhook@example.com").SetPasswordHash("hash").SetUsername("webhook-user").SetBalance(20).Save(ctx)
			require.NoError(t, err)
			order, err := client.PaymentOrder.Create().
				SetUserID(user.ID).SetUserEmail(user.Email).SetUserName(user.Username).
				SetAmount(80).SetPayAmount(80).SetFeeRate(0).SetRechargeCode("PAY-WEBHOOK").
				SetOutTradeNo(orderID).SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo(tradeNo).
				SetOrderType(payment.OrderTypeBalance).SetStatus(initialStatus).
				SetExpiresAt(time.Now().Add(time.Hour)).SetClientIP("127.0.0.1").SetSrcHost("site.example").
				SetProviderKey(payment.TypeEasyPay).SetProviderInstanceID(strconv.FormatInt(instance.ID, 10)).
				SetProviderSnapshot(map[string]any{"schema_version": 1, "provider_instance_id": strconv.FormatInt(instance.ID, 10), "provider_key": payment.TypeEasyPay, "merchant_id": merchant, "currency": "CNY"}).Save(ctx)
			require.NoError(t, err)
			users := repository.NewUserRepository(client, db)
			redeems := service.NewRedeemService(repository.NewRedeemCodeRepository(client), users, nil, nil, nil, client, nil, nil)
			registry := payment.NewRegistry()
			payments := service.NewPaymentService(client, registry, payment.NewDefaultLoadBalancer(client, []byte(encryptionKey)), redeems, nil, nil, users, nil, nil)
			h := NewPaymentWebhookHandler(payments, registry)
			router := gin.New()
			router.POST("/notify", h.EasyPayNotify)
			values := url.Values{"pid": {merchant}, "trade_no": {tradeNo}, "out_trade_no": {orderID}, "type": {payment.TypeAlipay}, "name": {"Test balance recharge"}, "money": {"80.00"}, "trade_status": {"TRADE_SUCCESS"}}
			keys := make([]string, 0, len(values))
			for key := range values {
				keys = append(keys, key)
			}
			sort.Strings(keys)
			pairs := make([]string, 0, len(keys))
			for _, key := range keys {
				pairs = append(pairs, key+"="+values.Get(key))
			}
			signature := md5.Sum([]byte(strings.Join(pairs, "&") + merchantKey))
			values.Set("sign", hex.EncodeToString(signature[:]))
			values.Set("sign_type", "MD5")
			notify := func() {
				r := httptest.NewRequest(http.MethodPost, "/notify", strings.NewReader(values.Encode()))
				r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
				w := httptest.NewRecorder()
				router.ServeHTTP(w, r)
				require.Equal(t, http.StatusOK, w.Code, w.Body.String())
				require.Equal(t, "success", w.Body.String())
			}
			notify()
			wantStatus, wantBalance, wantQueries, wantCodes := initialStatus, float64(20), int32(0), 0
			if initialStatus == service.OrderStatusPending {
				wantStatus, wantBalance, wantQueries, wantCodes = service.OrderStatusCompleted, 100, 1, 1
			}
			require.Equal(t, wantQueries, queries.Load(), "one upstream query for a new order; none for a finalized order")
			// A repeated genuine callback must ACK even while the provider returns 503.
			offline.Store(true)
			notify()
			require.Equal(t, wantQueries, queries.Load(), "finalized replay must not query the provider")
			reloaded, err := client.PaymentOrder.Get(ctx, order.ID)
			require.NoError(t, err)
			require.Equal(t, wantStatus, reloaded.Status)
			reloadedUser, err := client.User.Get(ctx, user.ID)
			require.NoError(t, err)
			require.Equal(t, wantBalance, reloadedUser.Balance, "callbacks must credit at most once")
			codes, err := client.RedeemCode.Query().Count(ctx)
			require.NoError(t, err)
			require.Equal(t, wantCodes, codes)
		})
	}
}

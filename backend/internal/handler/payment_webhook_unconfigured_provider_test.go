//go:build unit

package handler

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/enttest"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

// A webhook for a provider that is not configured must be rejected (400), not
// silently acknowledged with 200. Regression for 2026-12-15 audit F-8.
func TestUnconfiguredProviderWebhookIsRejected(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, err := sql.Open("sqlite", "file:"+strings.ReplaceAll(t.Name(), "/", "_")+"?mode=memory&cache=shared&_fk=1")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	client := enttest.NewClient(t, enttest.WithOptions(dbent.Driver(entsql.OpenDB(dialect.SQLite, db))))
	t.Cleanup(func() { _ = client.Close() })

	users := repository.NewUserRepository(client, db)
	redeems := service.NewRedeemService(repository.NewRedeemCodeRepository(client), users, nil, nil, nil, client, nil, nil)
	registry := payment.NewRegistry()
	payments := service.NewPaymentService(client, registry, payment.NewDefaultLoadBalancer(client, []byte("0123456789abcdef0123456789abcdef")), redeems, nil, nil, users, nil, nil)
	h := NewPaymentWebhookHandler(payments, registry)

	router := gin.New()
	router.POST("/alipay", h.AlipayNotify)
	router.POST("/stripe", h.StripeWebhook)
	router.POST("/airwallex", h.AirwallexWebhook)

	for _, path := range []string{"/alipay", "/stripe", "/airwallex"} {
		t.Run(path, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, path, strings.NewReader("out_trade_no=sub2_fake&money=1.00&trade_status=TRADE_SUCCESS&sign=deadbeef&sign_type=MD5"))
			r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, r)
			require.Equal(t, http.StatusBadRequest, w.Code, "unconfigured provider webhook must be rejected")
			require.NotEqual(t, "success", strings.TrimSpace(w.Body.String()))
		})
	}
}

//go:build unit

package admin

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	_ "github.com/Wei-Shaw/sub2api/ent/runtime"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func newAdminPaymentTestEntClient(t *testing.T) *dbent.Client {
	t.Helper()
	dbName := fmt.Sprintf(
		"file:%s?mode=memory&cache=shared",
		strings.NewReplacer("/", "_", " ", "_").Replace(t.Name()),
	)
	db, err := sql.Open("sqlite", dbName)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	_, err = db.Exec("PRAGMA foreign_keys = ON")
	require.NoError(t, err)

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.SQLite, db)))
	require.NoError(t, client.Schema.Create(context.Background()))
	t.Cleanup(func() { _ = client.Close() })
	return client
}

func TestPaymentHandler_CreateAndUpdateProviderMaskSecretsAndEncryptAtRest(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	client := newAdminPaymentTestEntClient(t)
	masterKey := []byte("0123456789abcdef0123456789abcdef")

	configSvc := service.NewPaymentConfigService(client, nil, masterKey)
	lb := payment.NewDefaultLoadBalancer(client, masterKey)
	paySvc := service.NewPaymentService(client, payment.NewRegistry(), lb, nil, nil, configSvc, nil, nil, nil)
	h := NewPaymentHandler(paySvc, configSvc)

	// 1. CreateProvider must encrypt config in DB (enc:v1:) and omit pkey in HTTP response.
	createBody, err := json.Marshal(map[string]any{
		"provider_key":    payment.TypeEasyPay,
		"name":            "SJ01-Encrypted",
		"supported_types": []string{payment.TypeAlipay},
		"enabled":         true,
		"config": map[string]string{
			"pid":       "SJ01",
			"pkey":      "test-secret-merchant-pkey-value",
			"apiBase":   "https://pay.example.com",
			"notifyUrl": "https://merchant.example.com/notify",
			"returnUrl": "https://merchant.example.com/return",
		},
	})
	require.NoError(t, err)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/admin/payment/providers", bytes.NewReader(createBody))
	c.Request.Header.Set("Content-Type", "application/json")
	h.CreateProvider(c)

	require.Equal(t, http.StatusCreated, w.Code)
	require.NotContains(t, w.Body.String(), "test-secret-merchant-pkey-value")
	require.NotContains(t, w.Body.String(), payment.ProviderConfigEncV1Prefix)

	var createEnvelope struct {
		Code int                              `json:"code"`
		Data service.ProviderInstanceResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &createEnvelope))
	require.Equal(t, "SJ01", createEnvelope.Data.Config["pid"])
	require.Empty(t, createEnvelope.Data.Config["pkey"])
	require.Equal(t, []string{payment.TypeAlipay}, createEnvelope.Data.SupportedTypes)

	stored, err := client.PaymentProviderInstance.Get(ctx, createEnvelope.Data.ID)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(stored.Config, payment.ProviderConfigEncV1Prefix))
	require.NotContains(t, stored.Config, "test-secret-merchant-pkey-value")

	// 2. UpdateProvider must also mask existing/updated secrets in HTTP response.
	updateBody, err := json.Marshal(map[string]any{
		"name": "SJ01-Renamed",
		"config": map[string]string{
			"pid":  "SJ01",
			"pkey": "", // preserve existing secret
		},
	})
	require.NoError(t, err)

	w2 := httptest.NewRecorder()
	c2, _ := gin.CreateTestContext(w2)
	c2.Params = gin.Params{{Key: "id", Value: strconv.FormatInt(createEnvelope.Data.ID, 10)}}
	c2.Request = httptest.NewRequest(http.MethodPut, "/api/v1/admin/payment/providers/"+strconv.FormatInt(createEnvelope.Data.ID, 10), bytes.NewReader(updateBody))
	c2.Request.Header.Set("Content-Type", "application/json")
	h.UpdateProvider(c2)

	require.Equal(t, http.StatusOK, w2.Code)
	require.NotContains(t, w2.Body.String(), "test-secret-merchant-pkey-value")
	require.NotContains(t, w2.Body.String(), payment.ProviderConfigEncV1Prefix)

	var updateEnvelope struct {
		Code int                              `json:"code"`
		Data service.ProviderInstanceResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w2.Body.Bytes(), &updateEnvelope))
	require.Equal(t, "SJ01-Renamed", updateEnvelope.Data.Name)
	require.Empty(t, updateEnvelope.Data.Config["pkey"])

	// Verify secret was preserved in DB when empty string was submitted.
	lbCfg, err := lb.GetInstanceConfig(ctx, createEnvelope.Data.ID)
	require.NoError(t, err)
	require.Equal(t, "test-secret-merchant-pkey-value", lbCfg["pkey"])
}

func TestRedeemHandler_GetStatsReturnsAggregatedCounts(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	client := newAdminPaymentTestEntClient(t)

	_, err := client.RedeemCode.Create().
		SetCode("STAT-UNUSED-1").SetType(service.RedeemTypeBalance).SetValue(25).SetStatus(service.StatusUnused).Save(ctx)
	require.NoError(t, err)
	_, err = client.RedeemCode.Create().
		SetCode("STAT-USED-1").SetType(service.RedeemTypeBalance).SetValue(50).SetStatus(service.StatusUsed).Save(ctx)
	require.NoError(t, err)
	_, err = client.RedeemCode.Create().
		SetCode("STAT-EXPIRED-1").SetType(service.RedeemTypeConcurrency).SetValue(2).SetStatus(service.StatusExpired).Save(ctx)
	require.NoError(t, err)

	redeemRepo := repository.NewRedeemCodeRepository(client)
	redeemSvc := service.NewRedeemService(redeemRepo, nil, nil, nil, nil, client, nil, nil)
	h := &RedeemHandler{redeemService: redeemSvc}

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/admin/redeem-codes/stats", nil)
	h.GetStats(c)

	require.Equal(t, http.StatusOK, w.Code)
	var envelope struct {
		Code int `json:"code"`
		Data struct {
			TotalCodes            int64            `json:"total_codes"`
			ActiveCodes           int64            `json:"active_codes"`
			UsedCodes             int64            `json:"used_codes"`
			ExpiredCodes          int64            `json:"expired_codes"`
			TotalValueDistributed float64          `json:"total_value_distributed"`
			ByType                map[string]int64 `json:"by_type"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
	require.Equal(t, int64(3), envelope.Data.TotalCodes)
	require.Equal(t, int64(1), envelope.Data.ActiveCodes)
	require.Equal(t, int64(1), envelope.Data.UsedCodes)
	require.Equal(t, int64(1), envelope.Data.ExpiredCodes)
	require.InDelta(t, 50.0, envelope.Data.TotalValueDistributed, 1e-6)
	require.Equal(t, int64(2), envelope.Data.ByType["balance"])
	require.Equal(t, int64(1), envelope.Data.ByType["concurrency"])
}

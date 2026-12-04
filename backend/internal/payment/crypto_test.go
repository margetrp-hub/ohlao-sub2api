//go:build unit

package payment

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	_ "github.com/Wei-Shaw/sub2api/ent/runtime"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func newPaymentTestEntClient(t *testing.T) *dbent.Client {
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

func TestEncryptDecryptProviderConfig_V1AndLegacyPlaintextCompat(t *testing.T) {
	t.Parallel()

	masterKey := []byte("0123456789abcdef0123456789abcdef")
	wrongKey := []byte("fedcba9876543210fedcba9876543210")

	cfg := map[string]string{
		"pid":         "10086",
		"pkey":        "test-easypay-merchant-secret",
		"secret":      "test-generic-secret",
		"private_key": "test-private-key-material",
		"privateKey":  "test-camel-private-key-material",
	}

	encrypted, err := EncryptProviderConfig(cfg, masterKey)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(encrypted, ProviderConfigEncV1Prefix))
	require.NotContains(t, encrypted, "test-easypay-merchant-secret")
	require.NotContains(t, encrypted, "test-generic-secret")
	require.NotContains(t, encrypted, "test-private-key-material")
	require.NotContains(t, encrypted, "test-camel-private-key-material")

	// Decryption with valid master key succeeds.
	decrypted, err := DecryptProviderConfig(encrypted, masterKey)
	require.NoError(t, err)
	require.Equal(t, cfg, decrypted)

	// Load balancer decryptConfig shares v1 decryption.
	lb := NewDefaultLoadBalancer(nil, masterKey)
	lbCfg, err := lb.decryptConfig(encrypted)
	require.NoError(t, err)
	require.Equal(t, cfg, lbCfg)

	// Fail closed when key is missing or wrong for v1 ciphertext.
	_, err = DecryptProviderConfig(encrypted, nil)
	require.Error(t, err)
	_, err = DecryptProviderConfig(encrypted, wrongKey)
	require.Error(t, err)

	// Backward compatibility: unprefixed plaintext JSON (e.g., live SJ01) must still work even without key.
	sj01Plaintext := `{"pid":"SJ01","pkey":"sj01-legacy-key","apiBase":"https://pay.example.com"}`
	legacyCfg, err := DecryptProviderConfig(sj01Plaintext, nil)
	require.NoError(t, err)
	require.Equal(t, map[string]string{
		"pid":     "SJ01",
		"pkey":    "sj01-legacy-key",
		"apiBase": "https://pay.example.com",
	}, legacyCfg)

	legacyLbCfg, err := NewDefaultLoadBalancer(nil, masterKey).decryptConfig(sj01Plaintext)
	require.NoError(t, err)
	require.Equal(t, legacyCfg, legacyLbCfg)

	// Encrypt fails when master key is missing.
	_, err = EncryptProviderConfig(cfg, nil)
	require.Error(t, err)
}

func TestDefaultLoadBalancerSelectInstance_RejectsWhenAllExceedLimits(t *testing.T) {
	ctx := context.Background()
	client := newPaymentTestEntClient(t)
	masterKey := []byte("0123456789abcdef0123456789abcdef")

	encCfg, err := EncryptProviderConfig(map[string]string{"pid": "1001", "pkey": "test-pkey"}, masterKey)
	require.NoError(t, err)

	now := time.Now().UTC()
	_, err = client.PaymentProviderInstance.Create().
		SetProviderKey(TypeEasyPay).
		SetName("sj01-limited").
		SetConfig(encCfg).
		SetSupportedTypes(TypeAlipay).
		SetLimits(`{"alipay":{"singleMin":10,"singleMax":50}}`).
		SetEnabled(true).
		SetPaymentMode("").
		SetSortOrder(0).
		SetRefundEnabled(false).
		SetAllowUserRefund(false).
		SetCreatedAt(now).
		SetUpdatedAt(now).
		Save(ctx)
	require.NoError(t, err)

	lb := NewDefaultLoadBalancer(client, masterKey)

	// Within limits succeeds and decrypts v1 config.
	sel, err := lb.SelectInstance(ctx, TypeEasyPay, TypeAlipay, StrategyRoundRobin, 25)
	require.NoError(t, err)
	require.NotNil(t, sel)
	require.Equal(t, "test-pkey", sel.Config["pkey"])

	// Exceeding SingleMax must fail without falling back to the full list.
	sel, err = lb.SelectInstance(ctx, TypeEasyPay, TypeAlipay, StrategyRoundRobin, 100)
	require.Nil(t, sel)
	require.Error(t, err)
	require.True(t, errors.Is(err, ErrNoAvailableInstanceWithinLimits))

	// Below SingleMin must also fail without fallback.
	sel, err = lb.SelectInstance(ctx, TypeEasyPay, TypeAlipay, StrategyRoundRobin, 5)
	require.Nil(t, sel)
	require.Error(t, err)
	require.True(t, errors.Is(err, ErrNoAvailableInstanceWithinLimits))
}

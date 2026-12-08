//go:build unit

package service

import (
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestQuantizeUp8(t *testing.T) {
	require.Equal(t, 0.0, QuantizeUp8(0))
	require.Equal(t, 0.0, QuantizeUp8(-0.0001))
	require.InDelta(t, 0.00000002, QuantizeUp8(0.000000011), 1e-12)
	require.InDelta(t, 1.23456789, QuantizeUp8(1.23456789), 1e-12)
}

func TestComputeSelfOperatedBalanceSplit(t *testing.T) {
	fee, net := ComputeSelfOperatedBalanceSplit(10.0, 0.04)
	require.InDelta(t, 0.4, fee, 1e-9)
	require.InDelta(t, 9.6, net, 1e-9)

	// Fractional upward quantization at 8th decimal place
	fee2, net2 := ComputeSelfOperatedBalanceSplit(0.00000003, 0.04)
	require.Equal(t, 0.00000001, fee2)
	require.InDelta(t, 0.00000002, net2, 1e-12)

	feeZero, netZero := ComputeSelfOperatedBalanceSplit(0, 0.04)
	require.Equal(t, 0.0, feeZero)
	require.Equal(t, 0.0, netZero)
}

func TestComputeSelfOperatedBonusOwnerFee_DualTrackMax(t *testing.T) {
	// Regular multiplier (billed=2.0, base=1.0): 2.0 * 4% = 0.08 > 1.0 * 1% = 0.01
	feeRegular := ComputeSelfOperatedBonusOwnerFee(1.0, 2.0, 0.01, 0.04)
	require.InDelta(t, 0.08, feeRegular, 1e-9)

	// Extremely low multiplier evasion attempt (base=10.0, billed=0.1):
	// billed track = 0.1 * 4% = 0.004; base floor track = 10.0 * 1% = 0.10 => picks 0.10
	feeAntiBypass := ComputeSelfOperatedBonusOwnerFee(10.0, 0.1, 0.01, 0.04)
	require.InDelta(t, 0.10, feeAntiBypass, 1e-9)

	// Zero billed but positive base cost still hits base floor
	feeBaseOnly := ComputeSelfOperatedBonusOwnerFee(5.0, 0, 0.01, 0.04)
	require.InDelta(t, 0.05, feeBaseOnly, 1e-9)

	// Both zero => 0
	require.Equal(t, 0.0, ComputeSelfOperatedBonusOwnerFee(0, 0, 0.01, 0.04))
}

func TestSanitizeSelfOperatedCredentials_FiveAccountTypesAndSecurity(t *testing.T) {
	// 1. apikey
	creds, err := sanitizeSelfOperatedCredentials(AccountTypeAPIKey, map[string]any{
		"api_key":  "  sk-test-12345678  ",
		"base_url": "https://api.openai.com/v1",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "sk-test-12345678", creds["api_key"])
	require.Equal(t, "https://api.openai.com/v1", creds["base_url"])

	// 2. upstream requires base_url + api_key
	_, err = sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"api_key": "sk-upstream",
	}, nil, false)
	require.Error(t, err)

	credsUp, err := sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"api_key":  "sk-upstream-9999",
		"base_url": "https://relay.example.com/v1",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "https://relay.example.com/v1", credsUp["base_url"])

	// SSRF private loopback rejection
	_, err = sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"api_key":  "sk-local",
		"base_url": "http://127.0.0.1:8080/v1",
	}, nil, false)
	require.Error(t, err)

	// Same-origin path update keeps existing key
	sameOrigin, err := sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"base_url": "https://relay.example.com/v2",
	}, credsUp, true)
	require.NoError(t, err)
	require.Equal(t, "sk-upstream-9999", sameOrigin["api_key"])

	// Cross-origin base_url change without new secret is rejected to protect credentials
	_, err = sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"base_url": "https://evil.example.net/v1",
	}, credsUp, true)
	require.Error(t, err)

	// Cross-origin change with explicit new secret succeeds
	crossOriginWithKey, err := sanitizeSelfOperatedCredentials(AccountTypeUpstream, map[string]any{
		"base_url": "https://partner2.example.net/v1",
		"api_key":  "sk-new-partner-key",
	}, credsUp, true)
	require.NoError(t, err)
	require.Equal(t, "sk-new-partner-key", crossOriginWithKey["api_key"])

	// 3. oauth
	oauthCreds, err := sanitizeSelfOperatedCredentials(AccountTypeOAuth, map[string]any{
		"access_token":  "oa-access-token-abc",
		"refresh_token": "oa-refresh-token-xyz",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "oa-access-token-abc", oauthCreds["access_token"])

	// 4. setup-token
	setupCreds, err := sanitizeSelfOperatedCredentials(AccountTypeSetupToken, map[string]any{
		"session_key": "sk-ant-sid01-abcdef",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "sk-ant-sid01-abcdef", setupCreds["session_key"])

	// 5. bedrock (IAM AK/SK & apikey mode)
	bedrockIAM, err := sanitizeSelfOperatedCredentials(AccountTypeBedrock, map[string]any{
		"region":            "us-east-1",
		"access_key_id":     "AKIAIOSFODNN7EXAMPLE",
		"secret_access_key": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "iam", bedrockIAM["auth_mode"])

	bedrockAPI, err := sanitizeSelfOperatedCredentials(AccountTypeBedrock, map[string]any{
		"region":    "us-west-2",
		"auth_mode": "apikey",
		"api_key":   "bedrock-api-key-1234",
	}, nil, false)
	require.NoError(t, err)
	require.Equal(t, "apikey", bedrockAPI["auth_mode"])
}

func TestToSelfOperatedAccountItem_MasksCredentials(t *testing.T) {
	subsiteID := int64(8)
	acc := Account{
		ID:          101,
		SubsiteID:   &subsiteID,
		Name:        "Primary Key",
		Platform:    PlatformOpenAI,
		Type:        AccountTypeUpstream,
		Status:      StatusActive,
		Schedulable: true,
		Credentials: map[string]any{
			"api_key":  "sk-proj-secret-abcdef1234",
			"base_url": "https://api.example.com/v1",
		},
	}

	item := toSelfOperatedAccountItem(acc, []int64{11, 12})
	require.True(t, item.HasCredential)
	require.Equal(t, "sk-p****1234", item.MaskedCredential)
	require.NotContains(t, item.MaskedCredential, "secret-abcdef")
	require.Equal(t, "https://api.example.com/v1", item.BaseURL)
	require.Equal(t, []int64{11, 12}, item.GroupIDs)
	require.Equal(t, "****", maskCredentialSecret("short"))
}

func TestSubsiteBonusHoldStore_ConcurrentReserveAndIdempotentRelease(t *testing.T) {
	store := newSubsiteBonusHoldStore()
	const workers = 20
	const reservePerReq = 1.0
	const walletBalance = 5.0

	var wg sync.WaitGroup
	var successCount atomic.Int32
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			ok, _ := store.Reserve(77, 99, fmt.Sprintf("req-%d", idx), walletBalance, reservePerReq, time.Minute)
			if ok {
				successCount.Add(1)
			}
		}(i)
	}
	wg.Wait()

	require.Equal(t, int32(5), successCount.Load())
	require.InDelta(t, 5.0, store.HeldTotal(77, 99), 1e-9)

	// Releasing a held request twice must remain idempotent and free capacity for another reservation
	for i := 0; i < workers; i++ {
		reqID := fmt.Sprintf("req-%d", i)
		store.Release(77, 99, reqID)
		store.Release(77, 99, reqID)
	}
	require.Equal(t, 0.0, store.HeldTotal(77, 99))

	ok, held := store.Reserve(77, 99, "req-final", walletBalance, 4.5, time.Minute)
	require.True(t, ok)
	require.InDelta(t, 4.5, held, 1e-9)
}

func TestGroupSelfOperatedHelpers(t *testing.T) {
	subsiteID := int64(3)
	platformGrp := &Group{ID: 1, Platform: PlatformOpenAI}
	require.False(t, platformGrp.IsSelfOperated())
	require.False(t, platformGrp.IsSelfOperatedBonusOnly())
	require.False(t, platformGrp.IsSelfOperatedBalanceOnly())

	balGrp := &Group{ID: 2, SubsiteID: &subsiteID, SelfOperatedFundingMode: "balance_only"}
	require.True(t, balGrp.IsSelfOperated())
	require.True(t, balGrp.IsSelfOperatedBalanceOnly())
	require.False(t, balGrp.IsSelfOperatedBonusOnly())

	bonGrp := &Group{ID: 3, SubsiteID: &subsiteID, SelfOperatedFundingMode: "BONUS_ONLY"}
	require.True(t, bonGrp.IsSelfOperated())
	require.True(t, bonGrp.IsSelfOperatedBonusOnly())
	require.False(t, bonGrp.IsSelfOperatedBalanceOnly())
}

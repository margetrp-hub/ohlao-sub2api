//go:build unit

package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func newInboundTestSettingService(encryptionConfigured bool) *SettingService {
	cfg := &config.Config{
		Totp: config.TotpConfig{
			EncryptionKey:           "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			EncryptionKeyConfigured: encryptionConfigured,
		},
	}
	repo := &panelRateLimitSettingRepo{values: map[string]string{}}
	return NewSettingService(repo, cfg)
}

func TestInboundIPAccess_BlacklistAndProtectionGuards(t *testing.T) {
	ctx := context.Background()
	svc := newInboundTestSettingService(true)

	// 1. 禁止将回环/私网/CF 回源段加入黑名单
	for _, forbidden := range []string{"127.0.0.1", "10.1.2.3", "100.64.1.2", "104.16.1.1", "8.0.0.0/8"} {
		var in InboundIPAccessUpdateInput
		in.Enabled = true
		in.BlockedIPs = []BlockedIPEntry{{Value: forbidden, Note: "test"}}
		_, _, err := svc.SetInboundIPAccessSettings(ctx, in)
		require.Error(t, err, "expected protected target %s to be rejected", forbidden)
	}

	// 2. 防自锁：当前管理会话 IP 若命中黑名单且不在白名单中，拒绝保存
	var selfLock InboundIPAccessUpdateInput
	selfLock.Enabled = true
	selfLock.BlockedIPs = []BlockedIPEntry{{Value: "203.0.113.50"}}
	selfLock.CurrentClientIP = "203.0.113.50"
	_, _, err := svc.SetInboundIPAccessSettings(ctx, selfLock)
	require.Error(t, err)
	require.Contains(t, err.Error(), "SELF_LOCKOUT")

	// 3. 白名单优先级高于黑名单，且受保护网段永不被封禁
	var valid InboundIPAccessUpdateInput
	valid.Enabled = true
	valid.TrustedIPs = []string{"203.0.113.50"}
	valid.BlockedIPs = []BlockedIPEntry{{Value: "203.0.113.0/24", Note: "bad subnet"}}
	valid.CurrentClientIP = "203.0.113.50"
	_, _, err = svc.SetInboundIPAccessSettings(ctx, valid)
	require.NoError(t, err)

	dTrusted := svc.CheckInboundIPAccess(ctx, "203.0.113.50")
	require.True(t, dTrusted.Allowed)
	require.True(t, dTrusted.Trusted)
	require.False(t, dTrusted.Blocked)

	dBlocked := svc.CheckInboundIPAccess(ctx, "203.0.113.88")
	require.False(t, dBlocked.Allowed)
	require.True(t, dBlocked.Blocked)

	dProtected := svc.CheckInboundIPAccess(ctx, "127.0.0.1")
	require.True(t, dProtected.Allowed)
	require.False(t, dProtected.Blocked)
}

func TestInboundIPAccess_CFTokenEncryptionRequiresFixedKey(t *testing.T) {
	ctx := context.Background()
	svcNoKey := newInboundTestSettingService(false)

	var in InboundIPAccessUpdateInput
	in.Enabled = true
	in.Cloudflare.Enabled = true
	in.Cloudflare.ZoneID = "1856ba965c4984425814850fcf62d267"
	in.Cloudflare.APIToken = "cf-secret-token"

	_, _, err := svcNoKey.SetInboundIPAccessSettings(ctx, in)
	require.Error(t, err)
	require.Contains(t, err.Error(), "ENCRYPTION_KEY_NOT_CONFIGURED")

	svcWithKey := newInboundTestSettingService(true)
	svcWithKey.cloudflareSyncClient = &CloudflareIPSyncClient{
		baseURL: httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"errors":[],"result":[],"result_info":{"page":1,"per_page":100,"total_pages":1}}`))
		})).URL,
	}

	updated, _, err := svcWithKey.SetInboundIPAccessSettings(ctx, in)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(updated.Cloudflare.APITokenEncrypted, "enc:v1:"))
	require.NotContains(t, updated.Cloudflare.APITokenEncrypted, "cf-secret-token")

	reloaded, err := svcWithKey.GetInboundIPAccessSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, "cf-secret-token", reloaded.Cloudflare.apiTokenPlain)
}

func TestUserIPWhitelist_RechargeAutoApprovalAndCloudflareSync(t *testing.T) {
	ctx := context.Background()
	svc := newInboundTestSettingService(true)

	var mu sync.Mutex
	rules := map[string]cfAccessRule{
		"cf-pre-block-1": {
			ID:            "cf-pre-block-1",
			Mode:          "block",
			Notes:         "pre-existing cf block",
			Configuration: cfAccessRuleConfig{Target: "ip", Value: "173.249.209.85"},
		},
	}
	nextID := 1
	mockCF := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/firewall/access_rules/rules"):
			items := make([]cfAccessRule, 0, len(rules))
			for _, v := range rules {
				items = append(items, v)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"errors":  []any{},
				"result":  items,
				"result_info": map[string]any{
					"page":        1,
					"per_page":    100,
					"total_pages": 1,
				},
			})
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/firewall/access_rules/rules"):
			var req struct {
				Mode          string             `json:"mode"`
				Notes         string             `json:"notes"`
				Configuration cfAccessRuleConfig `json:"configuration"`
			}
			require.NoError(t, json.NewDecoder(r.Body).Decode(&req))
			nextID++
			id := strings.ReplaceAll("cf-rule-"+string(rune('a'+nextID)), " ", "")
			created := cfAccessRule{
				ID:            id,
				Mode:          req.Mode,
				Notes:         req.Notes,
				Configuration: req.Configuration,
			}
			rules[id] = created
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"errors":  []any{},
				"result":  created,
			})
		case r.Method == http.MethodDelete && strings.Contains(r.URL.Path, "/firewall/access_rules/rules/"):
			parts := strings.Split(r.URL.Path, "/")
			rid := parts[len(parts)-1]
			delete(rules, rid)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"errors":  []any{},
				"result":  map[string]string{"id": rid},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer mockCF.Close()

	svc.cloudflareSyncClient = &CloudflareIPSyncClient{baseURL: mockCF.URL}

	// 初始化设置：启用 CF 同步，充值 100 自动过 1 个，单人上限 3，允许超额转人工
	var in InboundIPAccessUpdateInput
	in.Enabled = true
	in.SelfService = UserIPWhitelistPolicy{
		Enabled:                   true,
		RechargePerSlot:           100,
		MaxSlotsPerUser:           3,
		AllowManualReview:         true,
		SyncWhitelistToCloudflare: true,
	}
	in.Cloudflare.Enabled = true
	in.Cloudflare.ZoneID = "1856ba965c4984425814850fcf62d267"
	in.Cloudflare.APIToken = "valid-cf-token"
	_, _, err := svc.SetInboundIPAccessSettings(ctx, in)
	require.NoError(t, err)

	// 从 CF 拉取已有黑名单（173.249.209.85）
	pulledSettings, syncRes, err := svc.SyncInboundIPAccessCloudflare(ctx, "pull")
	require.NoError(t, err)
	require.Equal(t, 1, syncRes.PulledBlocks)
	require.Len(t, pulledSettings.BlockedIPs, 1)
	require.Equal(t, "173.249.209.85", pulledSettings.BlockedIPs[0].Value)

	user := &User{ID: 88, Email: "vip@example.com", TotalRecharged: 150}

	// 黑名单 IP 不得通过自助申请绕过封禁
	_, err = svc.SubmitUserIPWhitelist(ctx, user, "173.249.209.85", "try bypass")
	require.Error(t, err)
	require.Contains(t, err.Error(), "IP_BLOCKED_CANNOT_WHITELIST")

	// 第 1 个 IP：150 / 100 = 1 槽位 -> 自动审批通过并同步 CF whitelist
	e1, err := svc.SubmitUserIPWhitelist(ctx, user, "198.51.100.10", "office")
	require.NoError(t, err)
	require.Equal(t, UserIPWhitelistStatusApproved, e1.Status)
	require.True(t, e1.AutoApproved)
	require.NotEmpty(t, e1.CFRuleID)
	require.True(t, svc.IsTrustedInboundIP(ctx, "198.51.100.10"))

	// 第 2 个 IP：超出自动配额 -> 转人工 pending（尚未加入可信）
	e2, err := svc.SubmitUserIPWhitelist(ctx, user, "198.51.100.20", "backup")
	require.NoError(t, err)
	require.Equal(t, UserIPWhitelistStatusPending, e2.Status)
	require.False(t, e2.AutoApproved)
	require.False(t, svc.IsTrustedInboundIP(ctx, "198.51.100.20"))

	// 管理员审批通过第 2 个 IP -> 生效且推送到 CF
	reviewed, err := svc.ReviewUserIPWhitelistEntry(ctx, 1, e2.ID, "approve", "")
	require.NoError(t, err)
	require.Equal(t, UserIPWhitelistStatusApproved, reviewed.Status)
	require.NotEmpty(t, reviewed.CFRuleID)
	require.True(t, svc.IsTrustedInboundIP(ctx, "198.51.100.20"))

	// 用户删除第 1 个 IP -> 本地移除且删除对应 CF 规则
	removedCFID := e1.CFRuleID
	require.NoError(t, svc.DeleteUserIPWhitelist(ctx, user.ID, e1.ID))
	require.False(t, svc.IsTrustedInboundIP(ctx, "198.51.100.10"))
	mu.Lock()
	_, stillExistsInCF := rules[removedCFID]
	mu.Unlock()
	require.False(t, stillExistsInCF)
}

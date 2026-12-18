//go:build unit

package admin

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/adminaccess"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type scopedUsageResponseRepo struct {
	service.UsageLogRepository
	records []service.UsageLog
}

func (r *scopedUsageResponseRepo) ListWithFilters(context.Context, pagination.PaginationParams, usagestats.UsageLogFilters) ([]service.UsageLog, *pagination.PaginationResult, error) {
	return r.records, &pagination.PaginationResult{Total: int64(len(r.records))}, nil
}
func TestScopedAdminUsageListDoesNotGrantNestedResourceRead(t *testing.T) {
	gin.SetMode(gin.TestMode)
	privateUser := &service.User{ID: 7, Email: "private-email@example.invalid", Balance: 97531, Notes: "private-user-notes"}
	privateKey := &service.APIKey{ID: 8, Key: "private-api-key-secret", Name: "private-key-name", User: privateUser}
	privateGroup := &service.Group{ID: 9, Name: "private-group-name", Description: "private-group-description", RateMultiplier: 7}
	privateSub := &service.UserSubscription{ID: 10, User: privateUser, Group: privateGroup, DailyUsageUSD: 100}
	privateAccount := &service.Account{ID: 11, Name: "private-account-name", Credentials: map[string]any{"access_token": "private-account-token"}}
	for _, scoped := range []bool{true, false} {
		t.Run(map[bool]string{true: "受限用量读取", false: "完整管理员保留响应"}[scoped], func(t *testing.T) {
			repo := &scopedUsageResponseRepo{records: []service.UsageLog{{ID: 12, UserID: 7, APIKeyID: 8, AccountID: 11, RequestID: "request-public", RequestedModel: "requested-model", Model: "effective-model", InputTokens: 123, OutputTokens: 456, TotalCost: 1.25, ActualCost: 1, User: privateUser, APIKey: privateKey, Group: privateGroup, Subscription: privateSub, Account: privateAccount}}}
			channel, upstream := int64(21), "private-upstream"
			repo.records[0].ChannelID, repo.records[0].UpstreamRequestID = &channel, &upstream
			repo.records[0].SchedulingTrace = &service.SchedulingTrace{ID: "private-trace", Reason: "retry", BoundAccountID: 10, AttemptAccounts: []int64{10, 11}}
			h := NewUsageHandler(service.NewUsageService(repo, nil, nil, nil), nil, nil, nil)
			r := gin.New()
			r.Use(func(c *gin.Context) {
				if scoped {
					c.Request = c.Request.WithContext(adminaccess.WithPrincipal(c.Request.Context(), &adminaccess.Principal{Policy: adminaccess.Policy{GlobalPermissions: []string{"usage.read"}}}))
				}
			})
			r.GET("/api/v1/admin/usage", h.List)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/admin/usage", nil))
			require.Equal(t, 200, w.Code, w.Body.String())
			var result struct {
				Data struct {
					Items []map[string]json.RawMessage `json:"items"`
					Total int64                        `json:"total"`
				} `json:"data"`
			}
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
			require.Len(t, result.Data.Items, 1)
			require.EqualValues(t, 1, result.Data.Total)
			item := result.Data.Items[0]
			require.JSONEq(t, `123`, string(item["input_tokens"]))
			require.JSONEq(t, `456`, string(item["output_tokens"]))
			require.JSONEq(t, `1.25`, string(item["total_cost"]))
			require.JSONEq(t, `"requested-model"`, string(item["model"]))
			require.JSONEq(t, `8`, string(item["api_key_id"]))
			if scoped {
				require.NotContains(t, w.Body.String(), "private-")
				require.NotContains(t, w.Body.String(), "97531")
				for _, field := range []string{"user", "api_key", "group", "subscription", "account", "balance", "credentials", "account_id", "channel_id", "upstream_request_id", "scheduling_trace"} {
					require.NotContains(t, item, field)
				}
			} else {
				require.Contains(t, w.Body.String(), "private-api-key-secret")
				require.Contains(t, w.Body.String(), "private-email@example.invalid")
				require.Contains(t, item, "user")
				require.Contains(t, item, "api_key")
				require.Contains(t, item, "account")
				require.JSONEq(t, `11`, string(item["account_id"]))
				require.Contains(t, string(item["scheduling_trace"]), `"attempt_accounts":[10,11]`)
				require.Contains(t, string(item["scheduling_trace"]), `"bound_account_id":10`)
				require.Contains(t, string(item["scheduling_trace"]), `"reason":"retry"`)
			}
			require.Equal(t, "private-api-key-secret", repo.records[0].APIKey.Key, "输出投影不得修改服务返回对象")
		})
	}
}
func TestScopedAdminUsageListEmptyRemainsArray(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewUsageHandler(service.NewUsageService(&scopedUsageResponseRepo{}, nil, nil, nil), nil, nil, nil)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Request = c.Request.WithContext(adminaccess.WithPrincipal(c.Request.Context(), &adminaccess.Principal{}))
	})
	r.GET("/usage", h.List)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/usage", nil))
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"items":[]`)
}

func TestScopedAdminUsageLogRoutingDenied(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewUsageHandler(service.NewUsageService(&scopedUsageResponseRepo{}, nil, nil, nil), nil, nil, nil)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Request = c.Request.WithContext(adminaccess.WithPrincipal(c.Request.Context(), &adminaccess.Principal{Policy: adminaccess.Policy{GlobalPermissions: []string{"usage.read"}}}))
	})
	r.GET("/usage", h.List)
	r.GET("/usage/stats", h.Stats)
	for _, path := range []string{"/usage?account_id=11", "/usage/stats?account_id=11", "/usage?scheduling_id=00112233445566778899aabb&user_id=42&api_key_id=8", "/usage?cache_quality_by=account"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		require.Equal(t, 403, w.Code, path)
	}
}

func TestAdminUsageLogAffinityScope(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewUsageHandler(service.NewUsageService(&scopedUsageResponseRepo{}, nil, nil, nil), nil, nil, nil)
	router := gin.New()
	router.GET("/usage", h.List)
	const window = "start_date=2026-12-01&end_date=2026-12-18"
	const session = "scheduling_id=00112233445566778899aabb"
	for query, status := range map[string]int{
		window + "&" + session + "&user_id=42&api_key_id=8":               200,
		window + "&" + session + "&user_id=42":                            400,
		window + "&" + session + "&api_key_id=8":                          400,
		window + "&scheduling_id=bogus&user_id=42&api_key_id=8":           400,
		window + "&cache_quality_by=unknown":                              400,
		"cache_quality_by=user":                                           400,
		"start_date=2026-10-01&end_date=2026-12-18&cache_quality_by=user": 400,
	} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest("GET", "/usage?"+query, nil))
		require.Equal(t, status, w.Code, query)
	}
}

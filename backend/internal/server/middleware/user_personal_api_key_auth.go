package middleware

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	// ContextKeyPersonalAPIKeyID 标记当前请求通过个人 / Partner API 密钥鉴权，值为 key ID。
	ContextKeyPersonalAPIKeyID ContextKey = "personal_api_key_id"
	// ContextKeyPersonalAPIKeyScopes 记录当前个人 API 密钥持有的权限范围切片。
	ContextKeyPersonalAPIKeyScopes ContextKey = "personal_api_key_scopes"

	personalKeyLockPrefix   = "security:personal_key:lock:"
	personalKeyFailPrefix   = "security:personal_key:fail:"
	personalKeyFailWindow   = 5 * time.Minute
	personalKeyMaxFailures  = 15
	personalKeyLockDuration = 60 * time.Second
	personalKeyRedisTimeout = 800 * time.Millisecond
	personalKeyHeaderName   = "X-User-API-Key"
)

// PersonalAPIKeyAuthenticator 抽象个人 API 密钥认证能力。
type PersonalAPIKeyAuthenticator interface {
	Authenticate(ctx context.Context, rawToken, clientIP string) (*service.PersonalAPIKeyAuthResult, error)
}

var personalKeyAuthState struct {
	mu   sync.RWMutex
	auth PersonalAPIKeyAuthenticator
	rdb  *redis.Client
	cfg  *config.Config
}

// SetPersonalAPIKeyAuthDeps 注入个人 API 密钥鉴权所需依赖（支持零改签集成进 jwtAuth）。
func SetPersonalAPIKeyAuthDeps(auth PersonalAPIKeyAuthenticator, rdb *redis.Client, cfg ...*config.Config) {
	personalKeyAuthState.mu.Lock()
	personalKeyAuthState.auth = auth
	personalKeyAuthState.rdb = rdb
	if len(cfg) > 0 {
		personalKeyAuthState.cfg = cfg[0]
	} else {
		personalKeyAuthState.cfg = nil
	}
	personalKeyAuthState.mu.Unlock()
}

func getPersonalAPIKeyAuthDeps() (PersonalAPIKeyAuthenticator, *redis.Client, *config.Config) {
	personalKeyAuthState.mu.RLock()
	auth := personalKeyAuthState.auth
	rdb := personalKeyAuthState.rdb
	cfg := personalKeyAuthState.cfg
	personalKeyAuthState.mu.RUnlock()
	return auth, rdb, cfg
}

// IsPersonalAPIKeyAuth 判断当前请求是否经由 uak_ 个人 / Partner 密钥鉴权。
func IsPersonalAPIKeyAuth(c *gin.Context) bool {
	_, ok := GetPersonalAPIKeyIDFromContext(c)
	return ok
}

// GetPersonalAPIKeyIDFromContext 获取当前请求使用的个人 API 密钥 ID。
func GetPersonalAPIKeyIDFromContext(c *gin.Context) (string, bool) {
	if c == nil {
		return "", false
	}
	v, exists := c.Get(string(ContextKeyPersonalAPIKeyID))
	if !exists {
		return "", false
	}
	id, ok := v.(string)
	return id, ok && id != ""
}

// extractPersonalAPIKeyToken 检查请求是否携带个人 API 密钥（X-User-API-Key 或 Bearer uak_...）。
func extractPersonalAPIKeyToken(c *gin.Context) (string, bool) {
	if c == nil || c.Request == nil {
		return "", false
	}
	if headerKey := strings.TrimSpace(c.GetHeader(personalKeyHeaderName)); headerKey != "" {
		return headerKey, true
	}
	authHeader := c.GetHeader("Authorization")
	if authHeader == "" {
		return "", false
	}
	parts := strings.SplitN(authHeader, " ", 2)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return "", false
	}
	token := strings.TrimSpace(parts[1])
	if strings.HasPrefix(token, service.PersonalAPIKeyPrefix) {
		return token, true
	}
	return "", false
}

func handlePersonalAPIKeyAuth(c *gin.Context, rawToken string, authService *service.AuthService) {
	auth, rdb, cfg := getPersonalAPIKeyAuthDeps()
	// 保留外层 SessionBindingContext 注入的上下文标记；未挂载时按配置的转发 IP 开关回退。
	clientIP := ip.GetSecurityClientIP(c, cfg.TrustForwardedIPForAPIKeyACL())

	if isPersonalAPIKeyIPLocked(c.Request.Context(), rdb, clientIP) {
		AbortWithError(c, http.StatusTooManyRequests, "TOO_MANY_REQUESTS", "Too many failed personal API key attempts, please retry later")
		return
	}

	if auth == nil {
		AbortWithError(c, http.StatusServiceUnavailable, "PERSONAL_KEY_AUTH_UNAVAILABLE", "Personal API key authentication is unavailable")
		return
	}

	res, err := auth.Authenticate(c.Request.Context(), rawToken, clientIP)
	if err != nil {
		if errors.Is(err, service.ErrPersonalAPIKeyIPDenied) {
			AbortWithError(c, http.StatusForbidden, "PERSONAL_KEY_IP_DENIED", "Access denied from your IP address")
			return
		}
		recordPersonalAPIKeyAuthFailure(c.Request.Context(), rdb, clientIP)
		AbortWithError(c, http.StatusUnauthorized, "INVALID_PERSONAL_API_KEY", "Invalid or inactive personal API key")
		return
	}
	if res == nil || res.Key == nil || res.User == nil {
		recordPersonalAPIKeyAuthFailure(c.Request.Context(), rdb, clientIP)
		AbortWithError(c, http.StatusUnauthorized, "INVALID_PERSONAL_API_KEY", "Invalid or inactive personal API key")
		return
	}

	routePath := c.FullPath()
	if routePath == "" && c.Request != nil && c.Request.URL != nil {
		routePath = c.Request.URL.Path
	}
	method := ""
	if c.Request != nil {
		method = c.Request.Method
	}
	requiredScope, allowed := personalAPIKeyRouteRequiredScope(method, routePath)
	if !allowed {
		AbortWithError(c, http.StatusForbidden, "PERSONAL_KEY_ROUTE_FORBIDDEN", "This endpoint cannot be accessed with a personal API key")
		return
	}
	if !res.Key.HasScope(requiredScope) {
		AbortWithError(c, http.StatusForbidden, "INSUFFICIENT_SCOPE", "Personal API key lacks required scope: "+requiredScope)
		return
	}

	// 站点租户隔离校验：防止个人 API 密钥跨分站/主站或向停用分站复用
	if !validateRequestTenantOrAbort(c, authService, res.User) {
		return
	}

	c.Set(string(ContextKeyUser), AuthSubject{
		UserID:      res.User.ID,
		Concurrency: res.User.Concurrency,
	})
	c.Set(string(ContextKeyUserRole), res.User.Role)
	c.Set(ContextKeyAuthEmail, res.User.Email)
	c.Set(string(ContextKeyPersonalAPIKeyID), res.Key.ID)
	c.Set(string(ContextKeyPersonalAPIKeyScopes), append([]string{}, res.Key.Scopes...))
	c.Next()
}

// 默认拒绝路由白名单：仅允许明确列出的最小权限用户端端点。
// 任何敏感安全端点（personal-keys 自身管理、改密、TOTP、Passkey、返利提现等）一律不加入此表。
var personalAPIKeyRouteScopeMap = map[string]string{
	"GET /api/v1/auth/me":              service.PersonalScopeProfileRead,
	"GET /api/v1/user/profile":         service.PersonalScopeProfileRead,
	"GET /api/v1/user/membership":      service.PersonalScopeProfileRead,
	"GET /api/v1/user/platform-quotas": service.PersonalScopeProfileRead,

	"GET /api/v1/keys":        service.PersonalScopeKeysRead,
	"GET /api/v1/keys/:id":    service.PersonalScopeKeysRead,
	"POST /api/v1/keys":       service.PersonalScopeKeysWrite,
	"PUT /api/v1/keys/:id":    service.PersonalScopeKeysWrite,
	"DELETE /api/v1/keys/:id": service.PersonalScopeKeysWrite,

	"GET /api/v1/usage":                           service.PersonalScopeUsageRead,
	"GET /api/v1/usage/errors":                    service.PersonalScopeUsageRead,
	"GET /api/v1/usage/errors/:id":                service.PersonalScopeUsageRead,
	"GET /api/v1/usage/:id":                       service.PersonalScopeUsageRead,
	"GET /api/v1/usage/stats":                     service.PersonalScopeUsageRead,
	"GET /api/v1/usage/dashboard/stats":           service.PersonalScopeUsageRead,
	"GET /api/v1/usage/dashboard/trend":           service.PersonalScopeUsageRead,
	"GET /api/v1/usage/dashboard/models":          service.PersonalScopeUsageRead,
	"GET /api/v1/usage/dashboard/snapshot-v2":     service.PersonalScopeUsageRead,
	"POST /api/v1/usage/dashboard/api-keys-usage": service.PersonalScopeUsageRead,
	"GET /api/v1/user/api-keys/:id/usage/daily":   service.PersonalScopeUsageRead,

	"POST /api/v1/redeem":        service.PersonalScopeRedeemWrite,
	"GET /api/v1/redeem/history": service.PersonalScopeRedeemWrite,

	"GET /api/v1/groups/available":   service.PersonalScopeGroupsRead,
	"GET /api/v1/groups/rates":       service.PersonalScopeGroupsRead,
	"GET /api/v1/channels/available": service.PersonalScopeGroupsRead,

	"GET /api/v1/subscriptions":          service.PersonalScopeSubscriptionsRead,
	"GET /api/v1/subscriptions/active":   service.PersonalScopeSubscriptionsRead,
	"GET /api/v1/subscriptions/progress": service.PersonalScopeSubscriptionsRead,
	"GET /api/v1/subscriptions/summary":  service.PersonalScopeSubscriptionsRead,

	"GET /api/v1/announcements":           service.PersonalScopeAnnouncementsRead,
	"POST /api/v1/announcements/:id/read": service.PersonalScopeAnnouncementsRead,
}

func personalAPIKeyRouteRequiredScope(method, routePath string) (string, bool) {
	key := strings.ToUpper(strings.TrimSpace(method)) + " " + strings.TrimSpace(routePath)
	scope, ok := personalAPIKeyRouteScopeMap[key]
	return scope, ok
}

func isPersonalAPIKeyIPLocked(ctx context.Context, rdb *redis.Client, clientIP string) bool {
	if rdb == nil || strings.TrimSpace(clientIP) == "" {
		return false
	}
	checkCtx, cancel := context.WithTimeout(ctx, personalKeyRedisTimeout)
	defer cancel()
	n, err := rdb.Exists(checkCtx, personalKeyLockPrefix+clientIP).Result()
	if err != nil {
		// Redis 异常 fail-open，不影响正常可用性
		return false
	}
	return n > 0
}

func recordPersonalAPIKeyAuthFailure(ctx context.Context, rdb *redis.Client, clientIP string) {
	if rdb == nil || strings.TrimSpace(clientIP) == "" {
		return
	}
	recCtx, cancel := context.WithTimeout(ctx, personalKeyRedisTimeout)
	defer cancel()
	failKey := personalKeyFailPrefix + clientIP
	count, err := rdb.Incr(recCtx, failKey).Result()
	if err != nil {
		return
	}
	if count == 1 {
		_ = rdb.Expire(recCtx, failKey, personalKeyFailWindow).Err()
	}
	if count >= personalKeyMaxFailures {
		_ = rdb.Set(recCtx, personalKeyLockPrefix+clientIP, "1", personalKeyLockDuration).Err()
	}
}

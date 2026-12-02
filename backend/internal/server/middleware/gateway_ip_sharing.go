package middleware

import (
	"context"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"go.uber.org/zap"
)

const (
	ipKeySharingUsersPrefix    = "gateway_ip_sharing:users:"
	ipKeySharingEvidencePrefix = "gateway_ip_sharing:evidence:"
	ipKeySharingAlertedPrefix  = "gateway_ip_sharing:alerted:"

	defaultIPSharingWindow        = 5 * time.Minute
	defaultIPSharingThreshold     = 3
	defaultIPSharingAlertCooldown = 30 * time.Minute
	ipSharingRedisTimeout         = 500 * time.Millisecond
)

var cloudflareIPPrefixes = mustParseCIDRPrefixes([]string{
	"173.245.48.0/20",
	"103.21.244.0/22",
	"103.22.200.0/22",
	"103.31.4.0/22",
	"141.101.64.0/18",
	"108.162.192.0/18",
	"190.93.240.0/20",
	"188.114.96.0/20",
	"197.234.240.0/22",
	"198.41.128.0/17",
	"162.158.0.0/15",
	"104.16.0.0/13",
	"104.24.0.0/14",
	"172.64.0.0/13",
	"131.0.72.0/22",
	"2400:cb00::/32",
	"2606:4700::/32",
	"2803:f800::/32",
	"2405:b500::/32",
	"2405:8100::/32",
	"2a06:98c0::/29",
	"2c0f:f248::/32",
})

func mustParseCIDRPrefixes(cidrs []string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(cidrs))
	for _, raw := range cidrs {
		out = append(out, netip.MustParsePrefix(raw))
	}
	return out
}

// IPKeySharingConfig 控制多账号同 IP 共享/套壳探测阈值。
type IPKeySharingConfig struct {
	Enabled                bool
	Window                 time.Duration
	DistinctUsersThreshold int
	AlertCooldown          time.Duration
	AutoDisableKeys        bool
}

// DefaultIPKeySharingConfig 返回支持环境变量覆盖的默认配置。
func DefaultIPKeySharingConfig() IPKeySharingConfig {
	cfg := IPKeySharingConfig{
		Enabled:                true,
		Window:                 defaultIPSharingWindow,
		DistinctUsersThreshold: defaultIPSharingThreshold,
		AlertCooldown:          defaultIPSharingAlertCooldown,
		AutoDisableKeys:        false,
	}

	if v := strings.TrimSpace(os.Getenv("OHLAO_IP_SHARING_ENABLED")); v != "" {
		if parsed, err := strconv.ParseBool(v); err == nil {
			cfg.Enabled = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_IP_SHARING_WINDOW_SECONDS")); v != "" {
		if parsed, err := strconv.ParseInt(v, 10, 64); err == nil && parsed > 0 {
			cfg.Window = time.Duration(parsed) * time.Second
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_IP_SHARING_THRESHOLD")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed >= 2 {
			cfg.DistinctUsersThreshold = parsed
		}
	}
	if v := strings.TrimSpace(os.Getenv("OHLAO_IP_SHARING_AUTO_DISABLE_KEYS")); v != "" {
		if parsed, err := strconv.ParseBool(v); err == nil {
			cfg.AutoDisableKeys = parsed
		}
	}
	return cfg
}

// IPSharingHit 描述一次多账号同 IP 检测命中详情（Evidence 仅含脱敏前缀）。
type IPSharingHit struct {
	Triggered     bool
	AlertedNow    bool
	DistinctUsers int64
	Evidence      map[string]string
}

// IPKeySharingDetector 基于 Redis 滑动窗口按客户端 IP 统计去重 userID 数量，
// 用于发现多小号共用同一 VPS/二道套壳转发出口；同一用户切换多个 Key 只计 1 次。
type IPKeySharingDetector struct {
	rdb     *redis.Client
	cfg     IPKeySharingConfig
	nowFunc func() time.Time
}

// NewIPKeySharingDetector 创建多账号同 IP 共享检测器。
func NewIPKeySharingDetector(rdb *redis.Client, cfg IPKeySharingConfig) *IPKeySharingDetector {
	if cfg.Window <= 0 {
		cfg.Window = defaultIPSharingWindow
	}
	if cfg.DistinctUsersThreshold < 2 {
		cfg.DistinctUsersThreshold = defaultIPSharingThreshold
	}
	if cfg.AlertCooldown <= 0 {
		cfg.AlertCooldown = defaultIPSharingAlertCooldown
	}
	return &IPKeySharingDetector{
		rdb:     rdb,
		cfg:     cfg,
		nowFunc: time.Now,
	}
}

func isCloudflareIP(addr netip.Addr) bool {
	addr = addr.Unmap()
	for _, prefix := range cloudflareIPPrefixes {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

func isIPSharingInspectableIP(ipStr string) bool {
	if !isBannablePublicIP(ipStr) {
		return false
	}
	addr, err := netip.ParseAddr(ipStr)
	if err != nil {
		return false
	}
	return !isCloudflareIP(addr)
}

func maskAPIKeyForEvidence(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	const keep = 8
	if len(trimmed) <= keep {
		if len(trimmed) <= 3 {
			return "***"
		}
		return trimmed[:3] + "..."
	}
	return trimmed[:keep] + "..."
}

// Observe 记录一次已认证请求并对超限来源发出带冷却去重的多账号共享结构化告警。
// Redis 未配置或异常时自动 fail-open，绝不阻塞网关请求。
func (d *IPKeySharingDetector) Observe(ctx context.Context, ipStr string, userID int64, rawAPIKey string) IPSharingHit {
	if d == nil || !d.cfg.Enabled || d.rdb == nil || userID <= 0 || !isIPSharingInspectableIP(ipStr) {
		return IPSharingHit{}
	}

	now := d.nowFunc()
	nowMs := now.UnixMilli()
	minScore := strconv.FormatInt(now.Add(-d.cfg.Window).UnixMilli(), 10)
	userMember := strconv.FormatInt(userID, 10)
	usersKey := ipKeySharingUsersPrefix + ipStr
	evidenceKey := ipKeySharingEvidencePrefix + ipStr

	opCtx, cancel := context.WithTimeout(ctx, ipSharingRedisTimeout)
	defer cancel()

	pipe := d.rdb.TxPipeline()
	pipe.ZRemRangeByScore(opCtx, usersKey, "-inf", "("+minScore)
	pipe.ZAdd(opCtx, usersKey, redis.Z{Score: float64(nowMs), Member: userMember})
	pipe.Expire(opCtx, usersKey, d.cfg.Window*2)
	if masked := maskAPIKeyForEvidence(rawAPIKey); masked != "" {
		pipe.HSet(opCtx, evidenceKey, userMember, masked)
		pipe.Expire(opCtx, evidenceKey, d.cfg.Window*2)
	}
	zcardCmd := pipe.ZCard(opCtx, usersKey)
	if _, err := pipe.Exec(opCtx); err != nil {
		return IPSharingHit{}
	}

	distinct := zcardCmd.Val()
	if distinct < int64(d.cfg.DistinctUsersThreshold) {
		return IPSharingHit{DistinctUsers: distinct}
	}

	hit := IPSharingHit{
		Triggered:     true,
		DistinctUsers: distinct,
	}

	alertedKey := ipKeySharingAlertedPrefix + ipStr
	alertSet, err := d.rdb.SetNX(opCtx, alertedKey, "1", d.cfg.AlertCooldown).Result()
	if err == nil && alertSet {
		hit.AlertedNow = true
		if ev, evErr := d.rdb.HGetAll(opCtx, evidenceKey).Result(); evErr == nil {
			hit.Evidence = ev
		}
		logger.L().Warn("gateway.ip_sharing_detected",
			zap.String("client_ip", ipStr),
			zap.Int64("distinct_users", distinct),
			zap.Int("threshold", d.cfg.DistinctUsersThreshold),
			zap.Duration("window", d.cfg.Window),
			zap.Bool("auto_disable_keys", d.cfg.AutoDisableKeys),
			zap.Any("evidence", hit.Evidence),
		)
	}
	return hit
}

// GatewayIPSharing 是纯观察模式的多账号同 IP 检测中间件（必须在 APIKeyAuth 之后挂载）。
func GatewayIPSharing(detector *IPKeySharingDetector) gin.HandlerFunc {
	return func(c *gin.Context) {
		if detector != nil && detector.cfg.Enabled {
			if apiKey, ok := GetAPIKeyFromContext(c); ok && apiKey != nil && apiKey.UserID > 0 {
				ipStr := resolveHoneypotClientIP(c)
				if ipStr != "" {
					detector.Observe(c.Request.Context(), ipStr, apiKey.UserID, apiKey.Key)
				}
			}
		}
		c.Next()
	}
}

var defaultGatewayIPSharing atomic.Pointer[IPKeySharingDetector]

// SetDefaultGatewayIPSharingDetector 在路由装配时注入全局默认 IP 共享检测器。
func SetDefaultGatewayIPSharingDetector(d *IPKeySharingDetector) {
	defaultGatewayIPSharing.Store(d)
}

// DefaultGatewayIPSharingMiddleware 返回引用全局默认检测器的轻量中间件（未配置时为 no-op）。
func DefaultGatewayIPSharingMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		observeDefaultGatewayIPSharing(c)
		c.Next()
	}
}

func observeDefaultGatewayIPSharing(c *gin.Context) {
	detector := defaultGatewayIPSharing.Load()
	if detector == nil || !detector.cfg.Enabled {
		return
	}
	if apiKey, ok := GetAPIKeyFromContext(c); ok && apiKey != nil && apiKey.UserID > 0 {
		if ipStr := resolveHoneypotClientIP(c); ipStr != "" {
			detector.Observe(c.Request.Context(), ipStr, apiKey.UserID, apiKey.Key)
		}
	}
}

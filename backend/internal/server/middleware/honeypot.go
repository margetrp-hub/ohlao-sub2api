package middleware

import (
	"context"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"time"

	ippkg "github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	honeypotBanKeyPrefix = "security:honeypot:ban:"
	honeypotBanTTL       = 15 * time.Minute
	honeypotRedisTimeout = 2 * time.Second
)

var (
	// tailscaleCGNATPrefix matches RFC 6598 CGNAT / Tailscale 100.64.0.0/10 addresses.
	tailscaleCGNATPrefix = netip.MustParsePrefix("100.64.0.0/10")

	// honeypotPrefixes lists scanner-only paths; normal panel, gateway, health,
	// and static asset routes do not share these prefixes.
	honeypotPrefixes = []string{
		"/.env",
		"/.git",
		"/.aws",
		"/.ssh",
		"/.svn",
		"/.hg",
		"/.bzr",
		"/.dockerenv",
		"/.ds_store",
		"/wp-login",
		"/wp-admin",
		"/wp-includes",
		"/xmlrpc.php",
		"/phpmyadmin",
		"/adminer",
		"/actuator",
		"/_ignition",
		"/cgi-bin",
		"/boaform",
		"/autodiscover",
		"/api/install",
	}
)

// Honeypot intercepts obvious vulnerability-scanner paths (e.g. /.env, /.git,
// /wp-login.php) and temporarily bans offending public source IPs in Redis.
//
// Loopback, private, link-local, and CGNAT/Tailscale (100.64.0.0/10) addresses
// are never banned so internal health probes and trusted proxies cannot lock
// themselves out. When redisClient is nil or Redis errors occur, normal traffic
// fails open and scanner paths still return 404 without panicking.
func Honeypot(redisClient *redis.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		rawPath := ""
		if c.Request != nil && c.Request.URL != nil {
			rawPath = c.Request.URL.Path
		}
		lowerPath := strings.ToLower(strings.TrimSpace(rawPath))
		if lowerPath == "/health" || lowerPath == "/healthz" {
			c.Next()
			return
		}

		ipStr := resolveHoneypotClientIP(c)
		pinnablePublicIP := isBannablePublicIP(ipStr)

		if isHoneypotPath(lowerPath) {
			if redisClient != nil && pinnablePublicIP {
				ctx, cancel := context.WithTimeout(context.WithoutCancel(c.Request.Context()), honeypotRedisTimeout)
				_ = redisClient.Set(ctx, honeypotBanKeyPrefix+ipStr, "1", honeypotBanTTL).Err()
				cancel()
			}
			c.AbortWithStatus(http.StatusNotFound)
			return
		}

		if redisClient != nil && pinnablePublicIP {
			ctx, cancel := context.WithTimeout(c.Request.Context(), honeypotRedisTimeout)
			exists, err := redisClient.Exists(ctx, honeypotBanKeyPrefix+ipStr).Result()
			cancel()
			if err == nil && exists > 0 {
				c.AbortWithStatus(http.StatusForbidden)
				return
			}
		}

		c.Next()
	}
}

func isHoneypotPath(lowerPath string) bool {
	if lowerPath == "" {
		return false
	}
	for _, prefix := range honeypotPrefixes {
		if strings.HasPrefix(lowerPath, prefix) {
			return true
		}
	}
	return false
}

func resolveHoneypotClientIP(c *gin.Context) string {
	ipStr := strings.TrimSpace(ippkg.GetSecurityClientIP(c, false))
	if ipStr == "" && c != nil {
		ipStr = strings.TrimSpace(c.ClientIP())
	}
	if host, _, err := net.SplitHostPort(ipStr); err == nil {
		ipStr = host
	}
	return strings.TrimSpace(ipStr)
}

func isBannablePublicIP(ipStr string) bool {
	if ipStr == "" {
		return false
	}
	addr, err := netip.ParseAddr(ipStr)
	if err != nil {
		return false
	}
	addr = addr.Unmap()
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() || addr.IsMulticast() || addr.IsUnspecified() {
		return false
	}
	if tailscaleCGNATPrefix.Contains(addr) {
		return false
	}
	return true
}

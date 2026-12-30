package config

import (
	"fmt"
	"strings"
)

const maxFrontendReactRoutes = 64

// blockedFrontendReactRoutePrefixes lists path prefixes that MUST NEVER be
// routed to the React 19 C-side plane (Admin stays Vue 3; API/gateway/embedded
// apps/static assets stay handled by their own handlers).
var blockedFrontendReactRoutePrefixes = []string{
	"/admin",
	"/setup",
	"/api",
	"/v1",
	"/v1beta",
	"/backend-api",
	"/antigravity",
	"/internal",
	"/.well-known",
	"/studio-api",
	"/game",
	"/react",
	"/assets",
	"/health",
	"/agent-setup",
	"/models",
}

func cleanFrontendRoutePath(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	for strings.Contains(trimmed, "//") {
		trimmed = strings.ReplaceAll(trimmed, "//", "/")
	}
	if len(trimmed) > 1 {
		trimmed = strings.TrimRight(trimmed, "/")
	}
	return trimmed
}

func matchesPathSegmentPrefix(path, prefix string) bool {
	if path == prefix {
		return true
	}
	if prefix == "/" {
		return path == "/"
	}
	return strings.HasPrefix(path, prefix+"/")
}

// IsBlockedFrontendReactRoute reports whether a route path is permanently
// reserved for Vue Admin, backend APIs, or embedded sub-apps.
func IsBlockedFrontendReactRoute(rawPath string) bool {
	cleaned := cleanFrontendRoutePath(rawPath)
	if cleaned == "" {
		return false
	}
	lower := strings.ToLower(cleaned)
	// Exact "/studio" is served natively by React 19 when enabled, while
	// "/studio/*" static assets (studio.html, studio-assets/*) stay embedded.
	if strings.HasPrefix(lower, "/studio/") {
		return true
	}
	for _, blocked := range blockedFrontendReactRoutePrefixes {
		if matchesPathSegmentPrefix(lower, blocked) {
			return true
		}
	}
	return false
}

// NormalizeFrontendReactRoutes validates, normalizes, and deduplicates C-side
// React route prefixes. Returns an error on malformed paths or protected routes.
func NormalizeFrontendReactRoutes(entries []string) ([]string, error) {
	if len(entries) == 0 {
		return []string{}, nil
	}
	out := make([]string, 0, len(entries))
	seen := make(map[string]struct{}, len(entries))
	for _, raw := range entries {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if strings.Contains(trimmed, "://") || strings.ContainsAny(trimmed, "?#*\\ \t\r\n") {
			return nil, fmt.Errorf("route %q must be a clean path prefix without query, fragment, wildcard, or whitespace", raw)
		}
		if !strings.HasPrefix(trimmed, "/") {
			return nil, fmt.Errorf("route %q must start with '/'", raw)
		}
		if strings.Contains(trimmed, "..") {
			return nil, fmt.Errorf("route %q must not contain '..'", raw)
		}
		cleaned := cleanFrontendRoutePath(trimmed)
		if IsBlockedFrontendReactRoute(cleaned) {
			return nil, fmt.Errorf("route %q is reserved for Vue Admin or backend endpoints", cleaned)
		}
		if _, dup := seen[cleaned]; dup {
			continue
		}
		seen[cleaned] = struct{}{}
		out = append(out, cleaned)
		if len(out) > maxFrontendReactRoutes {
			return nil, fmt.Errorf("at most %d frontend_react_routes entries are allowed", maxFrontendReactRoutes)
		}
	}
	return out, nil
}

// MatchesFrontendReactRoute reports whether requestPath should be served by
// the React 19 SPA given the currently enabled route prefixes.
// Exact "/" matches only root "/"; other prefixes match exact path or
// segment-boundary subpaths (e.g., "/docs" matches "/docs" and "/docs/codex",
// never "/docs-extra"). Blocked Admin/API prefixes always return false.
func MatchesFrontendReactRoute(requestPath string, enabledRoutes []string) bool {
	if len(enabledRoutes) == 0 {
		return false
	}
	cleaned := cleanFrontendRoutePath(requestPath)
	if cleaned == "" {
		cleaned = "/"
	}
	if !strings.HasPrefix(cleaned, "/") {
		cleaned = "/" + cleaned
	}
	if IsBlockedFrontendReactRoute(cleaned) {
		return false
	}
	for _, prefix := range enabledRoutes {
		norm := cleanFrontendRoutePath(prefix)
		if norm == "" || IsBlockedFrontendReactRoute(norm) {
			continue
		}
		if matchesPathSegmentPrefix(cleaned, norm) {
			return true
		}
	}
	return false
}

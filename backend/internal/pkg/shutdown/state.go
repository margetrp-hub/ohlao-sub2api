package shutdown

import (
	"net/http"
	"strings"
	"sync/atomic"
)

var (
	draining atomic.Bool
	inFlight atomic.Int64
)

// BeginDraining marks the process as shutting down so /health returns 503.
func BeginDraining() {
	draining.Store(true)
}

// IsDraining reports whether the server has entered graceful shutdown draining.
func IsDraining() bool {
	return draining.Load()
}

// InFlightRequests returns the number of currently active tracked HTTP requests.
func InFlightRequests() int64 {
	if count := inFlight.Load(); count > 0 {
		return count
	}
	return 0
}

// ResetForTest clears the global shutdown state in unit tests.
func ResetForTest() {
	draining.Store(false)
	inFlight.Store(0)
}

func isProbePath(path string) bool {
	trimmed := strings.TrimRight(path, "/")
	if trimmed == "" {
		return false
	}
	return trimmed == "/health" || trimmed == "/healthz" || trimmed == "/setup/status"
}

// WithInFlightTracking wraps an http.Handler to track non-probe active requests.
func WithInFlightTracking(next http.Handler) http.Handler {
	if next == nil {
		return nil
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r != nil && r.URL != nil && isProbePath(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		inFlight.Add(1)
		defer inFlight.Add(-1)
		next.ServeHTTP(w, r)
	})
}

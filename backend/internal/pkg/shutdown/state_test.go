package shutdown

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestShutdownState_DrainingLifecycle(t *testing.T) {
	ResetForTest()
	t.Cleanup(ResetForTest)

	require.False(t, IsDraining())
	BeginDraining()
	require.True(t, IsDraining())
}

func TestWithInFlightTracking_CountsActiveRequestsAndRecoversPanic(t *testing.T) {
	ResetForTest()
	t.Cleanup(ResetForTest)

	entered := make(chan struct{})
	release := make(chan struct{})
	var seenDuringReq int64

	handler := WithInFlightTracking(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/panic" {
			panic("boom")
		}
		seenDuringReq = InFlightRequests()
		close(entered)
		<-release
		w.WriteHeader(http.StatusOK)
	}))

	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/v1/messages", nil)
		handler.ServeHTTP(rec, req)
	}()

	<-entered
	require.Equal(t, int64(1), seenDuringReq)
	require.Equal(t, int64(1), InFlightRequests())

	close(release)
	wg.Wait()
	require.Equal(t, int64(0), InFlightRequests())

	// Panic inside handler must still decrement in-flight count.
	require.Panics(t, func() {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/panic", nil)
		handler.ServeHTTP(rec, req)
	})
	require.Equal(t, int64(0), InFlightRequests())
}

func TestWithInFlightTracking_SkipsProbePaths(t *testing.T) {
	ResetForTest()
	t.Cleanup(ResetForTest)

	for _, path := range []string{"/health", "/health/", "/healthz", "/setup/status"} {
		var observed int64 = -1
		handler := WithInFlightTracking(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			observed = InFlightRequests()
			w.WriteHeader(http.StatusOK)
		}))
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		handler.ServeHTTP(rec, req)
		require.Equal(t, int64(0), observed, "probe path %s should not increment in_flight", path)
		require.Equal(t, int64(0), InFlightRequests())
	}
}

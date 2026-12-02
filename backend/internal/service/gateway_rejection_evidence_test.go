package service

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type rejectionEvidenceAccountRepo struct {
	tempUnschedulableOpenAIAccountRepo
	rateLimitedIDs []int64
}

func (r *rejectionEvidenceAccountRepo) SetRateLimited(_ context.Context, id int64, _ time.Time) error {
	r.rateLimitedIDs = append(r.rateLimitedIDs, id)
	return nil
}

func TestUpstreamHTTPRejectionEvidence(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
		want   bool
	}{
		{"auth", 401, `{"error":{"message":"Invalid token"}}`, true},
		{"forbidden", 403, `{"error":{"message":"Access denied"}}`, true},
		{"model missing", 404, `{"error":{"code":"model_not_found"}}`, true},
		{"rate limit", 429, `{"error":{"type":"rate_limit_error"}}`, true},
		{"typed overload", 529, `{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}`, true},
		{"capacity", 503, `{"error":{"code":"server_is_overloaded"}}`, true},
		{"capacity message", 503, `{"error":{"message":"Our servers are currently overloaded. Please try again later."}}`, true},
		{"vague server error", 500, `{"error":{"message":"Internal error"}}`, false},
		{"vague unavailable", 503, `{"error":{"message":"Service unavailable"}}`, false},
		{"proxy bad gateway", 502, `{"error":{"code":"server_is_overloaded"}}`, false},
		{"proxy unknown", 520, `{"error":{"type":"overloaded_error"}}`, false},
		{"proxy timeout", 524, `{"error":{"type":"overloaded_error"}}`, false},
		{"gateway timeout", 504, `{"error":{"type":"overloaded_error"}}`, false},
		{"request timeout", 408, `{"error":{"type":"overloaded_error"}}`, false},
		{"HTTP 200 error", 200, `{"error":{"type":"overloaded_error"}}`, false},
		{"unstructured overload", 503, "Our servers are currently overloaded", false},
		{"usage even zero", 503, `{"error":{"type":"overloaded_error"},"usage":{"input_tokens":0}}`, false},
		{"output", 503, `{"error":{"type":"overloaded_error"},"output":[]}`, false},
		{"response identity", 503, `{"error":{"type":"overloaded_error"},"id":"resp_123"}`, false},
		{"nested response", 503, `{"error":{"type":"overloaded_error"},"response":{"status":"failed"}}`, false},
		{"SSE terminal envelope", 503, `{"type":"response.failed","error":{"type":"overloaded_error"}}`, false},
		{"bare token evidence", 503, `{"error":{"type":"overloaded_error"},"output_tokens":1}`, false},
		{"rate limit with usage", 429, `{"error":{"type":"rate_limit_error"},"usage":{"output_tokens":1}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, upstreamHTTPRejectedBeforeProcessing(tc.status, []byte(tc.body)))
		})
	}
}

func TestOpenAIHTTPRejectionEvidenceForwardAsAnthropic(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name     string
		status   int
		body     string
		rejected bool
	}{
		{"rate", 429, `{"error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}`, true},
		{"capacity", 503, `{"error":{"code":"server_is_overloaded","message":"Selected model is at capacity"}}`, true},
		{"internal error", 500, `{"error":{"message":"Internal error"}}`, false},
		{"proxy error", 502, `{"error":{"message":"Bad gateway"}}`, false},
		{"timeout", 504, `{"error":{"message":"Timed out"}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := []byte(`{"model":"gpt-5.4","max_tokens":32,"messages":[{"role":"user","content":"hello"}],"stream":false}`)
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(body))
			c.Request.Header.Set("Content-Type", "application/json")
			upstream := &httpUpstreamStub{resp: &http.Response{
				StatusCode: tc.status, Header: http.Header{"Content-Type": []string{"application/json"}},
				Body: io.NopCloser(bytes.NewBufferString(tc.body)),
			}}
			repo := &rejectionEvidenceAccountRepo{}
			svc := &OpenAIGatewayService{
				cfg:              &config.Config{Security: config.SecurityConfig{URLAllowlist: config.URLAllowlistConfig{Enabled: false, AllowInsecureHTTP: true}}},
				httpUpstream:     upstream,
				rateLimitService: NewRateLimitService(repo, nil, &config.Config{}, nil, nil),
			}
			account := &Account{ID: 5099, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Concurrency: 1,
				Credentials: map[string]any{"api_key": "sk-test", "base_url": "http://upstream.example", "model_provider": "env-openai"}}
			_, err := svc.ForwardAsAnthropic(context.Background(), c, account, body, "", "")
			var failover *UpstreamFailoverError
			require.ErrorAs(t, err, &failover)
			require.Equal(t, tc.rejected, failover.RejectedBeforeProcessing)
			require.Equal(t, tc.rejected, failover.AllowsGroupFallback())
			require.False(t, IsResponseCommitted(c))
			if tc.status == http.StatusTooManyRequests {
				require.Equal(t, []int64{account.ID}, repo.rateLimitedIDs)
			}
		})
	}
}

func TestOpenAIUpstreamAcceptanceEvidenceRemainsUnknownAfterRetry(t *testing.T) {
	for _, first := range []struct {
		name   string
		status int
		err    error
	}{
		{"accepted", http.StatusOK, nil},
		{"transport", 0, errors.New("connection reset by peer")},
	} {
		t.Run(first.name, func(t *testing.T) {
			ctx := WithGroupFallbackSafety(context.Background())
			transport := &httpUpstreamStub{err: first.err}
			if first.status > 0 {
				transport.resp = &http.Response{StatusCode: first.status, Header: http.Header{}, Body: io.NopCloser(bytes.NewReader(nil))}
			}
			svc := &OpenAIGatewayService{httpUpstream: transport}
			account := &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
			req := httptest.NewRequest(http.MethodPost, "http://upstream.example/v1/responses", nil).WithContext(ctx)
			_, _ = svc.doOpenAIUpstream(req, "", account)
			require.True(t, GroupFallbackAcceptanceUnknown(ctx))
			transport.err = nil
			transport.resp = &http.Response{StatusCode: http.StatusTooManyRequests, Header: http.Header{}, Body: io.NopCloser(bytes.NewBufferString(`{"error":{"type":"rate_limit_error"}}`))}
			_, err := svc.doOpenAIUpstream(req, "", account)
			require.NoError(t, err)
			require.True(t, GroupFallbackAcceptanceUnknown(ctx), "a later rejection cannot erase the earlier unknown/accepted attempt")
		})
	}
}

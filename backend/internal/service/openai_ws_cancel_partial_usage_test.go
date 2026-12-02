package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// Upstream v0.2.4 drains a canceled client's WS stream. If that drain also
// ends before the terminal event, only observed usage is eligible for billing.
func TestOpenAIWSClientCanceledDrainPreservesOnlyObservedUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, mode := range []string{"unknown_usage", "observed_tokens", "completed_image", "drain_budget"} {
		t.Run(mode, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			writer := &cancelOnFirstWriteResponseWriter{cancel: cancel}
			c, _ := gin.CreateTestContext(writer)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(ctx)
			events := [][]byte{
				[]byte(`{"type":"response.created","response":{"id":"resp_partial","model":"gpt-5.5"}}`),
				[]byte(partialOpenAIOutputEvent),
			}
			if mode == "observed_tokens" || mode == "drain_budget" {
				events = append(events, []byte(partialOpenAIUsageEvent))
			}
			if mode == "completed_image" {
				events = append(events, []byte(`{"type":"response.output_item.done","item":{"id":"ig_1","type":"image_generation_call","status":"completed","result":"final-image","size":"3840x2160"}}`))
			}
			capture := &openAIWSCancelSafeConn{openAIWSCaptureConn: &openAIWSCaptureConn{events: events}}
			if mode == "drain_budget" {
				capture.events = append(capture.events, []byte(`{"type":"response.completed","response":{"id":"resp_partial","usage":{"input_tokens":999}}}`))
				capture.readDelays = []time.Duration{0, 0, 0, 4 * time.Second}
			}
			svc, account := newOpenAIPartialUsageTestService(&httpUpstreamRecorder{})
			cfg := svc.cfg
			cfg.Gateway.OpenAIWS.Enabled = true
			cfg.Gateway.OpenAIWS.APIKeyEnabled = true
			cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2 = true
			cfg.Gateway.OpenAIWS.MaxConnsPerAccount = 1
			cfg.Gateway.OpenAIWS.MaxIdlePerAccount = 1
			cfg.Gateway.OpenAIWS.QueueLimitPerConn = 8
			cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 1
			pool := newOpenAIWSConnPool(cfg)
			pool.setClientDialerForTest(&openAIWSClientConnCancelDialer{conn: capture})
			svc.openaiWSPool = pool
			svc.openaiWSResolver = NewOpenAIWSProtocolResolver(cfg)
			svc.cache = &stubGatewayCache{}
			account.Extra["responses_websockets_v2_enabled"] = true
			started := time.Now()
			result, err := svc.Forward(ctx, c, account, []byte(`{"model":"gpt-5.5","input":"hi","stream":true,"reasoning":{"effort":"high"}}`))
			elapsed := time.Since(started)
			if mode == "drain_budget" {
				require.Less(t, elapsed, 3*time.Second, "the detached drain must obey its total timeout")
			}
			require.ErrorIs(t, err, context.Canceled)
			require.NotContains(t, writer.body.String(), "response.failed")
			capture.mu.Lock()
			closed, writes := capture.closed, len(capture.writes)
			capture.mu.Unlock()
			require.True(t, closed, "an incomplete drain must release its unusable upstream connection")
			require.Equal(t, 1, writes, "canceled requests must not fail over")
			if mode == "unknown_usage" {
				require.Nil(t, result, "output text cannot be used to estimate a charge")
				return
			}
			require.NotNil(t, result)
			require.True(t, result.ClientDisconnect)
			if mode == "observed_tokens" || mode == "drain_budget" {
				require.Equal(t, OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40}, result.Usage)
			} else {
				require.Equal(t, 1, result.ImageCount)
				require.Equal(t, []string{"3840x2160"}, result.ImageOutputSizes)
				require.Equal(t, OpenAIUsage{}, result.Usage, "a completed image must not invent token usage")
			}
			require.Equal(t, "resp_partial", result.ResponseID)
			require.NotNil(t, result.RequestedReasoningEffort)
			require.Equal(t, "high", *result.RequestedReasoningEffort)
		})
	}
}

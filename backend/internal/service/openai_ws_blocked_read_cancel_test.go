package service

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// The cancellation happens during a real coder/websocket Read, not from the
// response writer before the next read starts. Canceling that Read's context
// closes the socket, so subsequent detached reads cannot recover terminal usage.
func TestOpenAIWSBlockedReadClientCancellation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, mode := range []string{"terminal_usage", "drain_budget", "unknown_usage"} {
		t.Run(mode, func(t *testing.T) {
			serverCtx, stopServer := context.WithTimeout(context.Background(), 8*time.Second)
			defer stopServer()
			sendTerminal := make(chan struct{})
			peerClosed := make(chan struct{})
			serverErrors := make(chan error, 1)
			var upstreamRequests atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				conn, err := coderws.Accept(w, r, nil)
				if err != nil {
					serverErrors <- err
					return
				}
				defer func() { _ = conn.CloseNow() }()
				if _, _, err = conn.Read(serverCtx); err != nil {
					serverErrors <- err
					return
				}
				upstreamRequests.Add(1)
				events := []string{
					`{"type":"response.created","response":{"id":"resp_real_cancel","model":"gpt-5.5"}}`,
					strings.ReplaceAll(partialOpenAIOutputEvent, "resp_partial", "resp_real_cancel"),
				}
				if mode != "unknown_usage" {
					events = append(events, strings.ReplaceAll(partialOpenAIUsageEvent, "resp_partial", "resp_real_cancel"))
				}
				for _, event := range events {
					if err = conn.Write(serverCtx, coderws.MessageText, []byte(event)); err != nil {
						serverErrors <- err
						return
					}
				}
				go func() {
					defer close(peerClosed)
					for {
						if _, _, readErr := conn.Read(serverCtx); readErr != nil {
							return
						}
						upstreamRequests.Add(1)
					}
				}()
				if mode == "terminal_usage" {
					select {
					case <-sendTerminal:
					case <-peerClosed:
						return
					case <-serverCtx.Done():
						return
					}
					timer := time.NewTimer(100 * time.Millisecond)
					defer timer.Stop()
					select {
					case <-timer.C:
					case <-serverCtx.Done():
						return
					}
					if err = conn.Write(serverCtx, coderws.MessageText, []byte(`{"type":"response.completed","response":{"id":"resp_real_cancel","usage":{"input_tokens":180,"output_tokens":22,"input_tokens_details":{"cached_tokens":40}}}}`)); err != nil {
						serverErrors <- fmt.Errorf("terminal write after cancellation: %w", err)
					}
				}
				select {
				case <-peerClosed:
				case <-serverCtx.Done():
				}
			}))
			defer server.Close()
			defer stopServer()

			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			writer := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(writer)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(ctx)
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
			defer pool.Close()
			dialer := &blockedReadCancelRealDialer{url: "ws" + strings.TrimPrefix(server.URL, "http"), reading: make(chan struct{}), blockedRead: 4}
			if mode == "unknown_usage" {
				dialer.blockedRead = 3
			}
			pool.setClientDialerForTest(dialer)
			svc.openaiWSPool = pool
			svc.openaiWSResolver = NewOpenAIWSProtocolResolver(cfg)
			svc.cache = &stubGatewayCache{}
			account.Extra["responses_websockets_v2_enabled"] = true
			type outcome struct {
				result *OpenAIForwardResult
				err    error
			}
			done := make(chan outcome, 1)
			go func() {
				result, err := svc.Forward(ctx, c, account, []byte(`{"model":"gpt-5.5","input":"hi","stream":true,"reasoning":{"effort":"high"}}`))
				done <- outcome{result, err}
			}()
			select {
			case <-dialer.reading:
			case err := <-serverErrors:
				t.Fatal(err)
			case <-time.After(3 * time.Second):
				t.Fatal("forwarder did not start its blocked upstream read")
			}
			// Let the real socket read enter its wait while the server withholds
			// the terminal response; cancellation must not occur between reads.
			time.Sleep(30 * time.Millisecond)
			select {
			case got := <-done:
				t.Fatalf("forward completed before client cancellation: %v", got.err)
			default:
			}
			canceledAt := time.Now()
			cancel()
			close(sendTerminal)
			var got outcome
			select {
			case got = <-done:
			case <-time.After(3 * time.Second):
				t.Fatal("canceled request exceeded its upstream drain budget")
			}
			elapsed := time.Since(canceledAt)
			require.Equal(t, int32(1), dialer.dials.Load(), "no reconnection after client cancellation")
			require.Equal(t, int32(1), upstreamRequests.Load(), "no request replay")
			require.NotContains(t, writer.Body.String(), "response.failed")
			if mode == "terminal_usage" {
				require.NoError(t, got.err)
				require.NotNil(t, got.result)
				require.Equal(t, OpenAIUsage{InputTokens: 180, OutputTokens: 22, CacheReadInputTokens: 40}, got.result.Usage, "terminal cumulative usage replaces the partial snapshot")
				require.NotContains(t, writer.Body.String(), "response.completed", "do not write the drained response to the disconnected client")
			} else {
				require.ErrorIs(t, got.err, context.Canceled)
				require.GreaterOrEqual(t, elapsed, 700*time.Millisecond, "do not close the upstream immediately on cancellation")
				select {
				case <-peerClosed:
				case <-time.After(time.Second):
					t.Fatal("upstream server did not observe actual socket closure after drain expiry")
				}
				if mode == "unknown_usage" {
					require.Nil(t, got.result, "text output cannot estimate billable usage")
					return
				}
				require.NotNil(t, got.result)
				require.Equal(t, OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40}, got.result.Usage)
			}
			require.True(t, got.result.ClientDisconnect)
			require.True(t, got.result.HasObservedUsage())
			require.Equal(t, "resp_real_cancel", got.result.ResponseID)
			require.NotNil(t, got.result.RequestedReasoningEffort)
			require.Equal(t, "high", *got.result.RequestedReasoningEffort)
		})
	}
}

type blockedReadCancelRealDialer struct {
	url         string
	reading     chan struct{}
	blockedRead int32
	dials       atomic.Int32
}

func (d *blockedReadCancelRealDialer) Dial(ctx context.Context, _ string, _ http.Header, _ string) (openAIWSClientConn, int, http.Header, error) {
	d.dials.Add(1)
	conn, resp, err := coderws.Dial(ctx, d.url, nil)
	if err != nil {
		return nil, 0, nil, err
	}
	return &blockedReadCancelRealConn{coderOpenAIWSClientConn: &coderOpenAIWSClientConn{conn: conn}, dialer: d}, resp.StatusCode, resp.Header, nil
}

type blockedReadCancelRealConn struct {
	*coderOpenAIWSClientConn
	dialer *blockedReadCancelRealDialer
	reads  atomic.Int32
}

func (c *blockedReadCancelRealConn) ReadMessage(ctx context.Context) ([]byte, error) {
	if c.reads.Add(1) == c.dialer.blockedRead {
		close(c.dialer.reading)
	}
	return c.coderOpenAIWSClientConn.ReadMessage(ctx)
}

package service

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/iotest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

const partialOpenAIUsageEvent = `{"type":"response.in_progress","response":{"id":"resp_partial","model":"gpt-5.5","usage":{"input_tokens":120,"output_tokens":8,"input_tokens_details":{"cached_tokens":40}}}}`
const partialOpenAIOutputEvent = `{"type":"response.output_text.delta","response_id":"resp_partial","item_id":"msg_1","output_index":0,"content_index":0,"delta":"hello"}`

func TestOpenAIForwardPreservesObservedStreamUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	resetErr := errors.New("read: connection reset by peer")
	for _, passthrough := range []bool{false, true} {
		for _, tc := range []struct {
			name      string
			readErr   error
			withUsage bool
		}{
			{"reset", resetErr, true},
			{"cancel", context.Canceled, true},
			{"deadline", context.DeadlineExceeded, true},
			{"missing_terminal", nil, true},
			{"no_usage_is_not_estimated", resetErr, false},
		} {
			t.Run(map[bool]string{false: "normal/", true: "passthrough/"}[passthrough]+tc.name, func(t *testing.T) {
				payload := "data: " + partialOpenAIOutputEvent + "\n\n"
				if tc.withUsage {
					payload += "data: " + partialOpenAIUsageEvent + "\n\n"
				}
				reader := io.Reader(strings.NewReader(payload))
				if tc.readErr != nil {
					reader = io.MultiReader(reader, iotest.ErrReader(tc.readErr))
				}
				upstream := &httpUpstreamRecorder{resp: &http.Response{
					StatusCode: http.StatusOK,
					Header:     http.Header{"Content-Type": {"text/event-stream"}, "X-Client-Request-Id": {"web_search:supplier-attempt-1"}},
					Body:       io.NopCloser(reader),
				}}
				svc, account := newOpenAIPartialUsageTestService(upstream)
				account.Extra["openai_passthrough"] = passthrough
				body := []byte(`{"model":"gpt-5.5","input":"hi","service_tier":"fast","stream":true}`)
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", bytes.NewReader(body))
				c.Request = c.Request.WithContext(context.WithValue(c.Request.Context(), ctxkey.ClientRequestID, "local-partial-request"))
				result, err := svc.Forward(c.Request.Context(), c, account, body)
				require.Error(t, err)
				if tc.readErr != nil {
					require.ErrorIs(t, err, tc.readErr)
				}
				var failoverErr *UpstreamFailoverError
				require.False(t, errors.As(err, &failoverErr), "output already delivered must not be replayed")
				require.Contains(t, rec.Body.String(), `"delta":"hello"`)
				if !tc.withUsage {
					require.Nil(t, result)
					return
				}
				require.NotNil(t, result)
				require.Equal(t, OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40}, result.Usage)
				require.Empty(t, result.RequestID, "supplier ID must not become a forced billing key")
				require.Equal(t, "web_search:supplier-attempt-1", result.UpstreamHeaders.Get("X-Client-Request-ID"))
				require.Equal(t, "client:local-partial-request", resolveUsageBillingRequestID(c.Request.Context(), result.RequestID))
				if tc.name == "reset" || tc.name == "missing_terminal" {
					v, ok := c.Get(OpsUpstreamErrorsKey)
					require.True(t, ok)
					events, ok := v.([]*OpsUpstreamErrorEvent)
					require.True(t, ok)
					require.NotEmpty(t, events)
					require.Equal(t, "web_search:supplier-attempt-1", events[len(events)-1].UpstreamRequestID)
				}
				require.Equal(t, "resp_partial", result.ResponseID)
				require.Equal(t, "gpt-5.5", result.Model)
				require.NotNil(t, result.ServiceTier)
				require.Equal(t, "priority", *result.ServiceTier)
			})
		}
	}
}

func newOpenAIPartialUsageTestService(upstream *httpUpstreamRecorder) (*OpenAIGatewayService, *Account) {
	cfg := &config.Config{Security: config.SecurityConfig{URLAllowlist: config.URLAllowlistConfig{Enabled: false}}}
	return &OpenAIGatewayService{
		cfg:            cfg,
		httpUpstream:   upstream,
		settingService: NewSettingService(&openAIFastPolicyRepoStub{values: map[string]string{}}, cfg),
		toolCorrector:  NewCodexToolCorrector(),
	}, &Account{
		ID: 7, Name: "partial-usage", Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
		Concurrency: 1, Credentials: map[string]any{"api_key": "sk-test"},
		Extra: map[string]any{"openai_responses_supported": true}, Status: StatusActive, Schedulable: true,
	}
}

func TestOpenAIForwardEarlyFailureDoesNotBillRetry(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, passthrough := range []bool{false, true} {
		upstream := &httpUpstreamRecorder{resp: &http.Response{
			StatusCode: http.StatusOK, Header: http.Header{"Content-Type": {"text/event-stream"}},
			Body: io.NopCloser(strings.NewReader("data: " + partialOpenAIUsageEvent + "\n\n")),
		}}
		svc, account := newOpenAIPartialUsageTestService(upstream)
		account.Extra["openai_passthrough"] = passthrough
		body := []byte(`{"model":"gpt-5.5","input":"hi","stream":true}`)
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", bytes.NewReader(body))
		result, err := svc.Forward(c.Request.Context(), c, account, body)
		var failoverErr *UpstreamFailoverError
		require.ErrorAs(t, err, &failoverErr)
		require.Nil(t, result, "failed attempt with no semantic output must not be charged before retry")
	}
}

func TestOpenAIForwardWSV2PreservesObservedUsageAfterOutput(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, account := newOpenAIPartialUsageTestService(&httpUpstreamRecorder{})
	cfg := svc.cfg
	cfg.Gateway.OpenAIWS.Enabled = true
	cfg.Gateway.OpenAIWS.APIKeyEnabled = true
	cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2 = true
	cfg.Gateway.OpenAIWS.MaxConnsPerAccount = 1
	cfg.Gateway.OpenAIWS.MaxIdlePerAccount = 1
	cfg.Gateway.OpenAIWS.QueueLimitPerConn = 8
	cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 3
	capture := &openAIWSCaptureConn{events: [][]byte{[]byte(partialOpenAIOutputEvent), []byte(partialOpenAIUsageEvent)}}
	pool := newOpenAIWSConnPool(cfg)
	pool.setClientDialerForTest(&openAIWSCaptureDialer{conn: capture})
	svc.openaiWSPool = pool
	svc.openaiWSResolver = NewOpenAIWSProtocolResolver(cfg)
	svc.cache = &stubGatewayCache{}
	account.Extra["responses_websockets_v2_enabled"] = true
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	body := []byte(`{"model":"gpt-5.5","input":"hi","stream":true,"service_tier":"fast","reasoning":{"effort":"high"}}`)
	result, err := svc.Forward(c.Request.Context(), c, account, body)
	require.Error(t, err)
	require.ErrorIs(t, err, io.EOF)
	require.NotNil(t, result)
	require.Equal(t, 120, result.Usage.InputTokens)
	require.Equal(t, 8, result.Usage.OutputTokens)
	require.Equal(t, 40, result.Usage.CacheReadInputTokens)
	require.Equal(t, "resp_partial", result.RequestID)
	require.Equal(t, "resp_partial", result.ResponseID)
	require.NotNil(t, result.RequestedReasoningEffort)
	require.Equal(t, "high", *result.RequestedReasoningEffort)
	require.True(t, result.OpenAIWSMode)
	require.Equal(t, "priority", *result.ServiceTier)
	require.Len(t, capture.writes, 1, "partial output may not be replayed")
}

func TestOpenAIResultWithPartialUsageNeverBillsFailoverOrUnknownUsage(t *testing.T) {
	for _, tc := range []struct {
		name   string
		result *OpenAIForwardResult
		err    error
		want   bool
	}{
		{"known_tokens", &OpenAIForwardResult{Usage: OpenAIUsage{InputTokens: 3}}, context.Canceled, true},
		{"known_cache", &OpenAIForwardResult{Usage: OpenAIUsage{CacheReadInputTokens: 3}}, io.ErrUnexpectedEOF, true},
		{"missing_usage", &OpenAIForwardResult{}, io.ErrUnexpectedEOF, false},
		{"failed_retry", &OpenAIForwardResult{Usage: OpenAIUsage{InputTokens: 3}}, &UpstreamFailoverError{StatusCode: 503}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result, err := openAIResultWithPartialUsage(tc.result, tc.err)
			require.ErrorIs(t, err, tc.err)
			require.Equal(t, tc.want, result != nil)
		})
	}
}

func TestOpenAIWSIngressPartialUsageReachesAfterTurnOnce(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		mode     string
		graceful bool
	}{{OpenAIWSIngressModeCtxPool, false}, {OpenAIWSIngressModePassthrough, false}, {OpenAIWSIngressModePassthrough, true}} {
		t.Run(tc.mode+map[bool]string{false: "/upstream_eof", true: "/client_close"}[tc.graceful], func(t *testing.T) {
			svc, account := newOpenAIPartialUsageTestService(&httpUpstreamRecorder{})
			cfg := svc.cfg
			cfg.Gateway.OpenAIWS.Enabled = true
			cfg.Gateway.OpenAIWS.APIKeyEnabled = true
			cfg.Gateway.OpenAIWS.ResponsesWebsocketsV2 = true
			cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
			cfg.Gateway.OpenAIWS.IngressModeDefault = OpenAIWSIngressModeCtxPool
			cfg.Gateway.OpenAIWS.MaxConnsPerAccount = 1
			cfg.Gateway.OpenAIWS.MaxIdlePerAccount = 1
			cfg.Gateway.OpenAIWS.QueueLimitPerConn = 8
			cfg.Gateway.OpenAIWS.ReadTimeoutSeconds = 3
			cfg.Gateway.OpenAIWS.WriteTimeoutSeconds = 3
			capture := &openAIWSCaptureConn{events: [][]byte{[]byte(partialOpenAIOutputEvent), []byte(partialOpenAIUsageEvent)}}
			var upstreamConn openAIWSClientConn = capture
			if tc.graceful {
				upstreamConn = &openAIPartialUsageWaitConn{openAIWSCaptureConn: capture}
			}
			dialer := &openAIWSSingleConnDialer{conn: upstreamConn}
			pool := newOpenAIWSConnPool(cfg)
			pool.setClientDialerForTest(dialer)
			svc.openaiWSPool = pool
			svc.openaiWSPassthroughDialer = dialer
			svc.openaiWSResolver = NewOpenAIWSProtocolResolver(cfg)
			svc.cache = &stubGatewayCache{}
			account.Extra["openai_apikey_responses_websockets_v2_mode"] = tc.mode
			type turnResult struct {
				result *OpenAIForwardResult
				err    error
			}
			turns := make(chan turnResult, 4)
			finished := make(chan error, 1)
			wsServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				conn, err := coderws.Accept(w, r, nil)
				if err != nil {
					finished <- err
					return
				}
				defer func() { _ = conn.CloseNow() }()
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = r
				ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
				defer cancel()
				_, first, err := conn.Read(ctx)
				if err != nil {
					finished <- err
					return
				}
				finished <- svc.ProxyResponsesWebSocketFromClient(ctx, c, conn, account, "sk-test", first, &OpenAIWSIngressHooks{
					AfterTurn: func(_ int, result *OpenAIForwardResult, err error) { turns <- turnResult{result, err} },
				})
			}))
			defer wsServer.Close()
			ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
			defer cancel()
			client, _, err := coderws.Dial(ctx, "ws"+strings.TrimPrefix(wsServer.URL, "http"), nil)
			require.NoError(t, err)
			defer func() { _ = client.CloseNow() }()
			require.NoError(t, client.Write(ctx, coderws.MessageText, []byte(`{"type":"response.create","model":"gpt-5.5","stream":true}`)))
			if tc.graceful {
				for range 2 {
					_, _, err = client.Read(ctx)
					require.NoError(t, err)
				}
				_ = client.Close(coderws.StatusNormalClosure, "done")
			} else {
				for {
					if _, _, err = client.Read(ctx); err != nil {
						break
					}
				}
			}
			select {
			case finalErr := <-finished:
				if tc.graceful {
					require.NoError(t, finalErr, "graceful connection close remains graceful")
				}
			case <-ctx.Done():
				t.Fatal("gateway did not close after upstream EOF")
			}
			require.Len(t, turns, 1, "partial turn must be submitted exactly once")
			turn := <-turns
			require.Error(t, turn.err)
			require.NotNil(t, turn.result)
			require.Equal(t, OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40}, turn.result.Usage)
			require.Equal(t, "resp_partial", turn.result.RequestID)
			require.Len(t, capture.writes, 1, "no replay after output")
		})
	}
}

type openAIPartialUsageWaitConn struct{ *openAIWSCaptureConn }

func (c *openAIPartialUsageWaitConn) ReadMessage(ctx context.Context) ([]byte, error) {
	message, err := c.openAIWSCaptureConn.ReadMessage(ctx)
	if errors.Is(err, io.EOF) {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	return message, err
}

func (c *openAIPartialUsageWaitConn) ReadFrame(ctx context.Context) (coderws.MessageType, []byte, error) {
	message, err := c.ReadMessage(ctx)
	return coderws.MessageText, message, err
}

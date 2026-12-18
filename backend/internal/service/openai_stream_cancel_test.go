//go:build unit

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
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type canceledDuringRead struct {
	cancel context.CancelFunc
	err    error
}

func (r canceledDuringRead) Read([]byte) (int, error) {
	if r.cancel != nil {
		r.cancel()
	}
	return 0, r.err
}
func (r canceledDuringRead) Close() error { return nil }

func TestOpenAIStreamCanceledDuringFinalRead(t *testing.T) {
	for _, passthrough := range []bool{true, false} {
		for _, cause := range []error{io.EOF, io.ErrClosedPipe} {
			for _, canceled := range []bool{true, false} {
				ctx, cancel := context.WithCancel(context.Background())
				reader := canceledDuringRead{err: cause}
				if canceled {
					reader.cancel = cancel
				}
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/responses", nil)
				svc := &OpenAIGatewayService{cfg: &config.Config{}, toolCorrector: NewCodexToolCorrector()}
				a := &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
				resp := &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"text/event-stream"}}, Body: reader}
				var err error
				if passthrough {
					_, err = svc.handleStreamingResponsePassthrough(context.Background(), resp, c, a, time.Now(), "gpt-6.3-astra", "gpt-6.3-astra")
				} else {
					_, err = svc.handleStreamingResponse(context.Background(), resp, c, a, time.Now(), "gpt-6.3-astra", "gpt-6.3-astra")
				}
				cancel()
				var fail *UpstreamFailoverError
				require.Equal(t, !canceled, errors.As(err, &fail), "passthrough=%v canceled=%v cause=%v err=%v", passthrough, canceled, cause, err)
			}
		}
	}
}

func TestOpenAIStreamCanceledPreservesObservedUsage(t *testing.T) {
	for _, pass := range []bool{false, true} {
		for _, cause := range []error{io.EOF, io.ErrClosedPipe} {
			for _, metered := range []bool{true, false} {
				ctx, cancel := context.WithCancel(context.Background())
				payload := ""
				if metered {
					payload = "data: " + partialOpenAIUsageEvent + "\n\n"
				}
				reader := io.MultiReader(strings.NewReader(payload), canceledDuringRead{cancel: cancel, err: cause})
				upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": {"text/event-stream"}}, Body: io.NopCloser(reader)}}
				svc, account := newOpenAIPartialUsageTestService(upstream)
				account.Extra["openai_passthrough"] = pass
				body := []byte(`{"model":"gpt-5.5","input":"hi","stream":true}`)
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/responses", bytes.NewReader(body))
				result, err := svc.Forward(ctx, c, account, body)
				cancel()
				var failover *UpstreamFailoverError
				require.Error(t, err)
				require.False(t, errors.As(err, &failover))
				if !metered {
					require.Nil(t, result)
					continue
				}
				require.NotNil(t, result)
				require.True(t, result.ClientDisconnect)
				require.Equal(t, OpenAIUsage{InputTokens: 120, OutputTokens: 8, CacheReadInputTokens: 40}, result.Usage)
			}
		}
	}
}
